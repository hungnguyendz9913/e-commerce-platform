import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { localOrigin, testDatabase } from './target.mjs';
const baseURL = localOrigin(
  process.env.SHOPVN_K6_BASE_URL ?? 'http://127.0.0.1:3001',
);
const size = Number(process.env.SHOPVN_PERF_PRODUCTS ?? 100);
const users = Number(process.env.SHOPVN_PERF_USERS ?? 20);
const stock = Number(process.env.SHOPVN_PERF_STOCK ?? 1000);
if (
  !Number.isInteger(size) ||
  size < 2 ||
  size > 10000 ||
  !Number.isInteger(users) ||
  users < 1 ||
  users > 100 ||
  !Number.isInteger(stock) ||
  stock < 1 ||
  stock > 100000
)
  throw new Error('Invalid bounded performance dataset size');
const id = (label) => {
  const hex = createHash('sha256').update(`shopvn-perf:${label}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};
const db = await testDatabase();
const fixture = {
  baseURL,
  size,
  stock,
  categoryId: id('category'),
  products: [],
  users: [],
};
try {
  // Require a fresh dataset. Never overwrite existing products or reset committed reservations.
  const exists = await db.query('SELECT 1 FROM categories WHERE id=$1', [
    fixture.categoryId,
  ]);
  if (exists.rowCount)
    throw new Error(
      'Performance dataset exists; recreate the disposable deployment before another run',
    );
  await db.query('BEGIN');
  await db.query(
    "INSERT INTO categories(id,name,slug,updated_at) VALUES($1,'Quality benchmark','quality-benchmark',now())",
    [fixture.categoryId],
  );
  for (let index = 0; index < size; index++) {
    const productId = id(`product-${index}`);
    const quantity = index === 0 ? 1 : stock;
    await db.query(
      `INSERT INTO products(id,category_id,sku,name,slug,price,approval_status,updated_at)
      VALUES($1,$2,$3,$4,$5,42000,'approved',now())`,
      [
        productId,
        fixture.categoryId,
        `QUALITY-${index}`,
        `Quality product ${index}`,
        `quality-product-${index}`,
      ],
    );
    await db.query(
      'INSERT INTO inventory_items(id,product_id,stock_quantity,updated_at) VALUES($1,$2,$3,now())',
      [id(`stock-${index}`), productId, quantity],
    );
    fixture.products.push({ id: productId, initialStock: quantity });
  }
  await db.query('COMMIT');
  for (let index = 0; index < users; index++) {
    const user = {
      email: `quality-benchmark-${index}@example.test`,
      password: 'QualityDisposable123!',
    };
    const response = await fetch(`${baseURL}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...user,
        confirmPassword: user.password,
        fullName: `Quality Buyer ${index}`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 201)
      throw new Error(
        `Benchmark account setup failed: HTTP ${response.status}`,
      );
    fixture.users.push(user);
  }
  await mkdir('test-output/performance', { recursive: true });
  await writeFile(
    'test-output/performance/dataset.json',
    JSON.stringify(fixture, null, 2),
  );
  console.log(
    `Created ${size} products / ${users} disposable customers; first product has one flash-sale unit.`,
  );
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
} finally {
  await db.end();
}
