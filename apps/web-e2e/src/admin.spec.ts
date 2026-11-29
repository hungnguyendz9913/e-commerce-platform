import { adminAccount, catalogCategory, expect, login, test, vnd } from './support/fixtures';

test('administrator creates a product and updates its price and inventory', async ({
  page,
  productInput,
}) => {
  await page.goto('/admin/products');
  await login(page, adminAccount);
  await expect(page).toHaveURL(/\/admin\/products$/);
  await page.getByRole('button', { name: 'Tạo sản phẩm' }).click();

  const create = page.getByRole('dialog', { name: 'Tạo sản phẩm' });
  await create.getByPlaceholder('SKU', { exact: true }).fill(productInput.sku);
  await create.getByPlaceholder('Tên sản phẩm').fill(productInput.name);
  await create.getByPlaceholder('Slug').fill(productInput.slug);
  await create.getByPlaceholder('Giá', { exact: true }).fill(String(productInput.price));
  await create.getByRole('combobox', { name: 'Danh mục' }).selectOption(catalogCategory.id);
  await create.getByRole('combobox', { name: 'Duyệt' }).selectOption('APPROVED');
  await create.getByPlaceholder('Tồn kho').fill('3');
  await create.getByRole('button', { name: 'Lưu sản phẩm' }).click();
  await expect(create).toHaveCount(0);

  await page.getByPlaceholder('Tìm tên hoặc SKU').fill(productInput.sku);
  await page.getByRole('button', { name: 'Lọc' }).click();
  const product = page.getByRole('row').filter({
    has: page.getByRole('cell', { name: productInput.sku, exact: true }),
  });
  await expect(product.getByRole('cell', { name: '3/3' })).toBeVisible();
  await expect(product.getByRole('cell', { name: vnd(productInput.price) })).toBeVisible();
  await product.getByRole('button', { name: 'Sửa' }).click();

  const update = page.getByRole('dialog', { name: 'Sửa sản phẩm' });
  await update.getByPlaceholder('Giá', { exact: true }).fill('45000');
  await update.getByPlaceholder('Tồn kho').fill('8');
  await update.getByRole('button', { name: 'Lưu sản phẩm' }).click();
  await expect(product.getByRole('cell', { name: '8/8' })).toBeVisible();
  await expect(product.getByRole('cell', { name: vnd(45000) })).toBeVisible();
  await expect(product.getByRole('cell', { name: 'Đã duyệt' })).toBeVisible();
  await page.reload();
  await expect(product.getByRole('cell', { name: '8/8' })).toBeVisible();
});

test('administrator views a real order and saves only a valid status transition', async ({
  baseURL,
  browser,
  ignoreHTTPSErrors,
  customer,
  page,
  purchase,
}) => {
  await page.goto('/admin/orders');
  await login(page, adminAccount);
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await page.getByPlaceholder('Tìm theo mã đơn hoặc khách hàng').fill(purchase.orderNumber);
  await page.getByRole('button', { name: 'Lọc' }).click();

  const row = page.getByRole('row').filter({
    has: page.getByRole('link', { name: purchase.orderNumber, exact: true }),
  });
  await expect(row.getByRole('cell', { name: 'Chờ xử lý' })).toBeVisible();
  await row.getByRole('link', { name: purchase.orderNumber, exact: true }).click();
  await expect(page.getByRole('heading', { name: purchase.orderNumber })).toBeVisible();
  await expect(page.getByText(purchase.product.name, { exact: true })).toBeVisible();

  const currentStatus = page.getByRole('status', { name: 'Trạng thái đơn hàng' });
  const targetStatus = page.getByRole('combobox', { name: 'Trạng thái mới' });
  const submit = page.getByRole('button', { name: 'Cập nhật trạng thái' });
  await targetStatus.selectOption('DELIVERED');
  await submit.click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Invalid order status transition');
  await expect(currentStatus).toHaveText('Chờ xử lý');
  await targetStatus.selectOption('PROCESSING');
  await page.getByLabel('Ghi chú').fill('Chuẩn bị đóng gói');
  await submit.click();
  await expect(currentStatus).toHaveText('Đang xử lý');
  await expect(page.getByText('Chuẩn bị đóng gói', { exact: true })).toBeVisible();

  await page.reload();
  await expect(currentStatus).toHaveText('Đang xử lý');
  await expect(page.getByText('Chuẩn bị đóng gói', { exact: true })).toBeVisible();

  const customerPage = await browser.newPage({ baseURL, ignoreHTTPSErrors });
  try {
    await customerPage.goto(`/customer/orders/${purchase.id}`);
    await login(customerPage, customer);
    await expect(customerPage.getByRole('heading', { name: purchase.orderNumber })).toBeVisible();
    await expect(customerPage.getByText('Đang xử lý', { exact: true })).toBeVisible();
  } finally {
    await customerPage.close();
  }
});
