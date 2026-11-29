import Link from "next/link";
import {
  AdminEmpty,
  AdminFilterBar,
  AdminInput,
  AdminPageHeader,
  AdminPagination,
  AdminPanel,
  AdminSelect,
  AdminStatusBadge,
  AdminTable,
} from "@/components/admin/admin-ui";
import { buildAdminQuery } from "@/lib/admin/api";
import { getAdminOrdersFromServer } from "@/lib/admin/server";
import { adminStatus, orderStatusMap } from "@/lib/admin/status";
import { formatVnd } from "@/lib/commerce/normalizers";
import { formatCustomerDate } from "@/lib/customer/normalizers";
import { CUSTOMER_PAYMENT_STATUSES } from "@/lib/customer/types";

export const metadata = { title: "Đơn hàng" };

type OrdersSearch = { q?: string; status?: string; paymentStatus?: string; page?: string };

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<OrdersSearch>;
}) {
  const { q, status, paymentStatus, page } = await searchParams;
  const filters = { q, status, paymentStatus };
  const result = await getAdminOrdersFromServer({ ...filters, page: Number(page || 1) });

  return (
    <>
      <AdminPageHeader title="Đơn hàng" />
      <AdminPanel>
        <form action="/admin/orders">
          <AdminFilterBar>
            <AdminInput name="q" placeholder="Tìm theo mã đơn hoặc khách hàng" defaultValue={q} />
            <AdminSelect name="status" aria-label="Trạng thái đơn" defaultValue={status ?? ""}>
              <option value="">Mọi trạng thái đơn</option>
              {Object.entries(orderStatusMap).map(([value, { label }]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </AdminSelect>
            <AdminSelect name="paymentStatus" aria-label="Trạng thái thanh toán" defaultValue={paymentStatus ?? ""}>
              <option value="">Mọi trạng thái thanh toán</option>
              {CUSTOMER_PAYMENT_STATUSES.map((value) => (
                <option key={value} value={value}>{adminStatus.payment(value).label}</option>
              ))}
            </AdminSelect>
            <button type="submit" className="min-h-10 rounded-lg bg-slate-950 px-4 text-sm font-bold text-white">
              Lọc
            </button>
          </AdminFilterBar>
        </form>

        {result.items.length ? (
          <AdminTable columns={["Mã đơn", "Khách hàng", "Tổng cộng", "Trạng thái", "Thanh toán", "Ngày tạo"]}>
            {result.items.map((order) => (
              <tr key={order.id}>
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/orders/${order.id}`}
                    className="font-bold text-blue-700 hover:underline"
                  >
                    {order.orderNumber}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <p>{order.customerName}</p>
                  <p className="text-xs text-slate-500">{order.customerEmail}</p>
                </td>
                <td className="px-4 py-3">{formatVnd(order.totalAmount)}</td>
                <td className="px-4 py-3"><AdminStatusBadge status={adminStatus.order(order.status)} /></td>
                <td className="px-4 py-3"><AdminStatusBadge status={adminStatus.payment(order.paymentStatus)} /></td>
                <td className="px-4 py-3">{formatCustomerDate(order.createdAt)}</td>
              </tr>
            ))}
          </AdminTable>
        ) : (
          <AdminEmpty title="Không có đơn hàng" description="Không tìm thấy đơn hàng phù hợp." />
        )}
        <AdminPagination
          page={result.meta.page}
          totalPages={result.meta.totalPages}
          basePath="/admin/orders"
          search={buildAdminQuery(filters)}
        />
      </AdminPanel>
    </>
  );
}
