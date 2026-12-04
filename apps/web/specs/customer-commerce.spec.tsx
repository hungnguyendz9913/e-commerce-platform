import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AddToCartButton from "../src/components/commerce/add-to-cart-button";
import { addCartItem } from "../src/lib/commerce/cart";
import { buildCheckoutPayload, deliveryFormToPayload } from "../src/lib/commerce/checkout";
import {
  formatVnd,
  normalizeCart,
  normalizeCheckoutResult,
  normalizeCheckoutSummary,
} from "../src/lib/commerce/normalizers";
import PaymentResultPage from "../src/app/payment-result/page";
import PaymentSessionClient from "../src/components/commerce/payment-session-client";
import { CHECKOUT_PAYMENT_PROVIDERS } from "../src/lib/commerce/types";

const push = jest.fn();
const refresh = jest.fn();
const router = { push, refresh, replace: jest.fn() };

jest.mock("next/navigation", () => ({
  usePathname: () => "/products/p1",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams("color=blue"),
}));

describe("commerce service mapping", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    global.fetch = jest.fn();
  });

  it("normalizes cart items and totals from backend-shaped data", () => {
    const cart = normalizeCart({
      id: "cart-1",
      items: [
        {
          id: "item-1",
          productId: "product-1",
          quantity: 2,
          unitPriceSnapshot: "100000",
          product: {
            id: "product-1",
            name: "Tai nghe",
            sku: "SKU-1",
            images: [{ imageUrl: "/headphone.png" }],
          },
        },
      ],
    });

    expect(cart.isEmpty).toBe(false);
    expect(cart.items[0]).toMatchObject({
      id: "item-1",
      productId: "product-1",
      quantity: 2,
      totalPrice: 200000,
      product: { name: "Tai nghe", imageUrl: "/headphone.png" },
    });
    expect(cart.totals.total).toBe(200000);
    expect(formatVnd(200000)).toContain("200.000");
  });

  it("maps structured delivery fields to the current DeliveryInfoDto contract", () => {
    expect(
      deliveryFormToPayload({
        recipientName: " Nguyen Van An ",
        recipientPhone: " 0909000000 ",
        addressLine: "12 Nguyen Trai",
        ward: "Phuong 1",
        district: "Quan 5",
        city: "TP.HCM",
        country: "Viet Nam",
      }),
    ).toEqual({
      recipientName: "Nguyen Van An",
      recipientPhone: "0909000000",
      shippingAddress: "12 Nguyen Trai, Phuong 1, Quan 5, TP.HCM, Viet Nam",
    });
  });

  it("uses only backend-supported payment provider values", () => {
    expect(CHECKOUT_PAYMENT_PROVIDERS).toEqual(["COD", "MOCK"]);
    expect(
      buildCheckoutPayload(
        {
          recipientName: "An",
          recipientPhone: "0909",
          addressLine: "12 Nguyen Trai",
          ward: "",
          district: "Quan 5",
          city: "TP.HCM",
          country: "Viet Nam",
        },
        "MOCK",
        " SALE10 ",
      ),
    ).toMatchObject({
      paymentProvider: "MOCK",
      voucherCode: "SALE10",
    });
  });

  it("normalizes checkout summaries and order creation results", () => {
    expect(
      normalizeCheckoutSummary({
        items: [
          {
            productId: "p1",
            productName: "Phone",
            quantity: 1,
            unitPrice: 10,
          },
        ],
        subtotal: 10,
        discount: 1,
        shippingFee: 2,
      }),
    ).toMatchObject({ subtotal: 10, discount: 1, shippingFee: 2, total: 11 });

    expect(
      normalizeCheckoutResult(
        {
          order: { id: "order-1", orderNumber: "ORD-1" },
          payment: { id: "pay-1", status: "PENDING" },
          paymentUrl: "/payment/mock/pay-1",
        },
        "MOCK",
      ),
    ).toMatchObject({
      orderId: "order-1",
      orderNumber: "ORD-1",
      paymentId: "pay-1",
      paymentProvider: "MOCK",
      paymentUrl: "/payment/mock/pay-1",
    });
  });

  it("ignores a success query parameter and loads the status from the backend", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: "pay-1", status: "PENDING", orderPaymentStatus: "PENDING" }),
    });
    const page = await PaymentResultPage({
      searchParams: Promise.resolve({ status: "success", paymentId: "pay-1" }),
    });
    render(page);
    expect(await screen.findByRole("heading", { name: "Đang chờ xác nhận thanh toán" })).toBeTruthy();
    expect(global.fetch).toHaveBeenCalledWith("/api/payments/pay-1/status", expect.anything());
    expect(screen.queryByRole("heading", { name: "Thanh toán thành công" })).toBeNull();
  });

  it("calls cart add API and refreshes cart through the service boundary", async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: "item-1" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: "cart-1", items: [] }),
      });

    await expect(addCartItem("product-1", 2)).resolves.toMatchObject({
      id: "cart-1",
      isEmpty: true,
    });
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      "/api/cart/items",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ productId: "product-1", quantity: 2 }),
      }),
    );
  });
});

