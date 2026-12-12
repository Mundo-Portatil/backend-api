import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { WarrantyCodeGeneratorPort } from '../../../../domain/ports/out/warranty-code-generator.port';

@Injectable()
export class CryptoWarrantyCodeGeneratorAdapter implements WarrantyCodeGeneratorPort {
  async generateCode(): Promise<string> {
    const suffix = randomBytes(3).toString('hex').toUpperCase();
    return `GAR-${suffix}`;
  }
}
