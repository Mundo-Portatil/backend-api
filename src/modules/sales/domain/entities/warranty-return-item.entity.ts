export type WarrantyItemDispositionValue = 'EN_GARANTIA' | 'REINGRESO_STOCK';
export type WarrantyResolutionStatusValue =
  | 'NO_APLICA'
  | 'PENDIENTE'
  | 'REINGRESO_STOCK'
  | 'DE_BAJA';

export class WarrantyReturnItemEntity {
  constructor(
    public readonly id: string,
    public readonly warrantyReturnId: string,
    public readonly saleItemId: string,
    public readonly hardwareItemId: string | null,
    public readonly catalogId: string | null,
    public readonly companyId: string | null,
    public readonly descriptionSnapshot: string,
    public readonly serialNumberSnapshot: string | null,
    public readonly quantity: number,
    public readonly unitPriceSnapshot: number,
    public readonly isGift: boolean,
    public readonly isThirdPartyPass: boolean,
    public readonly disposition: WarrantyItemDispositionValue,
    public readonly resolutionStatus: WarrantyResolutionStatusValue,
    public readonly resolvedAt: Date | null = null,
    public readonly resolvedByUserId: string | null = null,
    public readonly resolvedLocationId: string | null = null,
    public readonly resolutionNotes: string | null = null,
    public readonly replacementHardwareItemId: string | null = null,
    public readonly replacementSerialSnapshot: string | null = null,
    public readonly replacementLocationId: string | null = null,
    public readonly replacementCompanyId: string | null = null,
    public readonly createdAt: Date = new Date(),
    public readonly catalogBrand?: string | null,
    public readonly catalogModel?: string | null,
    public readonly catalogSku?: string | null,
    public readonly companyName?: string | null,
    public readonly resolvedByName?: string | null,
    public readonly resolvedLocationName?: string | null,
    public readonly replacementLocationName?: string | null,
    public readonly replacementCompanyName?: string | null,
  ) {
    if (!Number.isInteger(this.quantity) || this.quantity <= 0) {
      throw new Error('La cantidad devuelta del ítem debe ser un entero positivo');
    }
    if (this.unitPriceSnapshot < 0) {
      throw new Error('El precio unitario snapshot no puede ser negativo');
    }
    if (!this.descriptionSnapshot || !this.descriptionSnapshot.trim()) {
      throw new Error('La descripción del producto devuelto es obligatoria');
    }
  }

  static create(props: {
    saleItemId: string;
    hardwareItemId?: string | null;
    catalogId?: string | null;
    companyId?: string | null;
    descriptionSnapshot: string;
    serialNumberSnapshot?: string | null;
    quantity: number;
    unitPriceSnapshot: number;
    isGift: boolean;
    isThirdPartyPass: boolean;
    disposition: WarrantyItemDispositionValue;
    replacementHardwareItemId?: string | null;
    replacementSerialSnapshot?: string | null;
    replacementLocationId?: string | null;
    replacementCompanyId?: string | null;
  }): WarrantyReturnItemEntity {
    if (props.isThirdPartyPass && props.disposition === 'REINGRESO_STOCK') {
      throw new Error(
        'Un pase de tercero no puede reingresar a inventario propio',
      );
    }

    const resolutionStatus: WarrantyResolutionStatusValue = props.isThirdPartyPass
      ? 'NO_APLICA'
      : props.disposition === 'EN_GARANTIA'
        ? 'PENDIENTE'
        : 'NO_APLICA';

    return new WarrantyReturnItemEntity(
      '',
      '',
      props.saleItemId,
      props.hardwareItemId ?? null,
      props.catalogId ?? null,
      props.companyId ?? null,
      props.descriptionSnapshot.trim(),
      props.serialNumberSnapshot?.trim().toUpperCase() || null,
      props.quantity,
      Number(props.unitPriceSnapshot.toFixed(2)),
      props.isGift,
      props.isThirdPartyPass,
      props.disposition,
      resolutionStatus,
      null,
      null,
      null,
      null,
      props.replacementHardwareItemId ?? null,
      props.replacementSerialSnapshot?.trim().toUpperCase() || null,
      props.replacementLocationId ?? null,
      props.replacementCompanyId ?? null,
      new Date(),
    );
  }

  resolve(
    resolution: 'REINGRESO_STOCK' | 'DE_BAJA',
    userId: string,
    locationId: string | null,
    notes: string,
  ): WarrantyReturnItemEntity {
    if (this.disposition !== 'EN_GARANTIA' || this.resolutionStatus !== 'PENDIENTE') {
      throw new Error(
        `El ítem de garantía no se encuentra pendiente de resolución (estado actual: ${this.resolutionStatus})`,
      );
    }
    if (!notes || !notes.trim()) {
      throw new Error('Las notas de resolución son obligatorias');
    }
    if (resolution === 'REINGRESO_STOCK' && !locationId) {
      throw new Error('Debe indicar la sede destino para reingresar a stock');
    }

    return new WarrantyReturnItemEntity(
      this.id,
      this.warrantyReturnId,
      this.saleItemId,
      this.hardwareItemId,
      this.catalogId,
      this.companyId,
      this.descriptionSnapshot,
      this.serialNumberSnapshot,
      this.quantity,
      this.unitPriceSnapshot,
      this.isGift,
      this.isThirdPartyPass,
      this.disposition,
      resolution,
      new Date(),
      userId,
      resolution === 'REINGRESO_STOCK' ? locationId : null,
      notes.trim(),
      this.replacementHardwareItemId,
      this.replacementSerialSnapshot,
      this.replacementLocationId,
      this.replacementCompanyId,
      this.createdAt,
      this.catalogBrand,
      this.catalogModel,
      this.catalogSku,
      this.companyName,
      this.resolvedByName,
      this.resolvedLocationName,
      this.replacementLocationName,
      this.replacementCompanyName,
    );
  }
}