describe("add-to-cart entry point", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    global.fetch = jest.fn();
  });

  it("adds an in-stock product without starting another navigation", async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: "item-1" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: "cart-1", items: [] }),
      });

    render(
      <AddToCartButton
        productId="product-1"
        productName="Tai nghe"
        inStock
        stockQuantity={3}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Thêm vào giỏ" }));

    expect(await screen.findByText("Đã thêm Tai nghe vào giỏ hàng.")).toBeTruthy();
    expect(global.fetch).toHaveBeenNthCalledWith(2, "/api/cart", expect.anything());
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("redirects guests to login with a safe redirect target", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ message: "Unauthorized" }),
    });

    render(
      <AddToCartButton
        productId="product-1"
        productName="Tai nghe"
        inStock
        stockQuantity={3}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Thêm vào giỏ" }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/login?redirectTo=%2Fproducts%2Fp1%3Fcolor%3Dblue",
      ),
    );
  });

  it("disables out-of-stock products", () => {
    render(
      <AddToCartButton
        productId="product-1"
        productName="Tai nghe"
        inStock={false}
        stockQuantity={0}
      />,
    );

    expect(screen.getByRole("button", { name: "Thêm vào giỏ" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByText("Sản phẩm đã hết hàng.")).toBeTruthy();
  });
});

describe("payment-result states", () => {
  it.each([
    ["SUCCEEDED", "Thanh toán thành công"],
    ["FAILED", "Thanh toán thất bại"],
    ["CANCELED", "Thanh toán đã hủy"],
    ["PENDING", "Đang chờ xác nhận thanh toán"],
    ["PROCESSING", "Đang xử lý thanh toán"],
    ["EXPIRED", "Thanh toán đã hết hạn"],
  ])("displays the API status %s", async (status, title) => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: "pay-1", status, orderPaymentStatus: status }),
    });
    render(<PaymentSessionClient paymentId="pay-1" />);
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
  });

  it("keeps a failed attempt visible while prioritizing the paid order on reload", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: "pay-1",
        orderId: "order-1",
        orderNumber: "ORD-1",
        orderPaymentStatus: "SUCCEEDED",
        status: "FAILED",
        amount: "50000",
        isLatestAttempt: false,
        orderPaymentPending: false,
        canRetry: false,
        paymentUrl: null,
      }),
    });
    render(<PaymentSessionClient paymentId="pay-1" />);

    expect(await screen.findByRole("heading", { name: "Thanh toán thành công" })).toBeTruthy();
    expect(screen.getByText("Trạng thái lần thanh toán")).toBeTruthy();
    expect(screen.getByText("Thanh toán lỗi")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Thử thanh toán lại" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Tiếp tục thanh toán" })).toBeNull();
  });

  it("polls a historical attempt while a newer one is processing and refreshes on focus", async () => {
    jest.useFakeTimers();
    try {
      const attempt = {
        id: "pay-1",
        orderId: "order-1",
        orderNumber: "ORD-1",
        status: "FAILED",
        amount: "50000",
        isLatestAttempt: false,
        canRetry: false,
        paymentUrl: null,
      };
      const response = (orderPaymentStatus: string, orderPaymentPending: boolean) => ({
        ok: true,
        status: 200,
        json: async () => ({ ...attempt, orderPaymentStatus, orderPaymentPending }),
      });
      global.fetch = jest.fn()
        .mockResolvedValueOnce(response("PROCESSING", true))
        .mockResolvedValueOnce(response("SUCCEEDED", false))
        .mockResolvedValueOnce(response("REFUNDED", false));
      render(<PaymentSessionClient paymentId="pay-1" />);
      await act(async () => undefined);
      expect(screen.getByRole("heading", { name: "Đang xử lý thanh toán" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Thử thanh toán lại" })).toBeNull();
      expect(screen.queryByRole("link", { name: "Tiếp tục thanh toán" })).toBeNull();

      await act(async () => jest.advanceTimersByTimeAsync(1500));
      expect(screen.getByRole("heading", { name: "Thanh toán thành công" })).toBeTruthy();

      await act(async () => { window.dispatchEvent(new Event("focus")); });
      expect(screen.getByRole("heading", { name: "Thanh toán đã hoàn tiền" })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ["EXPIRED", "Thanh toán đã hết hạn"],
    ["CANCELED", "Thanh toán đã hủy"],
  ])("preserves the historical attempt when the order is %s", async (orderPaymentStatus, title) => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: "pay-1",
        orderNumber: "ORD-1",
        orderPaymentStatus,
        status: "FAILED",
        amount: "50000",
        canRetry: false,
      }),
    });
    render(<PaymentSessionClient paymentId="pay-1" />);

    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(screen.getByText("Thanh toán lỗi")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Thử thanh toán lại" })).toBeNull();
  });
});
