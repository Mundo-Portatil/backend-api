import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { HARDWARE_ITEM_REPOSITORY } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import type { HardwareItemRepositoryPort } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import type { HardwareItemEntity } from '../../../hardware-items/domain/entities/hardware-item.entity';
import { QUANTITY_STOCK_REPOSITORY } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import type { QuantityStockRepositoryPort } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import { CATALOG_REPOSITORY } from '../../../catalog/domain/ports/out/catalog-repository.port';
import type { CatalogRepositoryPort } from '../../../catalog/domain/ports/out/catalog-repository.port';
import type { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { COMPANY_REPOSITORY } from '../../../companies/domain/ports/out/company-repository.port';
import type { CompanyRepositoryPort } from '../../../companies/domain/ports/out/company-repository.port';
import { LOCATION_REPOSITORY } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationRepositoryPort } from '../../../locations/domain/ports/out/location-repository.port';
import { USER_REPOSITORY } from '../../../users/domain/ports/out/user-repository.port';
import type { UserRepositoryPort } from '../../../users/domain/ports/out/user-repository.port';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import { SaleEntity } from '../../domain/entities/sale.entity';
import { SaleItemEntity } from '../../domain/entities/sale-item.entity';
import { buildSimulatedSunatHash } from '../../domain/services/sunat-payload.util';
import type {
  CreateSaleCommandDto,
  CreateSaleItemCommandDto,
} from '../dto/create-sale-command.dto';
import {
  toSaleDetailDto,
  type SaleDetailResponseDto,
} from '../dto/sale-response.dto';

export interface SaleCreationResult {
  sale: SaleEntity;
  hardwareItemIds: string[];
  serials: string[];
  thirdPartyPassCount: number;
}

