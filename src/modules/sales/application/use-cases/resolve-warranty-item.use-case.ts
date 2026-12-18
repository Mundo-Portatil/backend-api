import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import { HARDWARE_ITEM_REPOSITORY } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import type { HardwareItemRepositoryPort } from '../../../hardware-items/domain/ports/out/hardware-item-repository.port';
import { LOCATION_REPOSITORY } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationRepositoryPort } from '../../../locations/domain/ports/out/location-repository.port';
import { QUANTITY_STOCK_REPOSITORY } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import type { QuantityStockRepositoryPort } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import type { ResolvedWarrantyItemResponseDto } from '../dto/pending-warranty-item-response.dto';
import type { ResolveWarrantyItemCommandDto } from '../dto/resolve-warranty-item-command.dto';

@Injectable()
export class ResolveWarrantyItemUseCase {
  constructor(
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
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
  ) {}

  async execute(
    warrantyReturnItemId: string,
    dto: ResolveWarrantyItemCommandDto,
    user: { id: string; role: string },
    ipAddress?: string,
  ): Promise<ResolvedWarrantyItemResponseDto> {
    if (user.role !== 'ADMIN' && user.role !== 'ENCARGADO_ALMACEN') {
      throw new ForbiddenException(
        'Solo ADMIN y ENCARGADO_ALMACEN pueden resolver productos en garantía',
      );
    }

    if (!dto.notes || !dto.notes.trim()) {
      throw new BadRequestException('Las notas de resolución son obligatorias');
    }

    if (dto.resolution === 'REINGRESO_STOCK') {
      if (!dto.locationId) {
        throw new BadRequestException(
          'Debe seleccionar una sede activa para reingresar el producto a stock',
        );
      }
      const location = await this.locationRepository.findById(dto.locationId);
      if (!location || !location.active) {
        throw new BadRequestException(
          'La sede destino seleccionada no existe o se encuentra inactiva',
        );
      }
    }

    const result = await this.transactionManager.runInTransaction(async (tx) => {
      const found = await this.warrantyRepository.findWarrantyItemById(
        warrantyReturnItemId,
        tx,
      );
      if (!found) {
        throw new NotFoundException(
          `Ítem de garantía con ID "${warrantyReturnItemId}" no encontrado`,
        );
      }

      const { item, warranty, originalCompanyId } = found;
      if (
        item.disposition !== 'EN_GARANTIA' ||
        item.resolutionStatus !== 'PENDIENTE'
      ) {
        throw new BadRequestException(
          `El producto "${item.descriptionSnapshot}" ya fue resuelto o no se encuentra pendiente de garantía (estado: ${item.resolutionStatus})`,
        );
      }

      let hardwareStatus: 'EN_STOCK' | 'DE_BAJA' | null = null;
      let resolvedCompanyId = item.companyId ?? originalCompanyId;
      let resolvedLocationId: string | null =
        dto.resolution === 'REINGRESO_STOCK' ? dto.locationId! : warranty.locationId;
      let resolvedSerialNumber = item.serialNumberSnapshot;

      if (item.hardwareItemId) {
        const hw = await this.hardwareItemRepository.findById(
          item.hardwareItemId,
          undefined,
          tx,
        );
        if (!hw) {
          throw new NotFoundException(
            `Equipo serializado con ID "${item.hardwareItemId}" no encontrado`,
          );
        }
        if (hw.status !== 'EN_GARANTIA') {
          throw new BadRequestException(
            `El equipo con serie ${hw.serialNumber} debe estar en estado EN_GARANTIA (actual: ${hw.status})`,
          );
        }

        const updatedHw = await this.hardwareItemRepository.update(
          hw.resolveWarranty(dto.resolution, dto.locationId),
          tx,
        );
        hardwareStatus = updatedHw.status as 'EN_STOCK' | 'DE_BAJA';
        resolvedCompanyId = updatedHw.companyId;
        resolvedLocationId = updatedHw.locationId;
        resolvedSerialNumber = updatedHw.serialNumber;

        if (dto.resolution === 'REINGRESO_STOCK') {
          const existingQs =
            await this.quantityStockRepository.findByCatalogLocationAndCompany?.(
              updatedHw.catalogId,
              dto.locationId!,
              updatedHw.companyId,
              tx,
            );
          const priceToKeep =
            existingQs && existingQs.purchasePrice !== null
              ? undefined
              : (updatedHw.purchasePrice ?? undefined);

          await this.quantityStockRepository.upsert(
            updatedHw.catalogId,
            dto.locationId!,
            updatedHw.companyId,
            1,
            priceToKeep,
            tx,
          );
        }
      } else {
        if (dto.resolution === 'REINGRESO_STOCK') {
          if (!item.catalogId) {
            throw new BadRequestException(
              `El producto "${item.descriptionSnapshot}" no posee catálogo asociado para reingreso a stock`,
            );
          }
          await this.quantityStockRepository.upsert(
            item.catalogId,
            dto.locationId!,
            resolvedCompanyId,
            item.quantity,
            undefined,
            tx,
          );
        }
      }

      const resolvedItemEntity = item.resolve(
        dto.resolution,
        user.id,
        dto.resolution === 'REINGRESO_STOCK' ? dto.locationId! : null,
        dto.notes,
      );

      const savedItem = await this.warrantyRepository.resolveWarrantyItem(
        resolvedItemEntity,
        tx,
      );

      return {
        savedItem,
        warrantyCode: warranty.code,
        hardwareStatus,
        resolvedCompanyId,
        resolvedLocationId,
        resolvedSerialNumber,
      };
    });

    await this.auditLogPort.record({
      userId: user.id,
      action: 'WARRANTY_ITEM_RESOLVED',
      module: 'sales',
      payload: {
        source: 'WARRANTY_RETURN',
        warrantyReturnItemId: result.savedItem.id,
        warrantyCode: result.warrantyCode,
        itemId: result.savedItem.hardwareItemId,
        hardwareItemId: result.savedItem.hardwareItemId,
        serialNumber: result.resolvedSerialNumber,
        catalogId: result.savedItem.catalogId,
        companyId: result.resolvedCompanyId,
        quantity: result.savedItem.quantity,
        resolution: dto.resolution,
        locationId: result.resolvedLocationId,
        notes: dto.notes.trim(),
      },
      ipAddress,
    });

    return {
      source: 'WARRANTY_RETURN',
      warrantyReturnItemId: result.savedItem.id,
      hardwareItemId: result.savedItem.hardwareItemId,
      serialNumber: result.resolvedSerialNumber,
      catalogId: result.savedItem.catalogId,
      companyId: result.resolvedCompanyId,
      locationId: result.resolvedLocationId,
      quantity: result.savedItem.quantity,
      resolution: dto.resolution,
      resolutionStatus: dto.resolution,
      hardwareStatus: result.hardwareStatus,
      resolvedAt: result.savedItem.resolvedAt ?? new Date(),
      notes: dto.notes.trim(),
    };
  }
}
