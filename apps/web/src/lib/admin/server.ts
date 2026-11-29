import { cookies } from "next/headers";
import { getApiBaseUrl } from "@/lib/auth/api";
import { AUTH_ACCESS_COOKIE } from "@/lib/auth/constants";
import { adminFetch, buildAdminQuery } from "./api";
import {
  normalizeAdminCategories,
  normalizeAdminOrderDetail,
  normalizeAdminOrderSummary,
  normalizeAdminProducts,
  normalizePaginatedAdminResult,
} from "./normalizers";
import { AdminApiError, type AdminOrderQuery, type AdminProductQuery } from "./types";

async function fetchAdminFromServer(path: string) {
  const token = (await cookies()).get(AUTH_ACCESS_COOKIE)?.value;
  if (!token) {
    throw new AdminApiError("Vui lòng đăng nhập bằng tài khoản quản trị.", 401);
  }

  return adminFetch<unknown>(`${getApiBaseUrl()}/admin${path}`, {
    headers: { authorization: `Bearer ${token}` },
  });
}

export async function getAdminProductsFromServer(query: AdminProductQuery) {
  return normalizeAdminProducts(
    await fetchAdminFromServer(`/products${buildAdminQuery(query)}`),
  );
}

export async function getAdminCategoriesFromServer() {
  return normalizeAdminCategories(await fetchAdminFromServer("/categories"));
}

export async function getAdminOrdersFromServer(query: AdminOrderQuery) {
  return normalizePaginatedAdminResult(
    await fetchAdminFromServer(`/orders${buildAdminQuery(query)}`),
    normalizeAdminOrderSummary,
  );
}

export async function getAdminOrderFromServer(orderId: string) {
  return normalizeAdminOrderDetail(
    await fetchAdminFromServer(`/orders/${encodeURIComponent(orderId)}`),
  );
}