@Injectable()
export class CreateSaleUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
    @Inject(HARDWARE_ITEM_REPOSITORY)
    private readonly hardwareItemRepository: HardwareItemRepositoryPort,
    @Inject(QUANTITY_STOCK_REPOSITORY)
    private readonly quantityStockRepository: QuantityStockRepositoryPort,
    @Inject(CATALOG_REPOSITORY)
    private readonly catalogRepository: CatalogRepositoryPort,
    @Inject(COMPANY_REPOSITORY)
    private readonly companyRepository: CompanyRepositoryPort,
    @Inject(LOCATION_REPOSITORY)
    private readonly locationRepository: LocationRepositoryPort,
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepositoryPort,
    @Inject(TRANSACTION_MANAGER_PORT)
    private readonly transactionManager: TransactionManagerPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
  ) {}

  async execute(
    dto: CreateSaleCommandDto,
    user: { id: string; role: string },
    ipAddress?: string,
  ): Promise<SaleDetailResponseDto> {
    if (user.role !== 'ADMIN' && user.role !== 'ENCARGADO_ALMACEN') {
      throw new ForbiddenException(
        'Solo ADMIN y ENCARGADO_ALMACEN pueden registrar ventas en el POS',
      );
    }

    const created = await this.transactionManager.runInTransaction((tx) =>
      this.executeWithinTransaction(tx, dto, user.id, null),
    );

    await this.auditLogPort.record({
      userId: user.id,
      action: 'SALE_CREATED',
      module: 'sales',
      payload: {
        saleId: created.sale.id,
        receiptType: created.sale.receiptType,
        receiptNumber: created.sale.receiptNumber,
        companyId: created.sale.companyId,
        locationId: created.sale.locationId,
        sellerUserId: created.sale.sellerUserId,
        totalAmount: created.sale.totalAmount,
        hardwareItemIds: created.hardwareItemIds,
        serials: created.serials,
        thirdPartyPassCount: created.thirdPartyPassCount,
      },
      ipAddress,
    });

    return toSaleDetailDto(created.sale);
  }

  async executeWithinTransaction(
    tx: unknown,
    dto: CreateSaleCommandDto,
    registeredByUserId: string,
    originalSaleId: string | null = null,
  ): Promise<SaleCreationResult> {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('La venta debe incluir al menos un ítem');
    }

    this.validateCustomerDocument(dto);

    const saleLocation = await this.locationRepository.findById(dto.locationId);
    if (!saleLocation || !saleLocation.active) {
      throw new BadRequestException('La ubicación de venta no existe o se encuentra inactiva');
    }

    const seller = await this.userRepository.findById(dto.sellerUserId);
    if (!seller || !seller.active) {
      throw new BadRequestException('El vendedor asignado no existe o se encuentra inactivo');
    }
    if (
      seller.role !== 'VENDEDOR' &&
      seller.role !== 'ENCARGADO_ALMACEN' &&
      seller.role !== 'ADMIN'
    ) {
      throw new BadRequestException(
        `El usuario "${seller.name}" tiene rol ${seller.role} y no puede figurar como vendedor`,
      );
    }

    const ownCompanyIds = new Set<string>();
    if (dto.companyId) {
      ownCompanyIds.add(dto.companyId);
    }

    const seenHardwareIds = new Set<string>();
    const serializedActions: Array<{
      line: CreateSaleItemCommandDto;
      hardwareItem: HardwareItemEntity;
      catalog: CatalogItemEntity;
      sourceLocationName: string;
    }> = [];

    const quantitativeActions: Array<{
      line: CreateSaleItemCommandDto;
      catalog: CatalogItemEntity;
      companyId: string;
      quantityStockId: string;
      sourceLocationName: string;
    }> = [];

    const thirdPartyLines: CreateSaleItemCommandDto[] = [];
    const quantitativeDemand = new Map<string, { requested: number; available: number }>();

    for (const line of dto.items) {
      if (line.unitPrice < 0) {
        throw new BadRequestException('El precio unitario no puede ser negativo');
      }
      if (line.isGift && line.unitPrice !== 0) {
        throw new BadRequestException(
          'Los productos marcados como regalo (isGift: true) deben tener unitPrice igual a 0',
        );
      }

      if (line.isThirdPartyPass) {
        if (!line.passOriginStore?.trim() || !line.passBrand?.trim() || !line.passModel?.trim()) {
          throw new BadRequestException(
            'Cada producto por pase debe incluir passOriginStore, passBrand y passModel',
          );
        }
        if (line.passAgreedCost !== undefined && line.passAgreedCost < 0) {
          throw new BadRequestException('passAgreedCost no puede ser negativo');
        }
        thirdPartyLines.push(line);
        continue;
      }

      if (!line.sourceLocationId) {
        throw new BadRequestException(
          'Cada producto propio debe indicar su ubicación de descuento (sourceLocationId)',
        );
      }
      const sourceLoc = await this.locationRepository.findById(line.sourceLocationId);
      if (!sourceLoc || !sourceLoc.active) {
        throw new BadRequestException(
          `La ubicación origen "${line.sourceLocationId}" no existe o está inactiva`,
        );
      }

      if (line.hardwareItemId) {
        if (seenHardwareIds.has(line.hardwareItemId)) {
          throw new BadRequestException(
            `El equipo serializado ${line.hardwareItemId} está duplicado en el comprobante`,
          );
        }
        seenHardwareIds.add(line.hardwareItemId);

        const qty = line.quantity ?? 1;
        if (qty !== 1) {
          throw new BadRequestException(
            'Los productos serializados siempre deben venderse con quantity = 1',
          );
        }

        const hw = await this.hardwareItemRepository.findById(
          line.hardwareItemId,
          undefined,
          tx,
        );
        if (!hw) {
          throw new NotFoundException(
            `Equipo serializado con ID "${line.hardwareItemId}" no encontrado`,
          );
        }
        if (line.catalogId && hw.catalogId !== line.catalogId) {
          throw new BadRequestException(
            `El hardware ${hw.serialNumber} no corresponde al catalogId indicado`,
          );
        }
        if (hw.status !== 'EN_STOCK') {
          throw new BadRequestException(
            `El equipo con serie ${hw.serialNumber} no está EN_STOCK (estado actual: ${hw.status})`,
          );
        }
        if (hw.locationId !== line.sourceLocationId) {
          throw new BadRequestException(
            `El equipo con serie ${hw.serialNumber} no se encuentra en la ubicación de descuento indicada`,
          );
        }

        const catalog = await this.catalogRepository.findById(hw.catalogId);
        if (!catalog) {
          throw new NotFoundException(`Catálogo "${hw.catalogId}" no encontrado`);
        }

        ownCompanyIds.add(hw.companyId);
        serializedActions.push({
          line,
          hardwareItem: hw,
          catalog,
          sourceLocationName: sourceLoc.name,
        });
      } else if (line.catalogId) {
        const qty = line.quantity ?? 1;
        if (!Number.isInteger(qty) || qty <= 0) {
          throw new BadRequestException('La cantidad debe ser un entero positivo');
        }

        const catalog = await this.catalogRepository.findById(line.catalogId);
        if (!catalog) {
          throw new NotFoundException(`Producto de catálogo "${line.catalogId}" no encontrado`);
        }
        if (catalog.isSerialized) {
          throw new BadRequestException(
            `El producto "${catalog.brand} ${catalog.model}" es serializado; debe especificar hardwareItemId`,
          );
        }

        let resolvedCompanyId = line.companyId ?? dto.companyId;
        if (!resolvedCompanyId) {
          const candidates = await this.quantityStockRepository.findAll({
            catalogItemId: line.catalogId,
            locationId: line.sourceLocationId,
            limit: 10,
          });
          const positive = (candidates?.items ?? []).filter((c) => c.stock.quantity > 0);
          if (positive.length === 0) {
            throw new BadRequestException(
              `Stock insuficiente para "${catalog.brand} ${catalog.model}" en ${sourceLoc.name}`,
            );
          }
          if (positive.length > 1) {
            throw new BadRequestException(
              `Existen múltiples empresas con stock de "${catalog.brand} ${catalog.model}" en ${sourceLoc.name}; especifique companyId`,
            );
          }
          resolvedCompanyId = positive[0].companyId;
        }

        const stock = await this.quantityStockRepository.findByCatalogLocationAndCompany(
          line.catalogId,
          line.sourceLocationId,
          resolvedCompanyId,
          tx,
        );

        const demandKey = `${line.catalogId}|${line.sourceLocationId}|${resolvedCompanyId}`;
        const prev = quantitativeDemand.get(demandKey) ?? {
          requested: 0,
          available: stock ? stock.quantity : 0,
        };
        const nextRequested = prev.requested + qty;
        if (nextRequested > prev.available) {
          throw new BadRequestException(
            `Stock insuficiente para "${catalog.brand} ${catalog.model}" en ${sourceLoc.name}. Disponible: ${prev.available}, Requerido: ${nextRequested}`,
          );
        }
        quantitativeDemand.set(demandKey, {
          requested: nextRequested,
          available: prev.available,
        });

        if (!stock) {
          throw new BadRequestException(
            `No existe stock registrado para "${catalog.brand} ${catalog.model}" en ${sourceLoc.name}`,
          );
        }

        ownCompanyIds.add(resolvedCompanyId);
        quantitativeActions.push({
          line,
          catalog,
          companyId: resolvedCompanyId,
          quantityStockId: stock.id,
          sourceLocationName: sourceLoc.name,
        });
      } else {
        throw new BadRequestException(
          'Cada producto propio debe especificar hardwareItemId o catalogId',
        );
      }
    }

    if (ownCompanyIds.size > 1) {
      throw new BadRequestException(
        'No se pueden mezclar productos de distintas empresas en un mismo comprobante. Genere comprobantes separados por empresa.',
      );
    }

    const resolvedCompanyId =
      ownCompanyIds.size === 1 ? Array.from(ownCompanyIds)[0] : dto.companyId;
    if (!resolvedCompanyId) {
      throw new BadRequestException(
        'Debe especificar companyId cuando la venta solo contiene productos por pase de terceros',
      );
    }

    const company = await this.companyRepository.findById(resolvedCompanyId, tx);
    if (!company) {
      throw new NotFoundException(`Empresa con ID "${resolvedCompanyId}" no encontrada`);
    }
    if (!company.active) {
      throw new BadRequestException(`La empresa "${company.name}" se encuentra inactiva`);
    }

    // Ejecutar descuentos atómicos de stock y construir SaleItemEntity[]
    const saleItems: SaleItemEntity[] = [];
    const hardwareItemIds: string[] = [];
    const serials: string[] = [];

    for (const action of serializedActions) {
      const soldHw = action.hardwareItem.markSold();
      await this.hardwareItemRepository.update(soldHw, tx);

      // Nunca alterar lastInboundAt ni purchasePrice en venta
      await this.quantityStockRepository.upsert(
        action.hardwareItem.catalogId,
        action.line.sourceLocationId!,
        action.hardwareItem.companyId,
        -1,
        undefined,
        tx,
      );

      hardwareItemIds.push(action.hardwareItem.id);
      serials.push(action.hardwareItem.serialNumber);

      saleItems.push(
        SaleItemEntity.createOwn({
          sourceLocationId: action.line.sourceLocationId!,
          sourceLocationName: action.sourceLocationName,
          itemId: action.hardwareItem.id,
          catalogId: action.hardwareItem.catalogId,
          descriptionSnapshot: this.buildProductDescription(action.catalog),
          serialNumberSnapshot: action.hardwareItem.serialNumber,
          quantity: 1,
          unitPrice: action.line.unitPrice,
          isGift: action.line.isGift ?? false,
        }),
      );
    }

    for (const action of quantitativeActions) {
      const qty = action.line.quantity ?? 1;
      await this.quantityStockRepository.upsert(
        action.catalog.id,
        action.line.sourceLocationId!,
        action.companyId,
        -qty,
        undefined,
        tx,
      );

      saleItems.push(
        SaleItemEntity.createOwn({
          sourceLocationId: action.line.sourceLocationId!,
          sourceLocationName: action.sourceLocationName,
          quantityStockId: action.quantityStockId,
          catalogId: action.catalog.id,
          descriptionSnapshot: this.buildProductDescription(action.catalog),
          serialNumberSnapshot: null,
          quantity: qty,
          unitPrice: action.line.unitPrice,
          isGift: action.line.isGift ?? false,
        }),
      );
    }

    for (const line of thirdPartyLines) {
      saleItems.push(
        SaleItemEntity.createThirdPartyPass({
          passOriginStore: line.passOriginStore!,
          passBrand: line.passBrand!,
          passModel: line.passModel!,
          serialNumber: line.serialNumber ?? null,
          quantity: line.quantity ?? 1,
          unitPrice: line.unitPrice,
          isGift: line.isGift ?? false,
          passAgreedCost: line.passAgreedCost ?? null,
        }),
      );
    }

    const { totalAmount } = SaleEntity.calculateTaxBreakdown(saleItems);
    this.validatePaymentBreakdown(dto, totalAmount);

    const series = SaleEntity.resolveSeries(dto.receiptType);
    const correlative = await this.saleRepository.findNextCorrelative(
      company.id,
      series,
      tx,
    );
    const issuedAt = new Date();
    const sunatHash =
      dto.receiptType === 'NOTA_VENTA'
        ? null
        : buildSimulatedSunatHash({
            companyRuc: company.ruc,
            series,
            correlative,
            totalAmount,
            issuedAt,
          });

    const saleEntity = SaleEntity.create({
      receiptType: dto.receiptType,
      correlative,
      companyId: company.id,
      locationId: saleLocation.id,
      sellerUserId: seller.id,
      registeredByUserId,
      customerDocType: dto.customerDocType,
      customerDocNumber: dto.customerDocNumber ?? null,
      customerName: dto.customerName,
      customerAddress: dto.customerAddress ?? null,
      observation: dto.observation ?? null,
      paymentMethod: dto.paymentMethod,
      paymentBreakdown: dto.paymentBreakdown ?? null,
      sunatHash,
      originalSaleId,
      items: saleItems,
    });

    const savedSale = await this.saleRepository.create(saleEntity, tx);

    return {
      sale: savedSale,
      hardwareItemIds,
      serials,
      thirdPartyPassCount: thirdPartyLines.length,
    };
  }

  private validateCustomerDocument(dto: CreateSaleCommandDto): void {
    const docNum = dto.customerDocNumber?.trim() ?? '';

    if (dto.receiptType === 'FACTURA' && dto.customerDocType !== 'RUC') {
      throw new BadRequestException(
        'La Factura Electrónica exige customerDocType = RUC y un RUC válido de 11 dígitos',
      );
    }
    if (dto.customerDocType === 'RUC' && !/^\d{11}$/.test(docNum)) {
      throw new BadRequestException(
        'El número de documento RUC debe tener exactamente 11 dígitos numéricos',
      );
    }
    if (dto.customerDocType === 'DNI' && !/^\d{8}$/.test(docNum)) {
      throw new BadRequestException(
        'El número de documento DNI debe tener exactamente 8 dígitos numéricos',
      );
    }
    if (!dto.customerName || !dto.customerName.trim()) {
      throw new BadRequestException('El nombre o razón social del cliente es obligatorio');
    }
  }

  private validatePaymentBreakdown(
    dto: CreateSaleCommandDto,
    totalAmount: number,
  ): void {
    if (dto.paymentMethod === 'MIXTO') {
      if (!dto.paymentBreakdown || dto.paymentBreakdown.length === 0) {
        throw new BadRequestException(
          'El método de pago MIXTO requiere el arreglo paymentBreakdown con el detalle de montos',
        );
      }
      let sum = 0;
      for (const entry of dto.paymentBreakdown) {
        if (entry.amount <= 0) {
          throw new BadRequestException(
            'Cada monto en paymentBreakdown debe ser mayor a 0',
          );
        }
        sum += entry.amount;
      }
      if (Math.abs(sum - totalAmount) > 0.01) {
        throw new BadRequestException(
          `La suma de paymentBreakdown (${sum.toFixed(2)}) debe coincidir con el total de la venta (${totalAmount.toFixed(2)})`,
        );
      }
    } else if (dto.paymentBreakdown && dto.paymentBreakdown.length > 0) {
      const sum = dto.paymentBreakdown.reduce((acc, p) => acc + p.amount, 0);
      if (Math.abs(sum - totalAmount) > 0.01) {
        throw new BadRequestException(
          `La suma de paymentBreakdown (${sum.toFixed(2)}) debe coincidir con el total de la venta (${totalAmount.toFixed(2)})`,
        );
      }
    }
  }

  private buildProductDescription(catalog: CatalogItemEntity): string {
    const specs = [
      catalog.processor,
      catalog.ramCapacity,
      catalog.storageCapacity,
      catalog.gpu,
      catalog.screenSize,
    ]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim());

    const base = `${catalog.brand} ${catalog.model}`.trim();
    return specs.length > 0 ? `${base} (${specs.join(' / ')})` : base;
  }
}
