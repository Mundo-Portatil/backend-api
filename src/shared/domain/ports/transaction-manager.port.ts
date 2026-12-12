export const TRANSACTION_MANAGER_PORT = Symbol('TRANSACTION_MANAGER_PORT');

export interface TransactionOptions {
  maxWait?: number;
  timeout?: number;
}

export interface TransactionManagerPort {
  runInTransaction<T>(
    operation: (tx?: unknown) => Promise<T>,
    options?: TransactionOptions,
  ): Promise<T>;
}
