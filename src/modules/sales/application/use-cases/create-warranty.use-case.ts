import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import { WARRANTY_CODE_GENERATOR } from '../../domain/ports/out/warranty-code-generator.port';
import type { WarrantyCodeGeneratorPort } from '../../domain/ports/out/warranty-code-generator.port';
import { HARDWARE_ITEM_REPOSITORY } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import type { HardwareItemRepositoryPort } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import { QUANTITY_STOCK_REPOSITORY } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import type { QuantityStockRepositoryPort } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import { LOCATION_REPOSITORY } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationRepositoryPort } from '../../../locations/domain/ports/out/location-repository.port';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import { WarrantyReturnEntity } from '../../domain/entities/warranty-return.entity';
import type { CreateWarrantyCommandDto } from '../dto/create-warranty-command.dto';
import {
  toSaleDetailDto,
  type SaleDetailResponseDto,
} from '../dto/sale-response.dto';
import type { WarrantyResponseDto } from '../dto/warranty-response.dto';
import { CreateSaleUseCase } from './create-sale.use-case';

@Injectable()
export class CreateWarrantyUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
    @Inject(WARRANTY_CODE_GENERATOR)
    private readonly codeGenerator: WarrantyCodeGeneratorPort,
    @Inject(HARDWARE_ITEM_REPOSITORY)
    private readonly hardwareItemRepository: HardwareItemRepositoryPort,
    @Inject(QUANTITY_STOCK_REPOSITORY)
    private readonly quantityStockRepository: QuantityStockRepositoryPort,
    @Inject(LOCATION_REPOSITORY)
    private readonly locationRepository: LocationRepositoryPort,
    @Inject(TRANSACTION_MANAGER_PORT)
    private readonly transactionManager: TransactionManagerPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
    private readonly createSaleUseCase: CreateSaleUseCase,
  ) {}

  async execute(
    dto: CreateWarrantyCommandDto,
    user: { id: string; role: string },
    ipAddress?: string,
  ): Promise<WarrantyResponseDto> {
    if (user.role !== 'ADMIN' && user.role !== 'ENCARGADO_ALMACEN') {
      throw new ForbiddenException(
        'Solo ADMIN y ENCARGADO_ALMACEN pueden procesar garantías',
      );
    }

    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestException('El motivo de la garantía es obligatorio');
    }

    if (dto.type === 'DEVOLUCION_DINERO' && dto.replacementSale) {
      throw new BadRequestException(
        'No se debe enviar replacementSale en una garantía DEVOLUCION_DINERO',
      );
    }
    if (dto.type === 'CAMBIO_EQUIPO' && !dto.replacementSale) {
      throw new BadRequestException(
        'La modalidad CAMBIO_EQUIPO requiere los datos de replacementSale',
      );
    }

    if (dto.restockSaleItemIds && dto.restockSaleItemIds.length > 0) {
      const uniqueIds = new Set(dto.restockSaleItemIds);
      if (uniqueIds.size !== dto.restockSaleItemIds.length) {
        throw new BadRequestException('restockSaleItemIds contiene IDs duplicados');
      }
    }

    const [warrantyLocation, code, replacementPrefetched] = await Promise.all([
      this.locationRepository.findById(dto.locationId),
      this.generateUniqueCode(),
      dto.type === 'CAMBIO_EQUIPO' && dto.replacementSale
        ? this.createSaleUseCase.validateAndPrefetchContext(dto.replacementSale)
        : Promise.resolve(undefined),
    ]);

    if (!warrantyLocation || !warrantyLocation.active) {
      throw new BadRequestException(
        'La ubicación de recepción de garantía no existe o está inactiva',
      );
    }

    let replacementSaleDto: SaleDetailResponseDto | null = null;
    const affectedHardwareIds: string[] = [];
    const affectedSerials: string[] = [];

    const savedWarranty = await this.transactionManager.runInTransaction(async (tx) => {
      const [originalSale, existingWarranty, returnedHw] = await Promise.all([
        this.saleRepository.findById(dto.originalSaleId, tx),
        this.warrantyRepository.findByOriginalSaleId(dto.originalSaleId, tx),
        this.hardwareItemRepository.findById(dto.returnedHardwareItemId, undefined, tx),
      ]);

      if (!originalSale) {
        throw new NotFoundException(
          `Comprobante original con ID "${dto.originalSaleId}" no encontrado`,
        );
      }
      if (originalSale.status === 'ANULADA') {
        throw new BadRequestException(
          `El comprobante ${originalSale.receiptNumber} ya se encuentra anulado`,
        );
      }
      if (existingWarranty) {
        throw new ConflictException(
          `El comprobante ${originalSale.receiptNumber} ya tiene registrada la garantía ${existingWarranty.code}`,
        );
      }

      const returnedSaleLine = originalSale.items.find(
        (item) => item.itemId === dto.returnedHardwareItemId && !item.isThirdPartyPass,
      );
      if (!returnedSaleLine) {
        throw new BadRequestException(
          `El equipo "${dto.returnedHardwareItemId}" no pertenece como ítem serializado propio a la boleta ${originalSale.receiptNumber}`,
        );
      }

      if (!returnedHw) {
        throw new NotFoundException(
          `Equipo con ID "${dto.returnedHardwareItemId}" no encontrado`,
        );
      }
      if (returnedHw.status !== 'VENDIDO') {
        throw new BadRequestException(
          `El equipo con serie ${returnedHw.serialNumber} debe estar en estado VENDIDO (actual: ${returnedHw.status})`,
        );
      }

      // 1. Anular venta original y pasar equipo devuelto a EN_GARANTIA en paralelo
      const voidedSale = originalSale.void(
        `Garantía ${code} (${dto.type}): ${dto.reason.trim()}`,
        user.id,
      );
      const inWarrantyHw = returnedHw.markInWarranty(warrantyLocation.id);

      await Promise.all([
        this.saleRepository.updateVoidStatus(voidedSale, tx),
        this.hardwareItemRepository.update(inWarrantyHw, tx),
      ]);
      affectedHardwareIds.push(returnedHw.id);
      affectedSerials.push(returnedHw.serialNumber);

      // 3. Reingresar otros ítems de la boleta si se indicó restockSaleItemIds
      if (dto.restockSaleItemIds && dto.restockSaleItemIds.length > 0) {
        for (const saleItemId of dto.restockSaleItemIds) {
          const line = originalSale.items.find((i) => i.id === saleItemId);
          if (!line) {
            throw new BadRequestException(
              `La línea "${saleItemId}" no pertenece al comprobante ${originalSale.receiptNumber}`,
            );
          }
          if (line.itemId === dto.returnedHardwareItemId) {
            throw new BadRequestException(
              'El equipo devuelto por falla no puede incluirse en restockSaleItemIds',
            );
          }
          if (line.isThirdPartyPass) {
            throw new BadRequestException(
              `La línea "${saleItemId}" es un pase de terceros y no puede reingresarse a inventario propio`,
            );
          }
          if (!line.catalogId || !line.sourceLocationId) {
            throw new BadRequestException(
              `La línea "${saleItemId}" no posee catálogo o ubicación origen para reingreso`,
            );
          }

          if (line.itemId) {
            const hwToRestock = await this.hardwareItemRepository.findById(
              line.itemId,
              undefined,
              tx,
            );
            if (!hwToRestock || hwToRestock.status !== 'VENDIDO') {
              throw new BadRequestException(
                `El ítem serializado de la línea "${saleItemId}" no está disponible en estado VENDIDO para reingreso`,
              );
            }
            const restockedHw = hwToRestock.returnToStockFromSale(line.sourceLocationId);
            await this.hardwareItemRepository.update(restockedHw, tx);
            await this.quantityStockRepository.upsert(
              hwToRestock.catalogId,
              line.sourceLocationId,
              hwToRestock.companyId,
              1,
              undefined,
              tx,
            );
            affectedHardwareIds.push(hwToRestock.id);
            affectedSerials.push(hwToRestock.serialNumber);
          } else {
            let restockCompanyId = originalSale.companyId;
            if (line.quantityStockId && this.quantityStockRepository.findById) {
              const originalQs = await this.quantityStockRepository.findById(
                line.quantityStockId,
                tx,
              );
              if (originalQs?.companyId) {
                restockCompanyId = originalQs.companyId;
              }
            }
            await this.quantityStockRepository.upsert(
              line.catalogId,
              line.sourceLocationId,
              restockCompanyId,
              line.quantity,
              undefined,
              tx,
            );
          }
        }
      }

      // 4. Si es CAMBIO_EQUIPO, emitir la nueva venta vinculada en la misma tx
      let replacementSaleId: string | null = null;
      let replacementTotalAmount: number | null = null;

      if (dto.type === 'CAMBIO_EQUIPO' && dto.replacementSale) {
        const replacementResult = await this.createSaleUseCase.executeWithinTransaction(
          tx,
          dto.replacementSale,
          user.id,
          originalSale.id,
          replacementPrefetched,
        );
        replacementSaleId = replacementResult.sale.id;
        replacementTotalAmount = replacementResult.sale.totalAmount;
        replacementSaleDto = toSaleDetailDto(replacementResult.sale);
        affectedHardwareIds.push(...replacementResult.hardwareItemIds);
        affectedSerials.push(...replacementResult.serials);
      }

      // 5. Registrar WarrantyReturn
      const warrantyEntity = WarrantyReturnEntity.create({
        code,
        type: dto.type,
        originalSaleId: originalSale.id,
        originalTotalAmount: originalSale.totalAmount,
        replacementSaleId,
        replacementTotalAmount,
        returnedHardwareItemId: returnedHw.id,
        reason: dto.reason,
        processedByUserId: user.id,
        locationId: warrantyLocation.id,
      });

      return this.warrantyRepository.create(warrantyEntity, tx);
    });

    await this.auditLogPort.record({
      userId: user.id,
      action: 'WARRANTY_RETURN_CREATED',
      module: 'sales',
      payload: {
        warrantyId: savedWarranty.id,
        code: savedWarranty.code,
        type: savedWarranty.type,
        originalSaleId: savedWarranty.originalSaleId,
        originalReceiptNumber: savedWarranty.originalReceiptNumber,
        replacementSaleId: savedWarranty.replacementSaleId,
        replacementReceiptNumber: savedWarranty.replacementReceiptNumber,
        returnedHardwareItemId: savedWarranty.returnedHardwareItemId,
        hardwareItemIds: affectedHardwareIds,
        serials: affectedSerials,
        refundAmount: savedWarranty.refundAmount,
        extraChargedAmount: savedWarranty.extraChargedAmount,
        reason: savedWarranty.reason,
      },
      ipAddress,
    });

    return {
      id: savedWarranty.id,
      code: savedWarranty.code,
      type: savedWarranty.type,
      originalSaleId: savedWarranty.originalSaleId,
      originalReceiptNumber: savedWarranty.originalReceiptNumber ?? '',
      replacementSaleId: savedWarranty.replacementSaleId,
      replacementReceiptNumber: savedWarranty.replacementReceiptNumber ?? null,
      returnedHardwareItemId: savedWarranty.returnedHardwareItemId,
      returnedSerialNumber: savedWarranty.returnedSerialNumber ?? '',
      reason: savedWarranty.reason,
      refundAmount: savedWarranty.refundAmount,
      extraChargedAmount: savedWarranty.extraChargedAmount,
      processedByUserId: savedWarranty.processedByUserId,
      processedByName: savedWarranty.processedByName ?? '',
      locationId: savedWarranty.locationId,
      locationName: savedWarranty.locationName ?? warrantyLocation.name,
      createdAt: savedWarranty.createdAt,
      replacementSale: replacementSaleDto,
    };
  }

  private async generateUniqueCode(): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const candidate = await this.codeGenerator.generateCode();
      const exists = await this.warrantyRepository.existsByCode(candidate);
      if (!exists) {
        return candidate;
      }
    }
    return this.codeGenerator.generateCode();
  }
}
