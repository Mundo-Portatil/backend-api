export const WARRANTY_CODE_GENERATOR = Symbol('WARRANTY_CODE_GENERATOR');

export interface WarrantyCodeGeneratorPort {
  generateCode(): Promise<string>;
}
