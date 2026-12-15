export interface GiftKitItemCatalogInfo {
  sku: string;
  brand: string;
  model: string;
  categoryName: string;
  processor?: string | null;
  ramCapacity?: string | null;
  storageCapacity?: string | null;
  gpu?: string | null;
  screenSize?: string | null;
  isSerialized: boolean;
  catalogActive: boolean;
}

export class GiftKitItemEntity {
  constructor(
    public readonly id: string,
    public readonly giftKitId: string,
    public readonly catalogId: string,
    public readonly quantity: number,
    public readonly catalogInfo?: GiftKitItemCatalogInfo,
  ) {}

  static create(props: { catalogId: string; quantity: number }): GiftKitItemEntity {
    const catalogId = props.catalogId.trim();
    if (!catalogId) {
      throw new Error('Gift kit item catalogId cannot be empty');
    }
    if (!Number.isInteger(props.quantity) || props.quantity < 1) {
      throw new Error('Gift kit item quantity must be an integer greater than or equal to 1');
    }

    return new GiftKitItemEntity('', '', catalogId, props.quantity);
  }
}
