export type WarrantyTypeValue = 'DEVOLUCION_DINERO' | 'CAMBIO_EQUIPO';

export class WarrantyReturnEntity {
  constructor(
    public readonly id: string,
    public readonly code: string,
    public readonly type: WarrantyTypeValue,
    public readonly originalSaleId: string,
    public readonly replacementSaleId: string | null,
    public readonly returnedHardwareItemId: string,
    public readonly reason: string,
    public readonly refundAmount: number,
    public readonly extraChargedAmount: number,
    public readonly processedByUserId: string,
    public readonly locationId: string,
    public readonly createdAt: Date,
    public readonly originalReceiptNumber?: string,
    public readonly replacementReceiptNumber?: string | null,
    public readonly returnedSerialNumber?: string,
    public readonly processedByName?: string,
    public readonly locationName?: string,
  ) {}

  static create(props: {
    code: string;
    type: WarrantyTypeValue;
    originalSaleId: string;
    originalTotalAmount: number;
    replacementSaleId?: string | null;
    replacementTotalAmount?: number | null;
    returnedHardwareItemId: string;
    reason: string;
    processedByUserId: string;
    locationId: string;
  }): WarrantyReturnEntity {
    if (!props.reason || !props.reason.trim()) {
      throw new Error('El motivo de la garantía es obligatorio');
    }
    if (props.type === 'CAMBIO_EQUIPO' && !props.replacementSaleId) {
      throw new Error('La modalidad CAMBIO_EQUIPO requiere una venta de reemplazo');
    }

    let refundAmount = 0;
    let extraChargedAmount = 0;

    if (props.type === 'DEVOLUCION_DINERO') {
      refundAmount = Number(props.originalTotalAmount.toFixed(2));
    } else {
      const replacementTotal = props.replacementTotalAmount ?? 0;
      extraChargedAmount = Number(
        Math.max(0, replacementTotal - props.originalTotalAmount).toFixed(2),
      );
      refundAmount = Number(
        Math.max(0, props.originalTotalAmount - replacementTotal).toFixed(2),
      );
    }

    return new WarrantyReturnEntity(
      '',
      props.code,
      props.type,
      props.originalSaleId,
      props.replacementSaleId ?? null,
      props.returnedHardwareItemId,
      props.reason.trim(),
      refundAmount,
      extraChargedAmount,
      props.processedByUserId,
      props.locationId,
      new Date(),
    );
  }
}
