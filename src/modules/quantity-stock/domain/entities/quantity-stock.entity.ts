export class QuantityStockEntity {
  constructor(
    public readonly id: string,
    public readonly catalogId: string,
    public readonly locationId: string,
    public readonly companyId: string,
    public readonly quantity: number,
    public readonly costPrice: number | null,
    public readonly salePrice: number | null,
    public readonly updatedAt: Date,
    public readonly createdAt: Date = updatedAt,
    public readonly lastInboundAt: Date = updatedAt,
  ) {
    if (this.quantity < 0) {
      throw new Error('Stock quantity cannot be negative');
    }
  }

  static create(props: {
    catalogId: string;
    locationId: string;
    companyId: string;
    quantity: number;
    costPrice?: number | null;
    salePrice?: number | null;
    createdAt?: Date;
    lastInboundAt?: Date;
  }): QuantityStockEntity {
    if (props.quantity < 0) {
      throw new Error('Initial stock quantity cannot be negative');
    }

    const now = new Date();
    return new QuantityStockEntity(
      '',
      props.catalogId,
      props.locationId,
      props.companyId,
      props.quantity,
      props.costPrice ?? null,
      props.salePrice ?? null,
      now,
      props.createdAt ?? now,
      props.lastInboundAt ?? now,
    );
  }

  increase(
    amount: number,
    newCostPrice?: number | null,
    newSalePrice?: number | null,
    markInbound = false,
  ): QuantityStockEntity {
    if (amount <= 0) {
      throw new Error('Amount to increase must be greater than zero');
    }

    const now = new Date();
    return new QuantityStockEntity(
      this.id,
      this.catalogId,
      this.locationId,
      this.companyId,
      this.quantity + amount,
      newCostPrice !== undefined ? newCostPrice : this.costPrice,
      newSalePrice !== undefined ? newSalePrice : this.salePrice,
      now,
      this.createdAt,
      markInbound ? now : this.lastInboundAt,
    );
  }

  decrease(amount: number): QuantityStockEntity {
    if (amount <= 0) {
      throw new Error('Amount to decrease must be greater than zero');
    }
    if (amount > this.quantity) {
      throw new Error(
        `Insufficient stock: current stock is ${this.quantity}, attempted to deduct ${amount}`,
      );
    }

    return new QuantityStockEntity(
      this.id,
      this.catalogId,
      this.locationId,
      this.companyId,
      this.quantity - amount,
      this.costPrice,
      this.salePrice,
      new Date(),
      this.createdAt,
      this.lastInboundAt,
    );
  }

  adjust(newQuantity: number, reason: string): QuantityStockEntity {
    if (newQuantity < 0) {
      throw new Error('Adjusted stock quantity cannot be negative');
    }
    if (!reason || !reason.trim()) {
      throw new Error('A reason is mandatory for inventory adjustment');
    }

    return new QuantityStockEntity(
      this.id,
      this.catalogId,
      this.locationId,
      this.companyId,
      newQuantity,
      this.costPrice,
      this.salePrice,
      new Date(),
      this.createdAt,
      this.lastInboundAt,
    );
  }

  updateDetails(props: {
    companyId?: string;
    costPrice?: number | null;
    salePrice?: number | null;
  }): QuantityStockEntity {
    return new QuantityStockEntity(
      this.id,
      this.catalogId,
      this.locationId,
      props.companyId ?? this.companyId,
      this.quantity,
      props.costPrice !== undefined ? props.costPrice : this.costPrice,
      props.salePrice !== undefined ? props.salePrice : this.salePrice,
      new Date(),
      this.createdAt,
      this.lastInboundAt,
    );
  }

  mergeFrom(
    source: QuantityStockEntity,
    props?: { costPrice?: number | null; salePrice?: number | null },
  ): QuantityStockEntity {
    const mostRecentInbound =
      this.lastInboundAt.getTime() >= source.lastInboundAt.getTime()
        ? this.lastInboundAt
        : source.lastInboundAt;

    return new QuantityStockEntity(
      this.id,
      this.catalogId,
      this.locationId,
      this.companyId,
      this.quantity + source.quantity,
      props?.costPrice !== undefined ? props.costPrice : (this.costPrice ?? source.costPrice),
      props?.salePrice !== undefined ? props.salePrice : (this.salePrice ?? source.salePrice),
      new Date(),
      this.createdAt,
      mostRecentInbound,
    );
  }
}
