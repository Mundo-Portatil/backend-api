import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  SALES_RULES_CONFIG,
  defaultSalesRulesConfig,
  type SalesRulesConfigPort,
} from '../../domain/config/sales-rules.config';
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
import type { CompanyEntity } from '../../../companies/domain/entities/company.entity';
import { LOCATION_REPOSITORY } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationRepositoryPort } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { USER_REPOSITORY } from '../../../users/domain/ports/out/user-repository.port';
import type { UserRepositoryPort } from '../../../users/domain/ports/out/user-repository.port';
import type { UserEntity } from '../../../users/domain/entities/user.entity';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import {
  SaleEntity,
  type CustomerDocTypeValue,
} from '../../domain/entities/sale.entity';
import { SaleItemEntity } from '../../domain/entities/sale-item.entity';
import {
  FREE_TRANSFER_LEGEND,
  buildSimulatedSunatHash,
} from '../../domain/services/sunat-payload.util';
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

export interface SalePrefetchedContext {
  locationsById: Map<string, LocationEntity>;
  seller: UserEntity;
  catalogsById: Map<string, CatalogItemEntity>;
  companiesById: Map<string, CompanyEntity>;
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
    @Optional()
    @Inject(SALES_RULES_CONFIG)
    private readonly salesRulesConfig: SalesRulesConfigPort = defaultSalesRulesConfig,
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

    const prefetched = await this.validateAndPrefetchContext(dto);

