const UNITS = [
  '',
  'uno',
  'dos',
  'tres',
  'cuatro',
  'cinco',
  'seis',
  'siete',
  'ocho',
  'nueve',
];

const TEENS = [
  'diez',
  'once',
  'doce',
  'trece',
  'catorce',
  'quince',
  'dieciséis',
  'diecisiete',
  'dieciocho',
  'diecinueve',
];

const TWENTIES = [
  'veinte',
  'veintiuno',
  'veintidós',
  'veintitrés',
  'veinticuatro',
  'veinticinco',
  'veintiséis',
  'veintisiete',
  'veintiocho',
  'veintinueve',
];

const TENS = [
  '',
  '',
  'veinte',
  'treinta',
  'cuarenta',
  'cincuenta',
  'sesenta',
  'setenta',
  'ochenta',
  'noventa',
];

const HUNDREDS = [
  '',
  'ciento',
  'doscientos',
  'trescientos',
  'cuatrocientos',
  'quinientos',
  'seiscientos',
  'setecientos',
  'ochocientos',
  'novecientos',
];

function convertHundreds(num: number, apocopateOne = false): string {
  if (num === 0) return '';
  if (num === 100) return 'cien';

  const hundreds = Math.floor(num / 100);
  const remainder = num % 100;
  const parts: string[] = [];

  if (hundreds > 0) {
    parts.push(HUNDREDS[hundreds]);
  }

  if (remainder > 0) {
    if (remainder < 10) {
      parts.push(apocopateOne && remainder === 1 ? 'un' : UNITS[remainder]);
    } else if (remainder < 20) {
      parts.push(TEENS[remainder - 10]);
    } else if (remainder < 30) {
      parts.push(
        apocopateOne && remainder === 21 ? 'veintiún' : TWENTIES[remainder - 20],
      );
    } else {
      const ten = Math.floor(remainder / 10);
      const unit = remainder % 10;
      if (unit === 0) {
        parts.push(TENS[ten]);
      } else {
        const unitText = apocopateOne && unit === 1 ? 'un' : UNITS[unit];
        parts.push(`${TENS[ten]} y ${unitText}`);
      }
    }
  }

  return parts.join(' ');
}

function convertIntegerToWords(num: number): string {
  if (num === 0) return 'cero';

  const millions = Math.floor(num / 1_000_000);
  const thousands = Math.floor((num % 1_000_000) / 1000);
  const rest = num % 1000;

  const parts: string[] = [];

  if (millions > 0) {
    if (millions === 1) {
      parts.push('un millón');
    } else {
      parts.push(`${convertHundreds(millions, true)} millones`);
    }
  }

  if (thousands > 0) {
    if (thousands === 1) {
      parts.push('mil');
    } else {
      parts.push(`${convertHundreds(thousands, true)} mil`);
    }
  }

  if (rest > 0) {
    parts.push(convertHundreds(rest, false));
  }

  return parts.join(' ').trim();
}

export function numberToSpanishWords(amount: number): string {
  const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const totalCents = Math.round(safeAmount * 100);
  const integerPart = Math.floor(totalCents / 100);
  const centsPart = totalCents % 100;

  const rawWords = convertIntegerToWords(integerPart);
  const capitalized = rawWords.charAt(0).toUpperCase() + rawWords.slice(1);
  const centsStr = String(centsPart).padStart(2, '0');

  return `${capitalized} con ${centsStr}/100 Soles`;
}
