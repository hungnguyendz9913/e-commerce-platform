import {
  DatabaseService,
  TransactionService,
} from '@e-commerce-platform/database';

describe('TransactionService', () => {
  it.each([
    ['a Prisma statement conflict', { code: 'P2034' }],
    [
      'a PostgreSQL commit conflict',
      new Error('TransactionWriteConflict', {
        cause: { kind: 'TransactionWriteConflict', originalCode: '40001' },
      }),
    ],
  ])('retries %s and uses serializable isolation', async (_label, error) => {
    const transaction = { id: 'tx' };
    const databaseService = {
      $transaction: jest
        .fn()
        .mockRejectedValueOnce(error)
        .mockImplementationOnce((callback) => callback(transaction)),
    };
    const service = new TransactionService(
      databaseService as unknown as DatabaseService,
    );
    const callback = jest.fn().mockResolvedValue('result');

    await expect(service.runSerializable(callback)).resolves.toBe('result');

    expect(databaseService.$transaction).toHaveBeenCalledTimes(2);
    expect(databaseService.$transaction).toHaveBeenNthCalledWith(2, callback, {
      isolationLevel: 'Serializable',
    });
    expect(callback).toHaveBeenCalledWith(transaction);
  });

  it('does not retry non-serialization errors', async () => {
    const error = new Error('database unavailable');
    const databaseService = {
      $transaction: jest.fn().mockRejectedValue(error),
    };
    const service = new TransactionService(
      databaseService as unknown as DatabaseService,
    );

    await expect(service.runSerializable(jest.fn())).rejects.toBe(error);
    expect(databaseService.$transaction).toHaveBeenCalledTimes(1);
  });
});

it('spaces serialization retries instead of immediately competing again', async () => {
  jest.useFakeTimers();
  const random = jest.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const database = {
      $transaction: jest
        .fn()
        .mockRejectedValueOnce({ code: 'P2034' })
        .mockResolvedValueOnce('committed'),
    };
    const service = new TransactionService(
      database as unknown as DatabaseService,
    );
    const pending = service.runSerializable(jest.fn());
    await Promise.resolve();
    await Promise.resolve();
    expect(database.$transaction).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(24);
    expect(database.$transaction).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1000);
    await expect(pending).resolves.toBe('committed');
    expect(database.$transaction).toHaveBeenCalledTimes(2);
  } finally {
    random.mockRestore();
    jest.useRealTimers();
  }
});
it('preserves the retry limit and original serialization failure after exhaustion', async () => {
  jest.useFakeTimers();
  try {
    const conflict = { code: 'P2034' };
    const database = { $transaction: jest.fn().mockRejectedValue(conflict) };
    const service = new TransactionService(
      database as unknown as DatabaseService,
    );
    const result = service.runSerializable(jest.fn()).catch((error) => error);
    await jest.advanceTimersByTimeAsync(2000);
    expect(await result).toBe(conflict);
    expect(database.$transaction).toHaveBeenCalledTimes(4);
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});
