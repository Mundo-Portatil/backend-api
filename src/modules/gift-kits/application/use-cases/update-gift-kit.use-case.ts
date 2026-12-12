import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import { TRANSACTION_MANAGER_PORT } from '../../../../shared/domain/ports/transaction-manager.port';
import type { TransactionManagerPort } from '../../../../shared/domain/ports/transaction-manager.port';
import { CATALOG_REPOSITORY } from '../../../catalog/domain/ports/out/catalog-repository.port';
import type { CatalogRepositoryPort } from '../../../catalog/domain/ports/out/catalog-repository.port';
import { GiftKitItemEntity } from '../../domain/entities/gift-kit-item.entity';
import { GIFT_KIT_REPOSITORY } from '../../domain/ports/out/gift-kit-repository.port';
import type { GiftKitRepositoryPort } from '../../domain/ports/out/gift-kit-repository.port';
import { mapGiftKitToResponse, type GiftKitResponseDto } from '../dto/gift-kit-response.dto';
import type { UpdateGiftKitCommandDto } from '../dto/update-gift-kit-command.dto';

@Injectable()
export class UpdateGiftKitUseCase {
  constructor(
    @Inject(GIFT_KIT_REPOSITORY)
    private readonly giftKitRepository: GiftKitRepositoryPort,
    @Inject(CATALOG_REPOSITORY)
    private readonly catalogRepository: CatalogRepositoryPort,
    @Inject(TRANSACTION_MANAGER_PORT)
    private readonly transactionManager: TransactionManagerPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
  ) {}

  async execute(
    id: string,
    dto: UpdateGiftKitCommandDto,
    authorUserId?: string,
    ipAddress?: string,
  ): Promise<GiftKitResponseDto> {
    const existing = await this.giftKitRepository.findById(id);
    if (!existing) {
      throw new NotFoundException(`Kit de regalo con ID "${id}" no encontrado`);
    }

    if (dto.name !== undefined) {
      const trimmedName = dto.name.trim();
      if (!trimmedName) {
        throw new BadRequestException('El nombre del kit de regalo no puede estar vacío');
      }
      if (trimmedName.toLowerCase() !== existing.name.toLowerCase()) {
        const duplicate = await this.giftKitRepository.findByNameCaseInsensitive(trimmedName, id);
        if (duplicate) {
          throw new ConflictException(`Ya existe un kit de regalo con el nombre "${trimmedName}"`);
        }
      }
    }

    let nextItems: GiftKitItemEntity[] | undefined;
    const replaceItems = dto.items !== undefined;

    if (dto.items !== undefined) {
      if (dto.items.length === 0) {
        throw new BadRequestException('El kit debe incluir al menos un producto del catálogo');
      }

      const seenCatalogIds = new Set<string>();
      nextItems = [];

      for (const item of dto.items) {
        if (!item.catalogId || seenCatalogIds.has(item.catalogId)) {
          throw new BadRequestException(
            item.catalogId
              ? `El producto "${item.catalogId}" está duplicado dentro del kit`
              : 'Cada ítem del kit debe indicar un catalogId válido',
          );
        }
        if (!Number.isInteger(item.quantity) || item.quantity < 1) {
          throw new BadRequestException(
            'La cantidad de cada ítem debe ser un entero mayor o igual a 1',
          );
        }
        seenCatalogIds.add(item.catalogId);

        const catalog = await this.catalogRepository.findById(item.catalogId);
        if (!catalog) {
          throw new NotFoundException(`Producto del catálogo "${item.catalogId}" no encontrado`);
        }
        if (!catalog.active) {
          throw new BadRequestException(
            `El producto "${catalog.brand} ${catalog.model}" (${catalog.sku}) está inactivo y no puede agregarse al kit`,
          );
        }

        nextItems.push(
          GiftKitItemEntity.create({
            catalogId: item.catalogId,
            quantity: item.quantity,
          }),
        );
      }
    }

    const updatedEntity = existing.updateDetails({
      name: dto.name,
      description: dto.description,
      active: dto.active,
      items: nextItems,
    });

    const saved = await this.transactionManager.runInTransaction((tx) =>
      this.giftKitRepository.update(updatedEntity, replaceItems, tx),
    );

    await this.auditLogPort.record({
      userId: authorUserId,
      action: 'UPDATE_GIFT_KIT',
      module: 'gift-kits',
      payload: {
        id: saved.id,
        changes: {
          ...(dto.name !== undefined ? { name: saved.name } : {}),
          ...(dto.description !== undefined ? { description: saved.description } : {}),
          ...(dto.active !== undefined ? { active: saved.active } : {}),
          ...(replaceItems ? { itemsUpdated: true, itemsCount: saved.items.length } : {}),
        },
      },
      ipAddress,
    });

    return mapGiftKitToResponse(saved);
  }
}
