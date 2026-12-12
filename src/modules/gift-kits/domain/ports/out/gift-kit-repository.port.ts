import { GiftKitEntity } from '../../entities/gift-kit.entity';

export const GIFT_KIT_REPOSITORY = Symbol('GIFT_KIT_REPOSITORY');

export interface GiftKitFilterOptions {
  active?: boolean;
  search?: string;
}

export interface GiftKitRepositoryPort {
  create(kit: GiftKitEntity, tx?: unknown): Promise<GiftKitEntity>;
  findById(id: string, tx?: unknown): Promise<GiftKitEntity | null>;
  findByNameCaseInsensitive(
    name: string,
    excludeId?: string,
    tx?: unknown,
  ): Promise<GiftKitEntity | null>;
  findAll(options?: GiftKitFilterOptions): Promise<GiftKitEntity[]>;
  update(kit: GiftKitEntity, replaceItems: boolean, tx?: unknown): Promise<GiftKitEntity>;
}
