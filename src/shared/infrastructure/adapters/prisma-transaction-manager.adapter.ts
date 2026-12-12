import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type {
  TransactionManagerPort,
  TransactionOptions,
} from '../../domain/ports/transaction-manager.port';

const DEFAULT_MAX_WAIT_MS = 10_000;
const DEFAULT_TIMEOUT_MS = 20_000;

@Injectable()
export class PrismaTransactionManagerAdapter implements TransactionManagerPort {
  constructor(private readonly prisma: PrismaService) {}

  async runInTransaction<T>(
    operation: (tx?: unknown) => Promise<T>,
    options?: TransactionOptions,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (prismaTx) => {
        return operation(prismaTx);
      },
      {
        maxWait: options?.maxWait ?? DEFAULT_MAX_WAIT_MS,
        timeout: options?.timeout ?? DEFAULT_TIMEOUT_MS,
      },
    );
  }
}
