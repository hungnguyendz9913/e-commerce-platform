BEGIN;

DO $fixture$
BEGIN
  IF current_database() <> 'shopvn_browser_test' THEN
    RAISE EXCEPTION 'Browser fixtures require the disposable shopvn_browser_test database';
  END IF;
END
$fixture$;

-- This account belongs exclusively to the disposable browser test stack.
INSERT INTO roles (id, name, updated_at)
VALUES ('90000000-0000-4000-8000-000000000001', 'admin', now())
ON CONFLICT (name) DO NOTHING;

INSERT INTO users (id, email, password_hash, full_name, updated_at)
VALUES (
  '90000000-0000-4000-8000-000000000002',
  'browser-admin@example.test',
  'scrypt:shopvn-browser-local-fixture:ce15ba808df02b40ac7af989bf68e1b2766b42468dd1a6a994e3b2b499e787a136b0e0fdaa3ec9a527ae7d794c6c89570e5d566b31b2cdcc11c6cfb18a113f41',
  'Browser Test Administrator',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO user_roles (user_id, role_id)
SELECT '90000000-0000-4000-8000-000000000002', id FROM roles WHERE name = 'admin'
ON CONFLICT (user_id, role_id) DO NOTHING;

INSERT INTO vouchers (id, code, discount_type, discount_value, minimum_order_amount, per_user_limit, updated_at)
VALUES ('90000000-0000-4000-8000-000000000003', 'BROWSER5000', 'fixed_amount', 5000, 50000, 1, now())
ON CONFLICT (id) DO NOTHING;

COMMIT;