    const created = await this.transactionManager.runInTransaction((tx) =>
      this.executeWithinTransaction(tx, dto, user.id, null, prefetched),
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
        isFreeTransfer: created.sale.isFreeTransfer,
        referenceSaleId: created.sale.referenceSaleId,
        hardwareItemIds: created.hardwareItemIds,
        serials: created.serials,
        thirdPartyPassCount: created.thirdPartyPassCount,
      },
      ipAddress,
    });

    return toSaleDetailDto(created.sale);
  }

  async validateAndPrefetchContext(
    dto: CreateSaleCommandDto,
  ): Promise<SalePrefetchedContext> {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('La venta debe incluir al menos un ítem');
    }

    this.validateCustomerDocument(dto);

    const isFreeTransfer = Boolean(dto.isFreeTransfer);
    const locationIds = new Set<string>([dto.locationId]);
    const catalogIds = new Set<string>();
    const companyIds = new Set<string>();

    if (dto.companyId) {
      companyIds.add(dto.companyId);
    }

    for (const line of dto.items) {
      if (line.unitPrice < 0) {
        throw new BadRequestException('El precio unitario no puede ser negativo');
      }

      if (isFreeTransfer) {
        if (line.isThirdPartyPass) {
          throw new BadRequestException(
            'Una transferencia gratuita no puede incluir pases de terceros',
          );
        }
        if (line.unitPrice !== 0) {
          throw new BadRequestException(
            'En una transferencia gratuita todos los productos deben tener precio unitario 0',
          );
        }
        if (
          line.referenceUnitValue === undefined ||
          line.referenceUnitValue === null ||
          line.referenceUnitValue <= 0
        ) {
          throw new BadRequestException(
            'Cada producto de una transferencia gratuita requiere un valor referencial unitario mayor a 0',
          );
        }
      } else {
        if (line.isGift) {
          if (line.unitPrice !== 0) {
            throw new BadRequestException(
              'Los productos marcados como regalo (isGift: true) deben tener unitPrice igual a 0',
            );
          }
        } else if (line.unitPrice <= 0) {
          throw new BadRequestException(
            'Los productos que no son regalo deben tener un precio de venta mayor a 0',
          );
        }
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
        continue;
      }

      if (!line.sourceLocationId) {
        throw new BadRequestException(
          'Cada producto propio debe indicar su ubicación de descuento (sourceLocationId)',
        );
      }
      locationIds.add(line.sourceLocationId);

      if (!line.hardwareItemId && !line.catalogId) {
        throw new BadRequestException(
          'Cada producto propio debe especificar hardwareItemId o catalogId',
        );
      }
      if (line.catalogId) {
        catalogIds.add(line.catalogId);
      }
      if (line.companyId) {
        companyIds.add(line.companyId);
      }
    }

    const [locationsList, seller, catalogsList, companiesList] = await Promise.all([
      Promise.all(Array.from(locationIds).map((id) => this.locationRepository.findById(id))),
      this.userRepository.findById(dto.sellerUserId),
      Promise.all(Array.from(catalogIds).map((id) => this.catalogRepository.findById(id))),
      Promise.all(Array.from(companyIds).map((id) => this.companyRepository.findById(id))),
    ]);

    const locationsById = new Map<string, LocationEntity>();
    const locationIdList = Array.from(locationIds);
    locationIdList.forEach((id, idx) => {
      const loc = locationsList[idx];
      if (loc) {
        locationsById.set(id, loc);
      }
    });

    const saleLocation = locationsById.get(dto.locationId);
    if (!saleLocation || !saleLocation.active) {
      throw new BadRequestException('La ubicación de venta no existe o se encuentra inactiva');
    }

    for (const id of locationIdList) {
      if (id === dto.locationId) continue;
      const sourceLoc = locationsById.get(id);
      if (!sourceLoc || !sourceLoc.active) {
        throw new BadRequestException(
          `La ubicación origen "${id}" no existe o está inactiva`,
        );
      }
    }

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

    const catalogsById = new Map<string, CatalogItemEntity>();
    Array.from(catalogIds).forEach((id, idx) => {
      const cat = catalogsList[idx];
      if (cat) {
        catalogsById.set(id, cat);
      }
    });

    const companiesById = new Map<string, CompanyEntity>();
    Array.from(companyIds).forEach((id, idx) => {
      const comp = companiesList[idx];
      if (comp) {
        companiesById.set(id, comp);
      }
    });

    return { locationsById, seller, catalogsById, companiesById };
  }

  async executeWithinTransaction(
    tx: unknown,
    dto: CreateSaleCommandDto,
    registeredByUserId: string,
    originalSaleId: string | null = null,
    prefetchedContext?: SalePrefetchedContext,
  ): Promise<SaleCreationResult> {
    const context = prefetchedContext ?? (await this.validateAndPrefetchContext(dto));

    const isFreeTransfer = Boolean(dto.isFreeTransfer);
    const saleLocation = context.locationsById.get(dto.locationId)!;
    const seller = context.seller;
    const resolvedCustomer = this.resolveAndValidateCustomer(dto);

    const ownCompanyIds = new Set<string>();

    const seenHardwareIds = new Set<string>();
    const serializedLines: CreateSaleItemCommandDto[] = [];
    const quantitativeLines: CreateSaleItemCommandDto[] = [];
    const thirdPartyLines: CreateSaleItemCommandDto[] = [];

    for (const line of dto.items) {
      if (line.isThirdPartyPass) {
        thirdPartyLines.push(line);
        continue;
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
        serializedLines.push(line);
      } else if (line.catalogId) {
        const qty = line.quantity ?? 1;
        if (!Number.isInteger(qty) || qty <= 0) {
          throw new BadRequestException('La cantidad debe ser un entero positivo');
        }
        quantitativeLines.push(line);
      }
    }

    // 1. Cargar todos los HardwareItems en paralelo dentro de la tx
    const hardwareItemsList = await Promise.all(
      serializedLines.map((line) =>
        this.hardwareItemRepository.findById(line.hardwareItemId!, undefined, tx),
      ),
    );

    const serializedActions: Array<{
      line: CreateSaleItemCommandDto;
      hardwareItem: HardwareItemEntity;
      catalog: CatalogItemEntity;
      sourceLocationName: string;
    }> = [];

    const missingCatalogIds = new Set<string>();
    hardwareItemsList.forEach((hw, idx) => {
      const line = serializedLines[idx];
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
      if (!context.catalogsById.has(hw.catalogId)) {
        missingCatalogIds.add(hw.catalogId);
      }
    });

    if (missingCatalogIds.size > 0) {
      const missingCatalogs = await Promise.all(
        Array.from(missingCatalogIds).map((id) => this.catalogRepository.findById(id)),
      );
      Array.from(missingCatalogIds).forEach((id, idx) => {
        const cat = missingCatalogs[idx];
        if (cat) {
          context.catalogsById.set(id, cat);
        }
      });
    }

    hardwareItemsList.forEach((hw, idx) => {
      const line = serializedLines[idx];
      const item = hw!;
      const catalog = context.catalogsById.get(item.catalogId);
      if (!catalog) {
        throw new NotFoundException(`Catálogo "${item.catalogId}" no encontrado`);
      }
      const sourceLoc = context.locationsById.get(line.sourceLocationId!)!;
      ownCompanyIds.add(item.companyId);
      serializedActions.push({
        line,
        hardwareItem: item,
        catalog,
        sourceLocationName: sourceLoc.name,
      });
    });

    // 2. Validar y resolver líneas cuantitativas en paralelo
    const quantitativeResolutionList = await Promise.all(
      quantitativeLines.map(async (line) => {
        const catalog = context.catalogsById.get(line.catalogId!);
        if (!catalog) {
          throw new NotFoundException(
            `Producto de catálogo "${line.catalogId}" no encontrado`,
          );
        }
        if (catalog.isSerialized) {
          throw new BadRequestException(
            `El producto "${catalog.brand} ${catalog.model}" es serializado; debe especificar hardwareItemId`,
          );
        }

        const sourceLoc = context.locationsById.get(line.sourceLocationId!)!;
        let resolvedCompanyId = line.companyId;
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
          if (positive.length === 1) {
            resolvedCompanyId = positive[0].companyId;
          } else if (dto.companyId && positive.some((c) => c.companyId === dto.companyId)) {
            resolvedCompanyId = dto.companyId;
          } else {
            throw new BadRequestException(
              `Existen múltiples empresas con stock de "${catalog.brand} ${catalog.model}" en ${sourceLoc.name}; especifique companyId`,
            );
          }
        }

        const stock = await this.quantityStockRepository.findByCatalogLocationAndCompany(
          line.catalogId!,
          line.sourceLocationId!,
          resolvedCompanyId,
          tx,
        );

        return { line, catalog, sourceLoc, resolvedCompanyId, stock };
      }),
    );

    const quantitativeActions: Array<{
      line: CreateSaleItemCommandDto;
      catalog: CatalogItemEntity;
      companyId: string;
      quantityStockId: string;
      sourceLocationName: string;
    }> = [];
    const quantitativeDemand = new Map<string, { requested: number; available: number }>();

    for (const res of quantitativeResolutionList) {
      const qty = res.line.quantity ?? 1;
      const demandKey = `${res.line.catalogId}|${res.line.sourceLocationId}|${res.resolvedCompanyId}`;
      const prev = quantitativeDemand.get(demandKey) ?? {
        requested: 0,
        available: res.stock ? res.stock.quantity : 0,
      };
      const nextRequested = prev.requested + qty;
      if (nextRequested > prev.available) {
        throw new BadRequestException(
          `Stock insuficiente para "${res.catalog.brand} ${res.catalog.model}" en ${res.sourceLoc.name}. Disponible: ${prev.available}, Requerido: ${nextRequested}`,
        );
      }
      quantitativeDemand.set(demandKey, {
        requested: nextRequested,
        available: prev.available,
      });

      if (!res.stock) {
        throw new BadRequestException(
          `No existe stock registrado para "${res.catalog.brand} ${res.catalog.model}" en ${res.sourceLoc.name}`,
        );
      }

      ownCompanyIds.add(res.resolvedCompanyId);
      quantitativeActions.push({
        line: res.line,
        catalog: res.catalog,
        companyId: res.resolvedCompanyId,
        quantityStockId: res.stock.id,
        sourceLocationName: res.sourceLoc.name,
      });
    }

    const strictSingleCompany = this.salesRulesConfig.isStrictSingleCompany();
    if (strictSingleCompany) {
      if (ownCompanyIds.size > 1) {
        throw new BadRequestException(
          'No se permite mezclar productos de distintas empresas en un mismo comprobante',
        );
      }
      if (
        ownCompanyIds.size === 1 &&
        dto.companyId?.trim() &&
        !ownCompanyIds.has(dto.companyId.trim())
      ) {
        throw new BadRequestException(
          'En modo de empresa única, la empresa de facturación debe coincidir con la empresa propietaria de los productos',
        );
      }
    }

    const resolvedCompanyId =
      dto.companyId?.trim() ||
      (ownCompanyIds.size === 1 ? Array.from(ownCompanyIds)[0] : undefined);
    if (!resolvedCompanyId) {
      throw new BadRequestException(
        'Debe seleccionar la empresa de facturación (companyId) a nombre de la cual saldrá el comprobante',
      );
    }

    const company =
      context.companiesById.get(resolvedCompanyId) ??
      (await this.companyRepository.findById(resolvedCompanyId, tx));
    if (!company) {
      throw new NotFoundException(`Empresa con ID "${resolvedCompanyId}" no encontrada`);
    }
    if (!company.active) {
      throw new BadRequestException(`La empresa "${company.name}" se encuentra inactiva`);
    }

    // 3. Agrupar descuentos de QuantityStock por tupla única (catalogId, locationId, companyId)
    const stockDecrementGroups = new Map<
      string,
      { catalogId: string; locationId: string; companyId: string; amount: number }
    >();

    const addDecrement = (catalogId: string, locationId: string, companyId: string, qty: number) => {
      const key = `${catalogId}|${locationId}|${companyId}`;
      const existing = stockDecrementGroups.get(key);
      if (existing) {
        existing.amount += qty;
      } else {
        stockDecrementGroups.set(key, { catalogId, locationId, companyId, amount: qty });
      }
    };

    const saleItems: SaleItemEntity[] = [];
    const hardwareItemIds: string[] = [];
    const serials: string[] = [];

    for (const action of serializedActions) {
      addDecrement(
        action.hardwareItem.catalogId,
        action.line.sourceLocationId!,
        action.hardwareItem.companyId,
        1,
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
          unitPrice: isFreeTransfer ? 0 : action.line.unitPrice,
          isGift: isFreeTransfer ? true : (action.line.isGift ?? false),
          referenceUnitValue: action.line.referenceUnitValue ?? null,
        }),
      );
    }

    for (const action of quantitativeActions) {
      const qty = action.line.quantity ?? 1;
      addDecrement(action.catalog.id, action.line.sourceLocationId!, action.companyId, qty);

      saleItems.push(
        SaleItemEntity.createOwn({
          sourceLocationId: action.line.sourceLocationId!,
          sourceLocationName: action.sourceLocationName,
          quantityStockId: action.quantityStockId,
          catalogId: action.catalog.id,
          descriptionSnapshot: this.buildProductDescription(action.catalog),
          serialNumberSnapshot: null,
          quantity: qty,
          unitPrice: isFreeTransfer ? 0 : action.line.unitPrice,
          isGift: isFreeTransfer ? true : (action.line.isGift ?? false),
          referenceUnitValue: action.line.referenceUnitValue ?? null,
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

    const { totalAmount } = SaleEntity.calculateTaxBreakdown(
      saleItems,
      isFreeTransfer,
    );
    this.validatePaymentBreakdown(dto, totalAmount, isFreeTransfer);

    const series = SaleEntity.resolveSeries(dto.receiptType);

    // Ejecutar en paralelo: actualización de HardwareItem + decrementos agrupados en QuantityStock + correlativo
    const [, , correlative] = await Promise.all([
      Promise.all(
        serializedActions.map((action) =>
          this.hardwareItemRepository.update(action.hardwareItem.markSold(), tx),
        ),
      ),
      Promise.all(
        Array.from(stockDecrementGroups.values()).map((g) =>
          this.quantityStockRepository.upsert(
            g.catalogId,
            g.locationId,
            g.companyId,
            -g.amount,
            undefined,
            tx,
          ),
        ),
      ),
      this.saleRepository.findNextCorrelative(company.id, series, tx),
    ]);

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
      customerDocType: resolvedCustomer.customerDocType,
      customerDocNumber: resolvedCustomer.customerDocNumber,
      customerName: resolvedCustomer.customerName,
      customerAddress: dto.customerAddress ?? null,
      observation: dto.observation ?? null,
      paymentMethod: dto.paymentMethod,
      paymentBreakdown: isFreeTransfer ? [] : (dto.paymentBreakdown ?? null),
      sunatHash,
      originalSaleId,
      isFreeTransfer,
      freeTransferLegend: isFreeTransfer
        ? dto.freeTransferLegend?.trim() || FREE_TRANSFER_LEGEND
        : null,
      referenceSaleId: isFreeTransfer ? (dto.referenceSaleId ?? null) : null,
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
    this.resolveAndValidateCustomer(dto);
  }

  private resolveAndValidateCustomer(dto: CreateSaleCommandDto): {
    customerDocType: CustomerDocTypeValue;
    customerDocNumber: string | null;
    customerName: string;
  } {
    const docNum = dto.customerDocNumber?.trim() ?? '';
    let docType: CustomerDocTypeValue = dto.customerDocType ?? 'SIN_DOC';

    if (!docNum) {
      docType = 'SIN_DOC';
    } else if (docType === 'SIN_DOC') {
      if (/^\d{8}$/.test(docNum)) {
        docType = 'DNI';
      } else if (/^\d{11}$/.test(docNum)) {
        docType = 'RUC';
      } else {
        throw new BadRequestException(
          'El número de documento debe tener 8 dígitos numéricos (DNI) u 11 dígitos numéricos (RUC)',
        );
      }
    } else if (docType === 'RUC' && !/^\d{11}$/.test(docNum)) {
      throw new BadRequestException(
        'El número de documento RUC debe tener exactamente 11 dígitos numéricos',
      );
    } else if (docType === 'DNI' && !/^\d{8}$/.test(docNum)) {
      throw new BadRequestException(
        'El número de documento DNI debe tener exactamente 8 dígitos numéricos',
      );
    }

    return {
      customerDocType: docType,
      customerDocNumber: docType === 'SIN_DOC' ? null : docNum,
      customerName: dto.customerName?.trim() ?? '',
    };
  }

  private validatePaymentBreakdown(
    dto: CreateSaleCommandDto,
    totalAmount: number,
    isFreeTransfer: boolean,
  ): void {
    if (isFreeTransfer) {
      if (
        dto.paymentBreakdown &&
        dto.paymentBreakdown.some((entry) => entry.amount > 0)
      ) {
        throw new BadRequestException(
          'Una transferencia gratuita no debe registrar montos cobrados en paymentBreakdown',
        );
      }
      return;
    }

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
