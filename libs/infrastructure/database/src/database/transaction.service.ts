import { Injectable } from '@nestjs/common';
import { DatabaseService } from './database.service.js';
import { Prisma } from '../generated/client.js';

export type TransactionClient = Prisma.TransactionClient;

@Injectable()
export class TransactionService {
  constructor(private readonly databaseService: DatabaseService) {}

  run<T>(callback: (transaction: TransactionClient) => Promise<T>) {
    return this.databaseService.$transaction(callback);
  }

  async runSerializable<T>(
    callback: (transaction: TransactionClient) => Promise<T>,
    maxRetries = 3,
  ): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.databaseService.$transaction(callback, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (!this.isSerializationConflict(error) || attempt >= maxRetries) {
          throw error;
        }
        // Let competing transactions finish instead of immediately colliding again.
        // The retry budget and Serializable isolation remain unchanged.
        const delayMs =
          Math.min(100 * 2 ** attempt, 1000) + Math.floor(Math.random() * 100);
        await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  private isSerializationConflict(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    if ('code' in error && error.code === 'P2034') {
      return true;
    }

    // Prisma normalizes statement errors to P2034, but a failed COMMIT can
    // expose the PostgreSQL driver's write conflict directly.
    const cause = 'cause' in error ? error.cause : undefined;
    return (
      typeof cause === 'object' &&
      cause !== null &&
      'kind' in cause &&
      cause.kind === 'TransactionWriteConflict' &&
      'originalCode' in cause &&
      cause.originalCode === '40001'
    );
  }
}

export type DbClient = DatabaseService | Prisma.TransactionClient;
