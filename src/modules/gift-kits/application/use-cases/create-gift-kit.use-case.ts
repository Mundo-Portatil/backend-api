import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import { CATALOG_REPOSITORY } from '../../../catalog/domain/ports/out/catalog-repository.port';
import type { CatalogRepositoryPort } from '../../../catalog/domain/ports/out/catalog-repository.port';
import { GiftKitEntity } from '../../domain/entities/gift-kit.entity';
import { GiftKitItemEntity } from '../../domain/entities/gift-kit-item.entity';
import { GIFT_KIT_REPOSITORY } from '../../domain/ports/out/gift-kit-repository.port';
import type { GiftKitRepositoryPort } from '../../domain/ports/out/gift-kit-repository.port';
import type { CreateGiftKitCommandDto } from '../dto/create-gift-kit-command.dto';
import { mapGiftKitToResponse, type GiftKitResponseDto } from '../dto/gift-kit-response.dto';

@Injectable()
export class CreateGiftKitUseCase {
  constructor(
    @Inject(GIFT_KIT_REPOSITORY)
    private readonly giftKitRepository: GiftKitRepositoryPort,
    @Inject(CATALOG_REPOSITORY)
    private readonly catalogRepository: CatalogRepositoryPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
  ) {}

  async execute(
    dto: CreateGiftKitCommandDto,
    authorUserId?: string,
    ipAddress?: string,
  ): Promise<GiftKitResponseDto> {
    const trimmedName = dto.name?.trim() ?? '';
    if (!trimmedName) {
      throw new BadRequestException('El nombre del kit de regalo es obligatorio');
    }
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('El kit debe incluir al menos un producto del catálogo');
    }

    const existing = await this.giftKitRepository.findByNameCaseInsensitive(trimmedName);
    if (existing) {
      throw new ConflictException(`Ya existe un kit de regalo con el nombre "${trimmedName}"`);
    }

    const seenCatalogIds = new Set<string>();
    const itemEntities: GiftKitItemEntity[] = [];

    for (const item of dto.items) {
      if (!item.catalogId || seenCatalogIds.has(item.catalogId)) {
        throw new BadRequestException(
          item.catalogId
            ? `El producto "${item.catalogId}" está duplicado dentro del kit`
            : 'Cada ítem del kit debe indicar un catalogId válido',
        );
      }
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new BadRequestException('La cantidad de cada ítem debe ser un entero mayor o igual a 1');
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

      itemEntities.push(
        GiftKitItemEntity.create({
          catalogId: item.catalogId,
          quantity: item.quantity,
        }),
      );
    }

    const entity = GiftKitEntity.create({
      name: trimmedName,
      description: dto.description,
      active: dto.active,
      items: itemEntities,
    });

    const created = await this.giftKitRepository.create(entity);

    await this.auditLogPort.record({
      userId: authorUserId,
      action: 'CREATE_GIFT_KIT',
      module: 'gift-kits',
      payload: {
        id: created.id,
        name: created.name,
        active: created.active,
        itemsCount: created.items.length,
        catalogIds: created.items.map((item) => item.catalogId),
      },
      ipAddress,
    });

    return mapGiftKitToResponse(created);
  }
}
