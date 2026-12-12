import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
import type { HardwareItemResponseDto } from '../../../hardware-items/application/dto/hardware-item-response.dto';
import type { ResolveWarrantyItemCommandDto } from '../dto/resolve-warranty-item-command.dto';

@Injectable()
export class ResolveWarrantyItemUseCase {
  constructor(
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
  ): Promise<HardwareItemResponseDto> {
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
          'Debe especificar locationId activo para reingresar el equipo a stock',
        );
      }
      const location = await this.locationRepository.findById(dto.locationId);
      if (!location || !location.active) {
        throw new BadRequestException(
          'La ubicación destino indicada no existe o está inactiva',
        );
      }
    }

    const saved = await this.transactionManager.runInTransaction(async (tx) => {
      const hw = await this.hardwareItemRepository.findById(
        hardwareItemId,
        undefined,
        tx,
      );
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

      const resolvedHw = hw.resolveWarranty(dto.resolution, dto.locationId);
      const updated = await this.hardwareItemRepository.update(resolvedHw, tx);

      if (dto.resolution === 'REINGRESO_STOCK') {
        // Nunca alterar lastInboundAt ni sobrescribir purchasePrice existente con null
        await this.quantityStockRepository.upsert(
          hw.catalogId,
          dto.locationId!,
          hw.companyId,
          1,
          hw.purchasePrice ?? undefined,
          tx,
        );
      }

      return updated;
    });

    await this.auditLogPort.record({
      userId: user.id,
      action: 'WARRANTY_ITEM_RESOLVED',
      module: 'sales',
      payload: {
        itemId: saved.id,
        serialNumber: saved.serialNumber,
        resolution: dto.resolution,
        locationId: saved.locationId,
        notes: dto.notes.trim(),
      },
      ipAddress,
    });

    return {
      id: saved.id,
      serialNumber: saved.serialNumber,
      color: saved.color,
      companyId: saved.companyId,
      companyName: saved.companyName,
      companyRuc: saved.companyRuc,
      catalogId: saved.catalogId,
      locationId: saved.locationId,
      status: saved.status,
      parentChassisId: saved.parentChassisId,
      purchasePrice: saved.purchasePrice,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    };
  }
}
