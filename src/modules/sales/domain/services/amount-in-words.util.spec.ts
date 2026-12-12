import { numberToSpanishWords } from './amount-in-words.util';

describe('numberToSpanishWords', () => {
  it('convierte montos enteros y decimales exactos en soles', () => {
    expect(numberToSpanishWords(0)).toBe('Cero con 00/100 Soles');
    expect(numberToSpanishWords(100)).toBe('Cien con 00/100 Soles');
    expect(numberToSpanishWords(105.5)).toBe('Ciento cinco con 50/100 Soles');
    expect(numberToSpanishWords(2450)).toBe('Dos mil cuatrocientos cincuenta con 00/100 Soles');
    expect(numberToSpanishWords(1001.09)).toBe('Mil uno con 09/100 Soles');
    expect(numberToSpanishWords(21500.75)).toBe('Veintiún mil quinientos con 75/100 Soles');
  });
});
