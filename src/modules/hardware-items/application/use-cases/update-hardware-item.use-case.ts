import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { HARDWARE_ITEM_REPOSITORY } from '../../domain/ports/out/hardware-item-repository.port';
import type { HardwareItemRepositoryPort } from '../../domain/ports/out/hardware-item-repository.port';
import { LOCATION_REPOSITORY } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationRepositoryPort } from '../../../locations/domain/ports/out/location-repository.port';
import { COMPANY_REPOSITORY } from '../../../companies/domain/ports/out/company-repository.port';
import type { CompanyRepositoryPort } from '../../../companies/domain/ports/out/company-repository.port';
import { QUANTITY_STOCK_REPOSITORY } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import type { QuantityStockRepositoryPort } from '../../../quantity-stock/domain/ports/out/quantity-stock-repository.port';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import type { ItemStatusType } from '../../domain/entities/hardware-item.entity';
import type { HardwareItemResponseDto } from '../dto/hardware-item-response.dto';

export interface UpdateHardwareItemCommandDto {
  serialNumber?: string;
  companyId?: string;
  locationId?: string;
  costPrice?: number | null;
  salePrice?: number | null;
  status?: ItemStatusType;
  color?: string | null;
}

@Injectable()
export class UpdateHardwareItemUseCase {
  constructor(
    @Inject(HARDWARE_ITEM_REPOSITORY)
    private readonly hardwareItemRepository: HardwareItemRepositoryPort,
    @Inject(LOCATION_REPOSITORY)
    private readonly locationRepository: LocationRepositoryPort,
    @Inject(COMPANY_REPOSITORY)
    private readonly companyRepository: CompanyRepositoryPort,
    @Inject(QUANTITY_STOCK_REPOSITORY)
    private readonly quantityStockRepository: QuantityStockRepositoryPort,
    @Inject(TRANSACTION_MANAGER_PORT)
    private readonly transactionManager: TransactionManagerPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
  ) {}

  async execute(
    id: string,
    dto: UpdateHardwareItemCommandDto,
    authorUserId?: string,
    ipAddress?: string,
  ): Promise<HardwareItemResponseDto> {
    const existing = await this.hardwareItemRepository.findById(id);
    if (!existing) {
      throw new NotFoundException(`Hardware item with ID "${id}" not found`);
    }

    if (dto.serialNumber !== undefined) {
      const normalizedSerial = dto.serialNumber.trim().toUpperCase();
      if (!normalizedSerial) {
        throw new BadRequestException('Serial number cannot be empty');
      }
      if (normalizedSerial !== existing.serialNumber) {
        const collision = await this.hardwareItemRepository.findBySerialNumber(normalizedSerial);
        if (collision && collision.id !== existing.id) {
          throw new ConflictException(
            `Hardware item with serial number "${normalizedSerial}" already exists`,
          );
        }
      }
    }

    if (dto.companyId && dto.companyId !== existing.companyId) {
      const company = await this.companyRepository.findById(dto.companyId);
      if (!company) {
        throw new NotFoundException(`Empresa con ID "${dto.companyId}" no encontrada`);
      }
      if (!company.active) {
        throw new BadRequestException(`La empresa "${company.name}" se encuentra inactiva`);
      }
    }

    if (dto.locationId && dto.locationId !== existing.locationId) {
      const location = await this.locationRepository.findById(dto.locationId);
      if (!location || !location.active) {
        throw new BadRequestException('A valid active location is required');
      }
    }

    const oldLocationId = existing.locationId;
    const oldCompanyId = existing.companyId;
    const oldStatus = existing.status;

    const newLocationId = dto.locationId ?? existing.locationId;
    const newCompanyId = dto.companyId ?? existing.companyId;
    const newStatus = dto.status ?? existing.status;

    const wasInStock = oldStatus === 'EN_STOCK';
    const willBeInStock = newStatus === 'EN_STOCK';

    const updatedEntity = existing.updateDetails(dto);

    let stockResynced = false;

    const saved = await this.transactionManager.runInTransaction(async (tx) => {
      const decrementOldStock = async () => {
        const oldStock = await this.quantityStockRepository.findByCatalogLocationAndCompany(
          existing.catalogId,
          oldLocationId,
          oldCompanyId,
          tx,
        );
        if (oldStock && oldStock.quantity > 0) {
          await this.quantityStockRepository.upsert(
            existing.catalogId,
            oldLocationId,
            oldCompanyId,
            -1,
            undefined,
            undefined,
            tx,
          );
        }
      };

      const incrementNewStock = async () => {
        await this.quantityStockRepository.upsert(
          existing.catalogId,
          newLocationId,
          newCompanyId,
          1,
          updatedEntity.costPrice ?? undefined,
          updatedEntity.salePrice ?? undefined,
          tx,
        );
      };

      if (wasInStock && !willBeInStock) {
        await decrementOldStock();
        stockResynced = true;
      } else if (!wasInStock && willBeInStock) {
        await incrementNewStock();
        stockResynced = true;
      } else if (
        wasInStock &&
        willBeInStock &&
        (oldLocationId !== newLocationId || oldCompanyId !== newCompanyId)
      ) {
        await decrementOldStock();
        await incrementNewStock();
        stockResynced = true;
      }

      return this.hardwareItemRepository.update(updatedEntity, tx);
    });

    await this.auditLogPort.record({
      userId: authorUserId,
      action: 'UPDATE_HARDWARE_ITEM',
      module: 'hardware-items',
      payload: {
        id: saved.id,
        serialNumber: saved.serialNumber,
        previous: {
          serialNumber: existing.serialNumber,
          color: existing.color,
          companyId: existing.companyId,
          locationId: existing.locationId,
          status: existing.status,
        },
        changes: dto,
        stockResynced,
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
      costPrice: saved.costPrice,
      salePrice: saved.salePrice,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    };
  }
}
