import { expect, expectStatus, test } from './support/fixtures';

test.describe('Catalog and inventory persistence', () => {
  test('lists approved products and applies search, category, price, stock, sort, and pagination', async ({
    db,
    guest,
    product,
  }) => {
    const category = await db.category.create({
      data: { name: 'Accessories', slug: 'accessories' },
    });
    const first = await product('Travel Charger', {
      categoryId: category.id,
      price: 130_000,
    });
    const second = await product('Desktop Charger', {
      categoryId: category.id,
      price: 180_000,
    });
    const soldOut = await product('Pocket Charger', {
      categoryId: category.id,
      stock: 0,
      price: 150_000,
    });
    const pending = await product('Upcoming Charger', {
      categoryId: category.id,
      approvalStatus: 'PENDING',
      price: 140_000,
    });
    await product('Studio Charger', { price: 160_000 });
    await product('Travel Cable', { categoryId: category.id, price: 155_000 });
    await product('Budget Charger', { categoryId: category.id, price: 90_000 });
    await product('Premium Charger', {
      categoryId: category.id,
      price: 210_000,
    });

    const filters = {
      q: 'CHARGER',
      categoryId: category.id,
      minPrice: 120_000,
      maxPrice: 200_000,
      inStock: true,
      sortBy: 'price',
      sortOrder: 'asc',
      limit: 1,
    };
    const firstPage = await guest.get('/api/products', {
      params: { ...filters, page: 1 },
    });
    await expectStatus(firstPage, 200);
    expect(await firstPage.json()).toMatchObject({
      data: [
        { id: first.id, name: first.name, price: '130000', inStock: true },
      ],
      meta: { page: 1, limit: 1, total: 2, totalPages: 2 },
    });
    const secondPage = await guest.get('/api/products', {
      params: { ...filters, page: 2 },
    });
    await expectStatus(secondPage, 200);
    expect(await secondPage.json()).toMatchObject({
      data: [
        { id: second.id, name: second.name, price: '180000', inStock: true },
      ],
      meta: { page: 2, limit: 1, total: 2, totalPages: 2 },
    });

    const unavailable = await guest.get('/api/products', {
      params: { categoryId: category.id, inStock: false },
    });
    await expectStatus(unavailable, 200);
    expect(await unavailable.json()).toMatchObject({
      data: [{ id: soldOut.id, inStock: false }],
      meta: { total: 1 },
    });
    const detail = await guest.get(`/api/products/${soldOut.id}`);
    await expectStatus(detail, 200);
    expect(await detail.json()).toMatchObject({
      data: {
        id: soldOut.id,
        name: soldOut.name,
        price: '150000',
        inStock: false,
      },
    });
    await expectStatus(await guest.get(`/api/products/${pending.id}`), 404);
  });

  test('an administrator creates, updates, adjusts stock, and archives a stocked product', async ({
    account,
    db,
    guest,
  }) => {
    const admin = await account('Catalog Admin', 'admin');
    const category = await db.category.create({
      data: { name: 'Appliances', slug: 'appliances' },
    });
    const payload = {
      name: 'Portable Blender',
      slug: 'portable-blender',
      sku: 'BLENDER-01',
      categoryId: category.id,
      price: 420_000,
      approvalStatus: 'APPROVED',
      inventory: { stockQuantity: 4, reservedQuantity: 1 },
    };
    const create = await admin.api.post('/api/admin/products', {
      data: payload,
    });
    await expectStatus(create, 201);
    const { data: created } = await create.json();
    expect(created).toMatchObject({
      name: payload.name,
      stockQuantity: 4,
      reservedQuantity: 1,
      approvalStatus: 'approved',
    });

    const duplicate = await admin.api.post('/api/admin/products', {
      data: { ...payload, slug: 'another-blender' },
    });
    await expectStatus(duplicate, 409);
    expect(await db.product.count()).toBe(1);

    const updated = await admin.api.patch(`/api/admin/products/${created.id}`, {
      data: {
        name: 'Updated Blender',
        price: 440_000,
        inventory: { stockQuantity: 7 },
      },
    });
    await expectStatus(updated, 200);
    expect(await updated.json()).toMatchObject({
      data: {
        id: created.id,
        name: 'Updated Blender',
        price: '440000',
        stockQuantity: 7,
        reservedQuantity: 1,
      },
    });

    const invalid = await admin.api.patch(`/api/admin/products/${created.id}`, {
      data: { name: 'Must Roll Back', inventory: { stockQuantity: 0 } },
    });
    await expectStatus(invalid, 400);
    const persisted = await db.product.findUniqueOrThrow({
      where: { id: created.id },
      include: { inventoryItem: true, inventoryMovements: true },
    });
    expect(persisted.name).toBe('Updated Blender');
    expect(persisted.price.toNumber()).toBe(440_000);
    expect(persisted.inventoryItem).toMatchObject({
      stockQuantity: 7,
      reservedQuantity: 1,
    });
    expect(persisted.inventoryMovements).toHaveLength(2);
    expect(persisted.inventoryMovements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          movementType: 'IMPORT',
          quantity: 4,
          beforeQuantity: 0,
          afterQuantity: 4,
        }),
        expect.objectContaining({
          movementType: 'ADJUSTMENT',
          quantity: 3,
          beforeQuantity: 4,
          afterQuantity: 7,
        }),
      ]),
    );

    const deletion = await admin.api.delete(
      `/api/admin/products/${created.id}`,
    );
    await expectStatus(deletion, 200);
    expect(await deletion.json()).toMatchObject({
      data: { product: { id: created.id }, deleted: false, archived: true },
    });
    await expectStatus(await guest.get(`/api/products/${created.id}`), 404);
    expect(
      await db.product.findUnique({ where: { id: created.id } }),
    ).toMatchObject({ status: 'ARCHIVED' });
  });
});
