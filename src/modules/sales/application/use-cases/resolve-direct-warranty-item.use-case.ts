import {
  BadRequestException,
  ConflictException,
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
export class ResolveDirectWarrantyItemUseCase {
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
    hardwareItemId: string,
    dto: ResolveWarrantyItemCommandDto,
    user: { id: string; role: string },
    ipAddress?: string,
  ): Promise<ResolvedWarrantyItemResponseDto> {
    if (user.role !== 'ADMIN' && user.role !== 'ENCARGADO_ALMACEN') {
      throw new ForbiddenException(
        'Solo ADMIN y ENCARGADO_ALMACEN pueden resolver equipos en garantía',
      );
    }

    if (!dto.notes || !dto.notes.trim()) {
      throw new BadRequestException('Las notas de resolución son obligatorias');
    }

    if (dto.resolution === 'REINGRESO_STOCK') {
      if (!dto.locationId) {
        throw new BadRequestException(
          'Debe seleccionar una sede activa para reingresar el equipo a stock',
        );
      }
      const location = await this.locationRepository.findById(dto.locationId);
      if (!location || !location.active) {
        throw new BadRequestException(
          'La sede destino seleccionada no existe o se encuentra inactiva',
        );
      }
    }

    const updatedHw = await this.transactionManager.runInTransaction(async (tx) => {
      const [hw, hasPendingWarrantyItem] = await Promise.all([
        this.hardwareItemRepository.findById(hardwareItemId, undefined, tx),
        this.warrantyRepository.hasPendingWarrantyItemForHardware(
          hardwareItemId,
          tx,
        ),
      ]);

      if (!hw) {
        throw new NotFoundException(
          `Equipo serializado con ID "${hardwareItemId}" no encontrado`,
        );
      }
      if (hw.status !== 'EN_GARANTIA') {
        throw new BadRequestException(
          `El equipo con serie ${hw.serialNumber} debe estar en estado EN_GARANTIA (actual: ${hw.status})`,
        );
      }
      if (hasPendingWarrantyItem) {
        throw new ConflictException(
          `El equipo con serie ${hw.serialNumber} posee un registro de garantía por venta pendiente; resuélvalo desde la fila vinculada a su garantía`,
        );
      }

      const resolvedHw = hw.resolveWarranty(dto.resolution, dto.locationId);
      const saved = await this.hardwareItemRepository.update(resolvedHw, tx);

      if (dto.resolution === 'REINGRESO_STOCK') {
        // Preservar lastInboundAt y purchasePrice existente en QuantityStock
        const existingQs =
          await this.quantityStockRepository.findByCatalogLocationAndCompany?.(
            hw.catalogId,
            dto.locationId!,
            hw.companyId,
            tx,
          );
        const priceToKeep =
          existingQs && existingQs.purchasePrice !== null
            ? undefined
            : (hw.purchasePrice ?? undefined);

        await this.quantityStockRepository.upsert(
          hw.catalogId,
          dto.locationId!,
          hw.companyId,
          1,
          priceToKeep,
          tx,
        );
      }

      return saved;
    });

    const resolvedAt = new Date();

    await this.auditLogPort.record({
      userId: user.id,
      action: 'WARRANTY_ITEM_RESOLVED',
      module: 'sales',
      payload: {
        source: 'DIRECT_INVENTORY',
        itemId: updatedHw.id,
        hardwareItemId: updatedHw.id,
        serialNumber: updatedHw.serialNumber,
        catalogId: updatedHw.catalogId,
        companyId: updatedHw.companyId,
        quantity: 1,
        resolution: dto.resolution,
        locationId: updatedHw.locationId,
        notes: dto.notes.trim(),
      },
      ipAddress,
    });

    return {
      source: 'DIRECT_INVENTORY',
      warrantyReturnItemId: null,
      hardwareItemId: updatedHw.id,
      serialNumber: updatedHw.serialNumber,
      catalogId: updatedHw.catalogId,
      companyId: updatedHw.companyId,
      locationId: updatedHw.locationId,
      quantity: 1,
      resolution: dto.resolution,
      resolutionStatus: dto.resolution,
      hardwareStatus: updatedHw.status as 'EN_STOCK' | 'DE_BAJA',
      resolvedAt,
      notes: dto.notes.trim(),
    };
  }
}
