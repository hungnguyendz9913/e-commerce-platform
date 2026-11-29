import { adminFetch, buildAdminQuery } from "../src/lib/admin/api";
import {
  normalizeAdminCategories,
  normalizeAdminOrderDetail,
  normalizeAdminProduct,
  normalizeAdminProducts,
  normalizeAdminVouchers,
} from "../src/lib/admin/normalizers";
import { adminStatus } from "../src/lib/admin/status";
import { adminMutationSupport } from "../src/lib/admin/service";
import { getAdminOrderFromServer, getAdminOrdersFromServer } from "../src/lib/admin/server";
import { getApiBaseUrl } from "../src/lib/auth/api";
import { requiredRoleForPath } from "../src/lib/auth/access";

const mockCookieGet = jest.fn();

jest.mock("next/headers", () => ({
  cookies: async () => ({ get: mockCookieGet }),
}));

jest.mock("../src/lib/admin/api", () => ({
  ...jest.requireActual("../src/lib/admin/api"),
  adminFetch: jest.fn(),
}));

describe("admin data helpers", () => {
  it("builds admin query strings without unsupported empty values", () => {
    expect(
      buildAdminQuery({
        page: 2,
        q: "áo",
        status: "all",
        approvalStatus: "PENDING",
        empty: "",
      }),
    ).toBe("?page=2&q=%C3%A1o&approvalStatus=PENDING");
  });

  it("normalizes product envelopes and pagination metadata", () => {
    const result = normalizeAdminProducts({
      data: {
        products: [
          {
            id: "p1",
            sku: "SKU-1",
            name: "Áo thun",
            slug: "ao-thun",
            price: "120000",
            status: "ACTIVE",
            approvalStatus: "APPROVED",
            category: { id: "c1", name: "Thời trang" },
            inventoryItem: { stockQuantity: 9, reservedQuantity: 2 },
          },
        ],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });

    expect(result.meta.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      id: "p1",
      sku: "SKU-1",
      categoryName: "Thời trang",
      inventory: { stockQuantity: 9, reservedQuantity: 2, availableQuantity: 7 },
    });
  });

  it("uses the live admin product summary fields for inventory and edit state", () => {
    expect(normalizeAdminProduct({
      id: "product-1",
      status: "inactive",
      approvalStatus: "approved",
      stockQuantity: 6,
      reservedQuantity: 2,
      primaryImage: { imageUrl: "https://images.example.test/product.png" },
    })).toMatchObject({
      status: "INACTIVE",
      approvalStatus: "APPROVED",
      inventory: { stockQuantity: 6, reservedQuantity: 2, availableQuantity: 4 },
      imageUrl: "https://images.example.test/product.png",
    });
  });

  it("normalizes category hierarchy and voucher status", () => {
    expect(
      normalizeAdminCategories({
        data: [
          {
            id: "c1",
            name: "Cha",
            slug: "cha",
            status: "ACTIVE",
            children: [{ id: "c2", name: "Con", slug: "con" }],
          },
        ],
      })[0].children[0].name,
    ).toBe("Con");

    expect(
      normalizeAdminVouchers({
        data: [{ id: "v1", code: "SALE10", discountValue: 10, active: false }],
      }).items[0],
    ).toMatchObject({ code: "SALE10", status: "INACTIVE", active: false });
  });

  it("normalizes orders with snapshot prices, customer, payment, and status history", () => {
    const result = normalizeAdminOrderDetail({
      id: "order-1",
      orderNumber: "ORD-1",
      user: { fullName: "ShopVN Buyer", email: "buyer@example.test" },
      status: "PROCESSING",
      paymentStatus: "PENDING",
      items: [{
        id: "item-1",
        productNameSnapshot: "Locked product snapshot",
        skuSnapshot: "SKU-1",
        quantity: 2,
        unitPriceSnapshot: "45000",
        totalPrice: "90000",
      }],
      totalAmount: "120000",
      statusHistories: [{
        id: "event-1",
        fromStatus: "PENDING",
        toStatus: "PROCESSING",
        note: "Preparing",
      }],
      payments: [{
        id: "payment-1",
        provider: "VNPAY",
        method: "WALLET",
        status: "PENDING",
        amount: "120000",
      }],
    });

    expect(result).toMatchObject({
      orderNumber: "ORD-1",
      customerName: "ShopVN Buyer",
      customerEmail: "buyer@example.test",
      status: "PROCESSING",
      totalAmount: 120000,
      items: [{ productName: "Locked product snapshot", sku: "SKU-1", unitPrice: 45000, totalPrice: 90000 }],
      statusHistory: [{ fromStatus: "PENDING", toStatus: "PROCESSING", note: "Preparing" }],
      payments: [{ provider: "VNPAY", status: "PENDING", amount: 120000 }],
    });
  });

  it("maps known and unknown statuses predictably", () => {
    expect(adminStatus.product("ACTIVE")).toEqual({
      label: "Đang bán",
      tone: "green",
    });
    expect(adminStatus.payment("custom_status")).toEqual({
      label: "custom_status",
      tone: "slate",
    });
  });

  it("documents backend mutation support boundaries", () => {
    expect(adminMutationSupport.products).toBe(true);
    expect(adminMutationSupport.categories).toBe(true);
    expect(adminMutationSupport.vouchers).toBe(true);
    expect(adminMutationSupport.orderStatus).toBe(true);
    expect(adminMutationSupport.customerStatus).toBe(false);
    expect(adminMutationSupport.inventoryStandalone).toBe(false);
  });
});

describe("admin route protection assumptions", () => {
  it("requires admin role for nested admin routes", () => {
    expect(requiredRoleForPath("/admin")).toBe("admin");
    expect(requiredRoleForPath("/admin/products")).toBe("admin");
    expect(requiredRoleForPath("/admin/orders/o1")).toBe("admin");
  });
});


describe("admin order reads from the server", () => {
  beforeEach(() => {
    mockCookieGet.mockReset();
    jest.mocked(adminFetch).mockReset();
  });

  it("uses the configured absolute backend URL and active session for the list and detail", async () => {
    mockCookieGet.mockReturnValue({ value: "fixture-access-token" });
    const data = { id: "order-1", orderNumber: "ORD-1", status: "PROCESSING" };
    jest.mocked(adminFetch)
      .mockResolvedValueOnce({ data: [data], meta: { page: 2, limit: 20, total: 21, totalPages: 2 } })
      .mockResolvedValueOnce(data);

    await expect(getAdminOrdersFromServer({ page: 2, paymentStatus: "PENDING" }))
      .resolves.toMatchObject({ items: [data], meta: { page: 2, totalPages: 2 } });
    await expect(getAdminOrderFromServer("order-1")).resolves.toMatchObject(data);
    const headers = { authorization: "Bearer fixture-access-token" };
    expect(adminFetch).toHaveBeenNthCalledWith(1, `${getApiBaseUrl()}/admin/orders?page=2&paymentStatus=PENDING`, { headers });
    expect(adminFetch).toHaveBeenNthCalledWith(2, `${getApiBaseUrl()}/admin/orders/order-1`, { headers });
  });

  it("rejects a request with no session before contacting the backend", async () => {
    await expect(getAdminOrdersFromServer({})).rejects.toMatchObject({ status: 401 });
    expect(adminFetch).not.toHaveBeenCalled();
  });
});
