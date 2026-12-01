import { Prisma } from '@e-commerce-platform/database';
import { UserService } from './user.service';
import type { UserRepository } from './user.repository';
import type { AddressService } from '../addresses/address.service';
function fixture() {
  const repository = {
    findUserByEmail: jest.fn().mockResolvedValue(null),
    createUser: jest.fn(),
    createUserWithRole: jest.fn(),
    findCurrentUserById: jest.fn(),
    updateProfile: jest.fn(),
  };
  return {
    service: new UserService(
      repository as unknown as UserRepository,
      {} as AddressService,
    ),
    repository,
  };
}
const input = {
  email: 'buyer@example.test',
  passwordHash: 'never-return-this-hash',
  fullName: 'Buyer',
};
it.each(['createUser', 'createCustomerUser'] as const)(
  '%s rejects duplicate accounts before a write',
  async (method) => {
    const { service, repository } = fixture();
    repository.findUserByEmail.mockResolvedValue({ id: 'existing' });
    await expect(service[method](input)).rejects.toThrow(
      'Email already exists',
    );
    expect(repository.createUser).not.toHaveBeenCalled();
    expect(repository.createUserWithRole).not.toHaveBeenCalled();
  },
);
it('creates customers with the fixed customer role and preserves database conflict semantics', async () => {
  const { service, repository } = fixture();
  repository.createUserWithRole.mockResolvedValue({ id: 'new' });
  await expect(service.createCustomerUser(input)).resolves.toEqual({
    id: 'new',
  });
  expect(repository.createUserWithRole).toHaveBeenCalledWith(input, 'customer');
  const unique = new Prisma.PrismaClientKnownRequestError('duplicate', {
    code: 'P2002',
    clientVersion: '7.8.0',
  });
  repository.createUserWithRole.mockRejectedValue(unique);
  repository.createUser.mockRejectedValue(unique);
  await expect(service.createCustomerUser(input)).rejects.toThrow(
    'Email already exists',
  );
  await expect(service.createUser(input)).rejects.toThrow(
    'Email already exists',
  );
  const failure = new Error('connection interrupted');
  repository.createUserWithRole.mockRejectedValue(failure);
  await expect(service.createCustomerUser(input)).rejects.toBe(failure);
});
it('returns a customer-safe profile with no password, role or token internals', async () => {
  const { service, repository } = fixture();
  repository.findCurrentUserById.mockResolvedValue({
    id: 'u',
    ...input,
    status: 'ACTIVE',
    phone: null,
    avatarUrl: null,
    userRoles: [{ role: { name: 'admin' } }],
  });
  expect(await service.getCurrentUserProfile('u')).toEqual({
    data: {
      id: 'u',
      email: input.email,
      fullName: 'Buyer',
      phone: null,
      avatarUrl: null,
      status: 'active',
    },
  });
});
it.each([null, { status: 'BLOCKED' }, { status: 'INACTIVE' }])(
  'rejects profiles for unavailable users %j',
  async (user) => {
    const { service, repository } = fixture();
    repository.findCurrentUserById.mockResolvedValue(user);
    await expect(service.getCurrentUserProfile('u')).rejects.toThrow(
      'Invalid or expired session',
    );
  },
);
it('rejects empty profile updates and forwards only allowed fields', async () => {
  const { service, repository } = fixture();
  await expect(service.updateProfile('u', {})).rejects.toThrow(
    'No profile fields provided',
  );
  expect(repository.updateProfile).not.toHaveBeenCalled();
  await service.updateProfile('u', {
    fullName: 'Updated',
    roles: ['admin'],
    status: 'ACTIVE',
  } as never);
  expect(repository.updateProfile).toHaveBeenCalledWith('u', {
    fullName: 'Updated',
    phone: undefined,
    avatarUrl: undefined,
  });
});
