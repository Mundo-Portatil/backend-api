import { GiftKitItemEntity } from './gift-kit-item.entity';

export class GiftKitEntity {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly description: string | null,
    public readonly active: boolean,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly items: GiftKitItemEntity[],
  ) {}

  private static validateItems(items: GiftKitItemEntity[]): void {
    if (!items.length) {
      throw new Error('Gift kit must contain at least one item');
    }
    const seenCatalogIds = new Set<string>();
    for (const item of items) {
      if (seenCatalogIds.has(item.catalogId)) {
        throw new Error(`Duplicate catalogId "${item.catalogId}" in gift kit items`);
      }
      seenCatalogIds.add(item.catalogId);
    }
  }

  static create(props: {
    name: string;
    description?: string | null;
    active?: boolean;
    items: GiftKitItemEntity[];
  }): GiftKitEntity {
    const name = props.name.trim();
    if (!name) {
      throw new Error('Gift kit name cannot be empty');
    }

    GiftKitEntity.validateItems(props.items);
    const now = new Date();

    return new GiftKitEntity(
      '',
      name,
      props.description?.trim() || null,
      props.active ?? true,
      now,
      now,
      props.items,
    );
  }

  updateDetails(props: {
    name?: string;
    description?: string | null;
    active?: boolean;
    items?: GiftKitItemEntity[];
  }): GiftKitEntity {
    const name = props.name !== undefined ? props.name.trim() : this.name;
    if (!name) {
      throw new Error('Gift kit name cannot be empty');
    }

    const description =
      props.description !== undefined
        ? props.description?.trim() || null
        : this.description;

    const active = props.active !== undefined ? props.active : this.active;
    const items = props.items !== undefined ? props.items : this.items;

    GiftKitEntity.validateItems(items);

    return new GiftKitEntity(
      this.id,
      name,
      description,
      active,
      this.createdAt,
      new Date(),
      items,
    );
  }
}
