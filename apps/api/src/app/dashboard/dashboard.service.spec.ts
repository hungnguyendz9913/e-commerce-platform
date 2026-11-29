import { Test, TestingModule } from '@nestjs/testing';
import { DashboardService } from './dashboard.service';
import { DashboardRepository } from './dashboard.repository';

describe('DashboardService', () => {
  let service: DashboardService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        {
          provide: DashboardRepository,
          useValue: {
            getSummary: jest
              .fn()
              .mockResolvedValue([{ _sum: { totalAmount: null } }, 0, 0, 0]),
            findRecentOrders: jest.fn().mockResolvedValue([]),
            findLowStockCandidates: jest.fn().mockResolvedValue([]),
            findRevenueOrders: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns an empty dashboard when the database has no orders', async () => {
    const { data } = await service.getDashboard();

    expect(data).toMatchObject({
      summary: {
        totalRevenue: 0,
        totalOrders: 0,
        totalCustomers: 0,
        totalProducts: 0,
      },
      recentOrders: [],
      lowStockProducts: [],
    });
    expect(data.revenueByDay).toHaveLength(30);
    expect(data.revenueByMonth).toHaveLength(12);
  });
});
