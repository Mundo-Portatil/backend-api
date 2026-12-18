import type { CreditNoteReasonCodeValue } from './credit-note.entity';
import type { ReceiptTypeValue } from './sale.entity';
import { WarrantyReturnItemEntity } from './warranty-return-item.entity';

export const ACTIVE_WARRANTY_TYPES = [
  'DEVOLUCION_DINERO',
  'CAMBIO_MISMO_MODELO',
  'CAMBIO_OTRO_MODELO',
] as const;

export type WarrantyTypeValue = (typeof ACTIVE_WARRANTY_TYPES)[number];

export class WarrantyReturnEntity {
  constructor(
    public readonly id: string,
    public readonly code: string,
    public readonly type: WarrantyTypeValue,
    public readonly originalSaleId: string,
    public readonly replacementSaleId: string | null,
    public readonly returnedHardwareItemId: string | null,
    public readonly creditNoteId: string | null,
    public readonly freeTransferSaleId: string | null,
    public readonly reason: string,
    public readonly refundAmount: number,
    public readonly extraChargedAmount: number,
    public readonly processedByUserId: string,
    public readonly locationId: string,
    public readonly createdAt: Date,
    public readonly items: WarrantyReturnItemEntity[] = [],
    public readonly originalReceiptNumber?: string,
    public readonly originalReceiptType?: ReceiptTypeValue,
    public readonly replacementReceiptNumber?: string | null,
    public readonly returnedSerialNumber?: string | null,
    public readonly creditNoteNumber?: string | null,
    public readonly creditNoteReasonCode?: CreditNoteReasonCodeValue | null,
    public readonly freeTransferReceiptNumber?: string | null,
    public readonly processedByName?: string,
    public readonly locationName?: string,
  ) {}

  static create(props: {
    code: string;
    type: WarrantyTypeValue;
    originalSaleId: string;
    replacementSaleId?: string | null;
    replacementTotalAmount?: number | null;
    creditNoteId?: string | null;
    freeTransferSaleId?: string | null;
    returnedHardwareItemId?: string | null;
    reason: string;
    processedByUserId: string;
    locationId: string;
    items: WarrantyReturnItemEntity[];
  }): WarrantyReturnEntity {
    if (!props.reason || !props.reason.trim()) {
      throw new Error('El motivo de la garantía es obligatorio');
    }
    if (!props.items || props.items.length === 0) {
      throw new Error('Debe seleccionar al menos un producto para procesar la garantía');
    }

    const returnedPaidAmount = Number(
      props.items
        .reduce(
          (sum, item) =>
            item.isGift ? sum : sum + item.quantity * item.unitPriceSnapshot,
          0,
        )
        .toFixed(2),
    );

    let refundAmount = 0;
    let extraChargedAmount = 0;

    switch (props.type) {
      case 'DEVOLUCION_DINERO': {
        const hasPaidItem = props.items.some((item) => !item.isGift);
        if (!hasPaidItem || returnedPaidAmount <= 0) {
          throw new Error(
            'La devolución de dinero requiere al menos un producto pagado',
          );
        }
        if (props.replacementSaleId || props.freeTransferSaleId) {
          throw new Error(
            'La devolución de dinero no permite venta de reemplazo ni transferencia gratuita',
          );
        }
        refundAmount = returnedPaidAmount;
        extraChargedAmount = 0;
        break;
      }
      case 'CAMBIO_MISMO_MODELO': {
        if (
          props.items.some(
            (item) => item.disposition !== 'EN_GARANTIA' || item.isThirdPartyPass,
          )
        ) {
          throw new Error(
            'El cambio por el mismo modelo exige que todos los productos seleccionados ingresen en garantía y pertenezcan al inventario propio',
          );
        }
        if (props.creditNoteId || props.replacementSaleId || props.freeTransferSaleId) {
          throw new Error(
            'El cambio por el mismo modelo no emite Nota de Crédito ni nuevo comprobante de venta',
          );
        }
        refundAmount = 0;
        extraChargedAmount = 0;
        break;
      }
      case 'CAMBIO_OTRO_MODELO': {
        const hasPaidItem = props.items.some((item) => !item.isGift);
        if (!hasPaidItem || returnedPaidAmount <= 0) {
          throw new Error(
            'El cambio por otro modelo requiere devolver al menos un producto pagado',
          );
        }
        if (!props.replacementSaleId) {
          throw new Error(
            'El cambio por otro modelo requiere la emisión de la nueva venta de reemplazo',
          );
        }
        const replacementTotal = Number((props.replacementTotalAmount ?? 0).toFixed(2));
        extraChargedAmount = Number(
          Math.max(0, replacementTotal - returnedPaidAmount).toFixed(2),
        );
        refundAmount = Number(
          Math.max(0, returnedPaidAmount - replacementTotal).toFixed(2),
        );
        break;
      }
      default: {
        throw new Error('Modalidad de garantía no permitida');
      }
    }

    return new WarrantyReturnEntity(
      '',
      props.code,
      props.type,
      props.originalSaleId,
      props.replacementSaleId ?? null,
      props.returnedHardwareItemId ?? null,
      props.creditNoteId ?? null,
      props.freeTransferSaleId ?? null,
      props.reason.trim(),
      refundAmount,
      extraChargedAmount,
      props.processedByUserId,
      props.locationId,
      new Date(),
      props.items,
    );
  }
}
