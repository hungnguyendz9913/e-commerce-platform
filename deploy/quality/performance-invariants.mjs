import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { testDatabase } from './target.mjs';
const fixture = JSON.parse(
  await readFile('test-output/performance/dataset.json', 'utf8'),
);
const db = await testDatabase();
try {
  const ids = fixture.products.map((product) => product.id);
  const { rows } = await db.query(
    `SELECT i.product_id,i.stock_quantity,i.reserved_quantity,
      COALESCE(sum(oi.quantity) FILTER (WHERE o.status <> 'canceled'),0)::int AS committed
    FROM inventory_items i LEFT JOIN order_items oi ON oi.product_id=i.product_id
    LEFT JOIN orders o ON o.id=oi.order_id WHERE i.product_id=ANY($1::uuid[])
    GROUP BY i.product_id,i.stock_quantity,i.reserved_quantity`,
    [ids],
  );
  if (rows.length !== ids.length)
    throw new Error('Missing performance inventory records');
  for (const row of rows) {
    const initial = fixture.products.find(
      (product) => product.id === row.product_id,
    ).initialStock;
    if (
      row.stock_quantity < 0 ||
      row.reserved_quantity < 0 ||
      row.reserved_quantity > row.stock_quantity ||
      row.stock_quantity + row.committed !== initial
    ) {
      throw new Error(`Inventory conservation violated for ${row.product_id}`);
    }
  }
  const { rows: duplicateCharges } =
    await db.query(`SELECT payment_id FROM payment_transactions WHERE transaction_type='charge'
    GROUP BY payment_id HAVING count(*) > 1`);
  if (duplicateCharges.length)
    throw new Error('Duplicate successful charge records');
  const { rows: invalidOrders } = await db.query(`SELECT id FROM orders
    WHERE total_amount <> subtotal_amount - discount_amount + shipping_fee + tax_amount OR total_amount < 0`);
  if (invalidOrders.length)
    throw new Error('Order amount conservation violated');
  const {
    rows: [activity],
  } = await db.query(`SELECT
    (SELECT count(*)::int FROM orders) AS order_count,
    (SELECT max(created_at) FROM orders) AS latest_order_at,
    (SELECT max(created_at) FROM payment_transactions WHERE transaction_type='charge') AS latest_charge_at,
    (SELECT count(*)::int FROM sessions) AS session_count,
    (SELECT min(created_at) FROM sessions) AS first_session_at,
    (SELECT max(created_at) FROM sessions) AS last_session_at`);
  const { rows: diagnostics } =
    await db.query(`SELECT state,wait_event_type,wait_event,count(*)::int AS connections
    FROM pg_stat_activity WHERE datname=current_database() GROUP BY state,wait_event_type,wait_event`);
  await mkdir('test-output/performance', { recursive: true });
  await writeFile(
    'test-output/performance/invariants.json',
    JSON.stringify(
      {
        inventory: rows,
        duplicateCharges,
        invalidOrders,
        activity,
        diagnostics,
      },
      null,
      2,
    ),
  );
  console.log(
    `Verified inventory conservation for ${rows.length} products and absence of duplicate charges.`,
  );
} finally {
  await db.end();
}
