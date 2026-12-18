import type { CreditNoteReasonCodeValue } from '../entities/credit-note.entity';
import type { CustomerDocTypeValue, ReceiptTypeValue } from '../entities/sale.entity';

export const FREE_TRANSFER_LEGEND =
  'TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE';

function mapReceiptTypeCode(receiptType: ReceiptTypeValue): string {
  switch (receiptType) {
    case 'FACTURA':
      return '01';
    case 'BOLETA':
      return '03';
    case 'NOTA_VENTA':
      return '00';
  }
}

function mapCustomerDocCode(docType: CustomerDocTypeValue): string {
  switch (docType) {
    case 'RUC':
      return '6';
    case 'DNI':
      return '1';
    case 'SIN_DOC':
      return '0';
  }
}

export function resolveReceiptTitle(
  receiptType: ReceiptTypeValue,
  isFreeTransfer = false,
): string {
  const baseTitle = (() => {
    switch (receiptType) {
      case 'BOLETA':
        return 'BOLETA DE VENTA ELECTRÓNICA';
      case 'FACTURA':
        return 'FACTURA ELECTRÓNICA';
      case 'NOTA_VENTA':
        return 'NOTA DE VENTA';
    }
  })();

  return isFreeTransfer ? `${baseTitle} — TRANSFERENCIA GRATUITA` : baseTitle;
}

export function resolveCreditNoteReasonLabel(reasonCode: CreditNoteReasonCodeValue): {
  sunatCode: '06' | '07';
  label: string;
} {
  switch (reasonCode) {
    case 'DEVOLUCION_TOTAL':
      return { sunatCode: '06', label: 'Devolución total' };
    case 'DEVOLUCION_POR_ITEM':
      return { sunatCode: '07', label: 'Devolución por ítem' };
  }
}

export function buildSimulatedSunatHash(input: {
  companyRuc: string;
  series: string;
  correlative: number;
  totalAmount: number;
  issuedAt: Date;
}): string {
  const raw = `${input.companyRuc}|${input.series}|${input.correlative}|${input.totalAmount.toFixed(2)}|${input.issuedAt.toISOString()}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `SIM-${hex}-${String(input.correlative).padStart(8, '0')}`;
}

export function buildSunatQrPayload(input: {
  companyRuc: string;
  receiptType: ReceiptTypeValue;
  series: string;
  correlative: number;
  igvAmount: number;
  totalAmount: number;
  issuedAt: Date;
  customerDocType: CustomerDocTypeValue;
  customerDocNumber: string | null;
  sunatHash: string | null;
}): string {
  const typeCode = mapReceiptTypeCode(input.receiptType);
  const docCode = mapCustomerDocCode(input.customerDocType);
  const docNumber = input.customerDocNumber ?? '-';
  const dateStr = input.issuedAt.toISOString().slice(0, 10);
  const correlativeStr = String(input.correlative).padStart(8, '0');
  const hash = input.sunatHash ?? 'SIMULADO';

  return `${input.companyRuc}|${typeCode}|${input.series}|${correlativeStr}|${input.igvAmount.toFixed(2)}|${input.totalAmount.toFixed(2)}|${dateStr}|${docCode}|${docNumber}|${hash}|`;
}

export function buildCreditNoteQrPayload(input: {
  companyRuc: string;
  series: string;
  correlative: number;
  igvAmount: number;
  totalAmount: number;
  issuedAt: Date;
  customerDocType: CustomerDocTypeValue;
  customerDocNumber: string | null;
  sunatHash: string | null;
}): string {
  const docCode = mapCustomerDocCode(input.customerDocType);
  const docNumber = input.customerDocNumber ?? '-';
  const dateStr = input.issuedAt.toISOString().slice(0, 10);
  const correlativeStr = String(input.correlative).padStart(8, '0');
  const hash = input.sunatHash ?? 'SIMULADO';

  // Código SUNAT '07' = Nota de Crédito Electrónica
  return `${input.companyRuc}|07|${input.series}|${correlativeStr}|${input.igvAmount.toFixed(2)}|${input.totalAmount.toFixed(2)}|${dateStr}|${docCode}|${docNumber}|${hash}|`;
}

export function buildSimulatedConsultationUrl(
  companyRuc: string,
  receiptNumber: string,
): string {
  return `https://consulta-cpe.mundoportatil.pe/v1/verify?ruc=${encodeURIComponent(companyRuc)}&cpe=${encodeURIComponent(receiptNumber)}`;
}
