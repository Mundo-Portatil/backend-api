export class SaleItemEntity {
  constructor(
    public readonly id: string,
    public readonly saleId: string,
    public readonly sourceLocationId: string | null,
    public readonly itemId: string | null,
    public readonly quantityStockId: string | null,
    public readonly catalogId: string | null,
    public readonly descriptionSnapshot: string,
    public readonly serialNumberSnapshot: string | null,
    public readonly unitMeasure: string,
    public readonly quantity: number,
    public readonly unitPrice: number,
    public readonly subtotal: number,
    public readonly isGift: boolean,
    public readonly isThirdPartyPass: boolean,
    public readonly passOriginStore: string | null = null,
    public readonly passBrand: string | null = null,
    public readonly passModel: string | null = null,
    public readonly passAgreedCost: number | null = null,
    public readonly passPaid: boolean = false,
    public readonly passPaidAt: Date | null = null,
    public readonly passPaidNotes: string | null = null,
    public readonly sourceLocationName: string | null = null,
    public readonly referenceUnitValue: number | null = null,
  ) {
    if (this.quantity <= 0 || !Number.isInteger(this.quantity)) {
      throw new Error('La cantidad de cada línea de venta debe ser un entero positivo');
    }
    if (this.unitPrice < 0) {
      throw new Error('El precio unitario no puede ser negativo');
    }
    if (this.isGift && this.unitPrice !== 0) {
      throw new Error('Un producto de regalo (isGift: true) debe tener precio unitario igual a 0');
    }
    if (this.referenceUnitValue !== null && this.referenceUnitValue < 0) {
      throw new Error('El valor referencial unitario no puede ser negativo');
    }
    if (!this.descriptionSnapshot || !this.descriptionSnapshot.trim()) {
      throw new Error('La descripción de la línea de venta no puede estar vacía');
    }
    if (this.isThirdPartyPass) {
      if (!this.passOriginStore?.trim() || !this.passBrand?.trim() || !this.passModel?.trim()) {
        throw new Error(
          'Los productos por pase requieren tienda de origen, marca y modelo',
        );
      }
      if (this.passAgreedCost !== null && this.passAgreedCost < 0) {
        throw new Error('El costo acordado del pase no puede ser negativo');
      }
    } else if (!this.sourceLocationId) {
      throw new Error('Los productos propios requieren ubicación de origen (sourceLocationId)');
    }
  }

  static createOwn(props: {
    sourceLocationId: string;
    itemId?: string | null;
    quantityStockId?: string | null;
    catalogId: string;
    descriptionSnapshot: string;
    serialNumberSnapshot?: string | null;
    quantity?: number;
    unitPrice: number;
    isGift?: boolean;
    unitMeasure?: string;
    sourceLocationName?: string | null;
    referenceUnitValue?: number | null;
  }): SaleItemEntity {
    const qty = props.quantity ?? 1;
    const isGift = props.isGift ?? false;
    const unitPrice = isGift ? 0 : Number(props.unitPrice.toFixed(2));
    const subtotal = isGift ? 0 : Number((qty * unitPrice).toFixed(2));
    const refVal =
      props.referenceUnitValue !== undefined && props.referenceUnitValue !== null
        ? Number(props.referenceUnitValue.toFixed(2))
        : null;

    return new SaleItemEntity(
      '',
      '',
      props.sourceLocationId,
      props.itemId ?? null,
      props.quantityStockId ?? null,
      props.catalogId,
      props.descriptionSnapshot.trim(),
      props.serialNumberSnapshot?.trim().toUpperCase() || null,
      props.unitMeasure ?? 'UND',
      qty,
      unitPrice,
      subtotal,
      isGift,
      false,
      null,
      null,
      null,
      null,
      false,
      null,
      null,
      props.sourceLocationName ?? null,
      refVal,
    );
  }

  static createThirdPartyPass(props: {
    passOriginStore: string;
    passBrand: string;
    passModel: string;
    serialNumber?: string | null;
    quantity?: number;
    unitPrice: number;
    isGift?: boolean;
    passAgreedCost?: number | null;
  }): SaleItemEntity {
    const qty = props.quantity ?? 1;
    const isGift = props.isGift ?? false;
    const unitPrice = isGift ? 0 : Number(props.unitPrice.toFixed(2));
    const subtotal = isGift ? 0 : Number((qty * unitPrice).toFixed(2));
    const cleanBrand = props.passBrand.trim();
    const cleanModel = props.passModel.trim();

    return new SaleItemEntity(
      '',
      '',
      null,
      null,
      null,
      null,
      `${cleanBrand} ${cleanModel}`,
      props.serialNumber?.trim().toUpperCase() || null,
      'UND',
      qty,
      unitPrice,
      subtotal,
      isGift,
      true,
      props.passOriginStore.trim(),
      cleanBrand,
      cleanModel,
      props.passAgreedCost !== undefined && props.passAgreedCost !== null
        ? Number(props.passAgreedCost.toFixed(2))
        : null,
      false,
      null,
      null,
      null,
      null,
    );
  }

  markPassPaid(notes?: string | null, agreedCost?: number): SaleItemEntity {
    if (!this.isThirdPartyPass) {
      throw new Error('Solo se pueden liquidar líneas correspondientes a pases de terceros');
    }
    if (this.passPaid) {
      throw new Error('Este pase de tercero ya fue marcado como pagado');
    }
    if (agreedCost !== undefined && agreedCost < 0) {
      throw new Error('El costo acordado no puede ser negativo');
    }

    return new SaleItemEntity(
      this.id,
      this.saleId,
      this.sourceLocationId,
      this.itemId,
      this.quantityStockId,
      this.catalogId,
      this.descriptionSnapshot,
      this.serialNumberSnapshot,
      this.unitMeasure,
      this.quantity,
      this.unitPrice,
      this.subtotal,
      this.isGift,
      this.isThirdPartyPass,
      this.passOriginStore,
      this.passBrand,
      this.passModel,
      agreedCost !== undefined ? Number(agreedCost.toFixed(2)) : this.passAgreedCost,
      true,
      new Date(),
      notes !== undefined ? (notes?.trim() || null) : this.passPaidNotes,
      this.sourceLocationName,
      this.referenceUnitValue,
    );
  }
}
