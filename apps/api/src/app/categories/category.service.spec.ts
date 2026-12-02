import { CategoryService } from './category.service';
import type { CategoryRepository } from './category.repository';
import { Prisma } from '@e-commerce-platform/database';
const date = new Date('2026-12-01T00:00:00Z');
function category(overrides = {}) {
  return {
    id: 'category',
    name: 'Phones',
    slug: 'phones',
    description: null,
    parentId: null,
    parent: null,
    status: 'ACTIVE',
    children: [],
    _count: { products: 0, children: 0 },
    createdAt: date,
    updatedAt: date,
    ...overrides,
  };
}
function fixture() {
  const repository = {
    listPublicCategories: jest.fn(),
    findPublicCategoryById: jest.fn(),
    listAdminCategories: jest.fn(),
    findCategoryById: jest.fn().mockResolvedValue(category()),
    findCategoryIdentityById: jest.fn().mockResolvedValue({ id: 'parent' }),
    findCategoryBySlug: jest.fn().mockResolvedValue(null),
    findDescendantCategoryIds: jest.fn().mockResolvedValue([]),
    createCategory: jest.fn().mockResolvedValue(category()),
    updateCategory: jest.fn().mockResolvedValue(category()),
    findCategoryDeleteInfo: jest.fn(),
    deactivateCategory: jest
      .fn()
      .mockResolvedValue(category({ status: 'INACTIVE' })),
    deleteCategory: jest.fn(),
  };
  return {
    service: new CategoryService(repository as unknown as CategoryRepository),
    repository,
  };
}
it('hides inactive children and administrative metadata from public responses', async () => {
  const { service, repository } = fixture();
  repository.listPublicCategories.mockResolvedValue([
    category({
      children: [
        {
          id: 'active',
          name: 'Active',
          slug: 'active',
          parentId: 'category',
          status: 'ACTIVE',
        },
        { id: 'hidden', name: 'Hidden', status: 'INACTIVE' },
      ],
    }),
  ]);
  const {
    data: [result],
  } = await service.listPublicCategories();
  expect(result.children).toEqual([
    { id: 'active', name: 'Active', slug: 'active', parentId: 'category' },
  ]);
  expect(result).not.toHaveProperty('status');
  expect(result).not.toHaveProperty('_count');
});
it('includes parent identity, inactive children and counts for administrators', async () => {
  const { service, repository } = fixture();
  const value = category({
    parent: { id: 'p', name: 'Parent', slug: 'parent', status: 'ACTIVE' },
    children: [
      {
        id: 'c',
        name: 'Child',
        slug: 'child',
        status: 'INACTIVE',
        parentId: 'category',
      },
    ],
    _count: { products: 3, children: 1 },
  });
  repository.listAdminCategories.mockResolvedValue([value]);
  repository.findCategoryById.mockResolvedValue(value);
  const expected = {
    status: 'active',
    parent: { id: 'p', status: 'active' },
    children: [{ id: 'c', status: 'inactive' }],
    productCount: 3,
    childCount: 1,
    createdAt: date.toISOString(),
  };
  expect((await service.listAdminCategories()).data[0]).toMatchObject(expected);
  expect((await service.getAdminCategory('category')).data).toMatchObject(
    expected,
  );
});
it('returns public detail and rejects missing public and admin categories', async () => {
  const { service, repository } = fixture();
  repository.findPublicCategoryById.mockResolvedValue(category());
  expect((await service.getPublicCategory('category')).data.id).toBe(
    'category',
  );
  repository.findPublicCategoryById.mockResolvedValue(null);
  repository.findCategoryById.mockResolvedValue(null);
  await expect(service.getPublicCategory('missing')).rejects.toThrow(
    'Category not found',
  );
  await expect(service.getAdminCategory('missing')).rejects.toThrow(
    'Category not found',
  );
  await expect(
    service.updateCategory('missing', { name: 'New' }),
  ).rejects.toThrow('Category not found');
  expect(repository.updateCategory).not.toHaveBeenCalled();
});
it('checks parent identity and slug uniqueness before creating a category', async () => {
  const { service, repository } = fixture();
  expect(
    (
      await service.createCategory({
        name: 'Phones',
        slug: 'phones',
        parentId: 'parent',
      })
    ).data.id,
  ).toBe('category');
  repository.findCategoryBySlug.mockResolvedValue({ id: 'duplicate' });
  await expect(
    service.createCategory({ name: 'Duplicate', slug: 'phones' }),
  ).rejects.toThrow('Category slug already exists');
  expect(repository.createCategory).toHaveBeenCalledTimes(1);
});
it('rejects missing parents and maps a concurrent unique-constraint failure', async () => {
  const { service, repository } = fixture();
  repository.findCategoryIdentityById.mockResolvedValue(null);
  await expect(
    service.createCategory({
      name: 'Phones',
      slug: 'phones',
      parentId: 'missing',
    }),
  ).rejects.toThrow('Parent category not found');
  repository.createCategory.mockRejectedValue(
    new Prisma.PrismaClientKnownRequestError('duplicate', {
      code: 'P2002',
      clientVersion: '7.8.0',
    }),
  );
  await expect(
    service.createCategory({ name: 'Phones', slug: 'phones' }),
  ).rejects.toThrow('Category slug already exists');
});
it('rejects self-parent and descendant-parent cycles before writing', async () => {
  const { service, repository } = fixture();
  await expect(
    service.updateCategory('category', { parentId: 'category' }),
  ).rejects.toThrow('its own parent');
  repository.findDescendantCategoryIds.mockResolvedValue(['descendant']);
  await expect(
    service.updateCategory('category', { parentId: 'descendant' }),
  ).rejects.toThrow('its descendant');
  expect(repository.updateCategory).not.toHaveBeenCalled();
});
it('allows unrelated parents and preserves a category slug when excluding its own ID', async () => {
  const { service, repository } = fixture();
  expect(
    (
      await service.updateCategory('category', {
        parentId: 'parent',
        slug: 'phones',
      })
    ).data.id,
  ).toBe('category');
  expect(repository.findCategoryBySlug).toHaveBeenCalledWith(
    'phones',
    'category',
  );
  expect(
    (
      await service.updateCategory('category', {
        name: 'Renamed',
        parentId: '',
      })
    ).data.id,
  ).toBe('category');
});
it.each([
  { products: 1, children: 0 },
  { products: 0, children: 1 },
])(
  'deactivates referenced categories without deleting them: %j',
  async (_count) => {
    const { service, repository } = fixture();
    repository.findCategoryDeleteInfo.mockResolvedValue({ _count });
    expect(await service.deleteCategory('category')).toMatchObject({
      data: {
        deleted: false,
        deactivated: true,
        category: { status: 'inactive' },
      },
    });
    expect(repository.deleteCategory).not.toHaveBeenCalled();
  },
);
it('deletes unreferenced categories, rejects absent ones and propagates unrelated database failures', async () => {
  const { service, repository } = fixture();
  repository.findCategoryDeleteInfo.mockResolvedValue({
    _count: { products: 0, children: 0 },
  });
  expect(await service.deleteCategory('category')).toEqual({
    data: { deleted: true, deactivated: false, id: 'category' },
  });
  repository.findCategoryDeleteInfo.mockResolvedValue(null);
  await expect(service.deleteCategory('missing')).rejects.toThrow(
    'Category not found',
  );
  const failure = new Error('database offline');
  repository.updateCategory.mockRejectedValue(failure);
  await expect(
    service.updateCategory('category', { name: 'Name' }),
  ).rejects.toBe(failure);
});
