import type {
  DatabaseService,
  TransactionClient,
} from '@e-commerce-platform/database';
import type { APIRequestContext } from '@playwright/test';
import { expect, expectStatus } from './support/fixtures';

export async function addCartItem(
  api: APIRequestContext,
  productId: string,
  quantity = 1,
) {
  const response = await api.post('/api/cart/items', {
    data: { productId, quantity },
  });
  await expectStatus(response, 201);
}

export async function releaseAfterContention<T>(
  db: DatabaseService,
  hold: (transaction: TransactionClient) => Promise<unknown>,
  startContenders: () => Promise<T>[],
) {
  let completed = Promise.resolve<PromiseSettledResult<T>[]>([]);

  try {
    await db.$transaction(
      async (transaction) => {
        const [{ pid }] = await transaction.$queryRaw<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid
        `;
        await hold(transaction);
        const contenders = startContenders();
        completed = Promise.allSettled(contenders);

        await expect
          .poll(
            async () => {
              // Contenders on the same row can queue behind another waiter.
              const [{ waiters }] = await db.$queryRaw<{ waiters: number }[]>`
                WITH RECURSIVE lock_chain(pid) AS (
                  SELECT ${pid}::integer
                  UNION
                  SELECT activity.pid
                  FROM pg_stat_activity AS activity
                  JOIN lock_chain
                    ON lock_chain.pid = ANY(pg_blocking_pids(activity.pid))
                  WHERE activity.datname = current_database()
                    AND activity.wait_event_type = 'Lock'
                )
                SELECT count(*)::integer - 1 AS waiters FROM lock_chain
              `;
              return waiters;
            },
            {
              message: 'Each contender reaches the held PostgreSQL lock',
              timeout: 3_500,
            },
          )
          .toBe(contenders.length);
      },
      { timeout: 8_000 },
    );
    return (await completed).map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
  } finally {
    await completed;
  }
}

export async function failCheckoutWrite(
  db: DatabaseService,
  target: 'order-commit' | 'voucher-redemption',
  run: () => Promise<void>,
) {
  // Each trigger can only raise after it sees the sale movement in its transaction.
  await db.$executeRaw`
    CREATE FUNCTION public.shopvn_test_abort_checkout()
    RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE
      checkout_order_id uuid;
    BEGIN
      IF TG_TABLE_NAME = 'orders' THEN
        checkout_order_id := NEW.id;
      ELSE
        checkout_order_id := NEW.order_id;
      END IF;

      IF EXISTS (
        SELECT 1 FROM public.inventory_movements
        WHERE reference_id = checkout_order_id AND movement_type = 'sale'
      ) THEN
        RAISE EXCEPTION 'ShopVN test fault after inventory deduction';
      END IF;
      RETURN NEW;
    END;
    $fn$
  `;

  try {
    if (target === 'order-commit') {
      await db.$executeRaw`
        CREATE CONSTRAINT TRIGGER shopvn_test_abort_order
        AFTER INSERT ON public.orders DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION public.shopvn_test_abort_checkout()
      `;
    } else {
      await db.$executeRaw`
        CREATE TRIGGER shopvn_test_abort_voucher
        BEFORE INSERT ON public.voucher_redemptions
        FOR EACH ROW EXECUTE FUNCTION public.shopvn_test_abort_checkout()
      `;
    }

    await run();
  } finally {
    if (target === 'order-commit') {
      await db.$executeRaw`DROP TRIGGER IF EXISTS shopvn_test_abort_order ON public.orders`;
    } else {
      await db.$executeRaw`DROP TRIGGER IF EXISTS shopvn_test_abort_voucher ON public.voucher_redemptions`;
    }
    await db.$executeRaw`DROP FUNCTION public.shopvn_test_abort_checkout()`;
  }
}
