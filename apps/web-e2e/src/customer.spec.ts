import {
  catalogCategory,
  delivery,
  expect,
  login,
  productStock,
  smokeProduct,
  test,
  vnd,
  voucherCode,
} from './support/fixtures';

test('customer finds a product, places a discounted COD order and cancels it', async ({
  page,
  customer,
  product,
}) => {
  await page.goto('/register');
  await page.getByLabel('Họ và tên', { exact: true }).fill(customer.fullName);
  await page.getByLabel('Email', { exact: true }).fill(customer.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(customer.password);
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(customer.password);
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đăng ký thành công' })).toBeVisible();
  await page.getByRole('link', { name: 'Đăng nhập ngay' }).click();
  await login(page, customer);
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();

  await page.goto('/admin/products');
  await expect(page.getByRole('heading', { name: 'Không có quyền truy cập' })).toBeVisible();
  await page.goto('/products');
  const search = page.getByRole('searchbox', { name: 'Tìm kiếm sản phẩm' });
  await search.fill(product.name);
  await search.press('Enter');
  await expect(page).toHaveURL(/search=/);
  await page.getByRole('complementary').getByRole('link', { name: catalogCategory.parentName }).click();
  await expect(page).toHaveURL(/category=/);
  const productCard = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: product.name }),
  });
  await expect(productCard).toBeVisible();
  await productCard.getByRole('link', { name: 'Xem', exact: true }).click();
  await expect(page.getByRole('heading', { name: product.name, level: 1 })).toBeVisible();
  await expect(page.getByText(`(${productStock} sản phẩm)`, { exact: true })).toBeVisible();

  const addButton = page.getByRole('button', { name: 'Thêm vào giỏ', exact: true });
  await addButton.click();
  await expect(page.getByText(`Đã thêm ${product.name} vào giỏ hàng.`)).toBeVisible();
  await page.getByRole('link', { name: 'Giỏ hàng', exact: true }).click();
  const cartItem = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: product.name }),
  });
  await expect(cartItem).toBeVisible();
  await cartItem.getByRole('button', { name: 'Tăng số lượng' }).click();
  await expect(cartItem.getByText(vnd(84000), { exact: true })).toBeVisible();
  await cartItem.getByRole('button', { name: 'Xóa sản phẩm' }).click();
  await expect(page.getByRole('heading', { name: 'Giỏ hàng đang trống' })).toBeVisible();

  await page.goto(`/products/${product.id}`);
  const quantity = page.getByRole('spinbutton', { name: 'Số lượng', exact: true });
  await expect(quantity).toBeEnabled();
  await quantity.fill('2');
  await expect(quantity).toHaveValue('2');
  const [addition] = await Promise.all([
    page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/cart/items' &&
      response.request().method() === 'POST',
    ),
    addButton.click(),
  ]);
  expect(addition.status()).toBe(201);
  expect(addition.request().postDataJSON()).toMatchObject({ quantity: 2 });
  await expect(page.getByText(`Đã thêm ${product.name} vào giỏ hàng.`)).toBeVisible();
  await page.getByRole('link', { name: 'Giỏ hàng', exact: true }).click();
  await page.getByRole('link', { name: 'Thanh toán', exact: true }).click();

  await page.getByRole('button', { name: 'Kiểm tra đơn hàng' }).click();
  await expect(page.getByText('Nhập địa chỉ nhận hàng.', { exact: true })).toBeVisible();
  await page.getByLabel('Người nhận').fill(delivery.recipientName);
  await page.getByLabel('Số điện thoại').fill(delivery.recipientPhone);
  await page.getByLabel('Địa chỉ', { exact: true }).fill(delivery.street);
  await page.getByLabel('Quận/huyện').fill(delivery.district);
  await page.getByLabel('Tỉnh/thành phố').fill(delivery.city);
  await expect(page.getByRole('radio', { name: /Thanh toán khi nhận hàng/ })).toBeChecked();

  const voucher = page.getByRole('textbox', { name: 'Mã ưu đãi' });
  const applyVoucher = page.getByRole('button', { name: 'Áp dụng mã ưu đãi' });
  await voucher.fill('INVALID-BROWSER-CODE');
  await applyVoucher.click();
  await expect(page.getByText('Voucher code is invalid.')).toBeVisible();
  await voucher.fill(voucherCode);
  await applyVoucher.click();
  await expect(page.getByText('Mã ưu đãi đã được áp dụng.')).toBeVisible();
  await expect(page.getByText(vnd(109000), { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kiểm tra đơn hàng' }).click();
  await expect(page.getByText('Thông tin đơn hàng đã được kiểm tra.')).toBeVisible();
  await page.getByRole('button', { name: 'Đặt hàng', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Đặt hàng thành công' })).toBeVisible();
  await expect(page.getByText('COD', { exact: true })).toBeVisible();
  const orderNumber = await page.getByText(/^ORD-\d+-\d+$/).innerText();

  await page.goto('/cart');
  await expect(page.getByRole('heading', { name: 'Giỏ hàng đang trống' })).toBeVisible();
  await page.goto(`/products/${product.id}`);
  await expect(page.getByText(`(${productStock - 2} sản phẩm)`, { exact: true })).toBeVisible();
  await page.goto('/customer/orders');
  const order = page.getByRole('article').filter({
    has: page.getByRole('heading', { name: orderNumber, exact: true }),
  });
  await expect(order.getByText(vnd(109000), { exact: true })).toBeVisible();
  await order.getByRole('link', { name: 'Xem chi tiết' }).click();
  await expect(page.getByText(product.name, { exact: true })).toBeVisible();
  await expect(page.getByText(/Số lượng: 2$/)).toBeVisible();
  await expect(page.getByText(`${delivery.street}, ${delivery.district}, ${delivery.city}, Việt Nam`)).toBeVisible();

  const cancel = page.getByRole('button', { name: 'Hủy đơn hàng' });
  await cancel.click();
  const dialog = page.getByRole('dialog', { name: 'Hủy đơn hàng?' });
  await dialog.getByRole('textbox', { name: 'Lý do hủy' }).fill('Đổi kế hoạch mua hàng');
  await dialog.getByRole('button', { name: 'Hủy đơn', exact: true }).click();
  await expect(cancel).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Đã hủy', { exact: true })).toBeVisible();

  await page.goto(`/products/${product.id}`);
  await expect(page.getByText(`(${productStock} sản phẩm)`, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page.getByRole('link', { name: 'Đăng nhập', exact: true })).toBeVisible();
  await page.goto('/customer/orders');
  await expect(page).toHaveURL(/\/login\?redirectTo=/);
});


test('an out-of-stock product has no available purchase action', async ({ page }) => {
  await page.goto(`/products/${smokeProduct.id}`);
  await expect(page.getByRole('heading', { name: smokeProduct.name, level: 1 })).toBeVisible();
  await expect(page.getByText('Sản phẩm đã hết hàng.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thêm vào giỏ', exact: true })).toBeDisabled();
});
