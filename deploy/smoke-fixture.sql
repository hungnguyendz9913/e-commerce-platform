BEGIN;

INSERT INTO categories (id, parent_id, name, slug, updated_at)
VALUES
  ('fefbea09-893f-4077-bb3a-9d2d87a215da', NULL, 'Smoke Category', 'smoke-category', now()),
  ('8269ac43-551b-49b2-8f43-f9139311d6fb', 'fefbea09-893f-4077-bb3a-9d2d87a215da', 'Smoke Subcategory', 'smoke-subcategory', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (id, category_id, sku, name, slug, price, approval_status, updated_at)
VALUES (
  '5eecae28-0bb9-4d9b-9b59-b43f8d4a6032', '8269ac43-551b-49b2-8f43-f9139311d6fb',
  'SMOKE-FIXTURE', 'ShopVN Smoke Product', 'shopvn-smoke-product', 42000, 'approved', now()
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
