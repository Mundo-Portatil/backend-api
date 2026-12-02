import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QUANTITY_STOCK_REPOSITORY } from '../../domain/ports/out/quantity-stock-repository.port';
import type { QuantityStockRepositoryPort } from '../../domain/ports/out/quantity-stock-repository.port';
import { CATALOG_REPOSITORY } from '../../../catalog/domain/ports/out/catalog-repository.port';
import type { CatalogRepositoryPort } from '../../../catalog/domain/ports/out/catalog-repository.port';
import { COMPANY_REPOSITORY } from '../../../companies/domain/ports/out/company-repository.port';
import type { CompanyRepositoryPort } from '../../../companies/domain/ports/out/company-repository.port';
import { LOCATION_REPOSITORY } from '../../../locations/domain/ports/out/location-repository.port';
import type { LocationRepositoryPort } from '../../../locations/domain/ports/out/location-repository.port';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import type { UpdateQuantityStockCommandDto } from '../dto/update-quantity-stock-command.dto';
import type { QuantityStockResponseDto } from '../dto/quantity-stock-response.dto';

@Injectable()
export class UpdateQuantityStockUseCase {
  constructor(
    @Inject(QUANTITY_STOCK_REPOSITORY)
    private readonly quantityStockRepository: QuantityStockRepositoryPort,
    @Inject(CATALOG_REPOSITORY)
    private readonly catalogRepository: CatalogRepositoryPort,
    @Inject(COMPANY_REPOSITORY)
    private readonly companyRepository: CompanyRepositoryPort,
    @Inject(LOCATION_REPOSITORY)
    private readonly locationRepository: LocationRepositoryPort,
    @Inject(TRANSACTION_MANAGER_PORT)
    private readonly transactionManager: TransactionManagerPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
  ) {}

  async execute(
    id: string,
    dto: UpdateQuantityStockCommandDto,
    authorUserId?: string,
    ipAddress?: string,
  ): Promise<QuantityStockResponseDto> {
    if (
      dto.companyId === undefined &&
      dto.costPrice === undefined &&
      dto.salePrice === undefined
    ) {
      throw new BadRequestException(
        'At least one field (companyId, costPrice, salePrice) must be provided',
      );
    }

    const existing = await this.quantityStockRepository.findById(id);
    if (!existing) {
      throw new NotFoundException(`Quantity stock record with ID "${id}" not found`);
    }

    const catalogItem = await this.catalogRepository.findById(existing.catalogId);
    if (!catalogItem) {
      throw new NotFoundException(`Catalog item with ID "${existing.catalogId}" not found`);
    }
    if (catalogItem.isSerialized) {
      throw new BadRequestException(
        'No se puede editar por cantidad un producto serializado; edite sus unidades individuales en /hardware-items/:id',
      );
    }

    const targetCompanyId = dto.companyId ?? existing.companyId;
    const company = await this.companyRepository.findById(targetCompanyId);
    if (!company) {
      throw new NotFoundException(`Empresa con ID "${targetCompanyId}" no encontrada`);
    }
    if (dto.companyId && dto.companyId !== existing.companyId && !company.active) {
      throw new BadRequestException(`La empresa "${company.name}" se encuentra inactiva`);
    }

    const location = await this.locationRepository.findById(existing.locationId);

    const { saved, merged } = await this.transactionManager.runInTransaction(async (tx) => {
      if (targetCompanyId !== existing.companyId) {
        const targetRecord = await this.quantityStockRepository.findByCatalogLocationAndCompany(
          existing.catalogId,
          existing.locationId,
          targetCompanyId,
          tx,
        );

        if (targetRecord) {
          const mergedEntity = targetRecord.mergeFrom(existing, {
            costPrice: dto.costPrice,
            salePrice: dto.salePrice,
          });
          const updatedTarget = await this.quantityStockRepository.update(mergedEntity, tx);
          await this.quantityStockRepository.delete(existing.id, tx);
          return { saved: updatedTarget, merged: true };
        }
      }

      const updatedEntity = existing.updateDetails({
        companyId: targetCompanyId,
        costPrice: dto.costPrice,
        salePrice: dto.salePrice,
      });
      const updated = await this.quantityStockRepository.update(updatedEntity, tx);
      return { saved: updated, merged: false };
    });

    await this.auditLogPort.record({
      userId: authorUserId,
      action: 'UPDATE_QUANTITY_STOCK',
      module: 'quantity-stock',
      payload: {
        id: saved.id,
        sourceId: existing.id,
        merged,
        catalogId: saved.catalogId,
        catalogSku: catalogItem.sku,
        locationId: saved.locationId,
        previousCompanyId: existing.companyId,
        newCompanyId: saved.companyId,
        companyName: company.name,
        companyRuc: company.ruc,
        previousCostPrice: existing.costPrice,
        newCostPrice: saved.costPrice,
        previousSalePrice: existing.salePrice,
        newSalePrice: saved.salePrice,
      },
      ipAddress,
    });

    return {
      id: saved.id,
      catalogId: saved.catalogId,
      catalogBrand: catalogItem.brand,
      catalogModel: catalogItem.model,
      catalogSku: catalogItem.sku,
      isSerialized: catalogItem.isSerialized,
      locationId: saved.locationId,
      locationName: location?.name,
      companyId: saved.companyId,
      companyName: company.name,
      companyRuc: company.ruc,
      quantity: saved.quantity,
      costPrice: saved.costPrice,
      salePrice: saved.salePrice,
      minStockThreshold: catalogItem.minStockThreshold,
      isLowStock: saved.quantity <= catalogItem.minStockThreshold,
      createdAt: saved.createdAt,
      lastInboundAt: saved.lastInboundAt,
      updatedAt: saved.updatedAt,
    };
  }
}
