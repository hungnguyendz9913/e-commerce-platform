import Link from "next/link";
import {
  AdminEmpty, AdminPageHeader, AdminPagination, AdminPanel, AdminStatusBadge, AdminTable,
} from "@/components/admin/admin-ui";
import { getAdminOrdersFromServer } from "@/lib/admin/server";
import { adminStatus } from "@/lib/admin/status";
import { formatVnd } from "@/lib/commerce/normalizers";
import { formatCustomerDate } from "@/lib/customer/normalizers";

export const metadata = { title: "Thanh toán admin" };

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page } = await searchParams;
  const result = await getAdminOrdersFromServer({ page: Number(page) || 1 });

  return (
    <>
      <AdminPageHeader title="Thanh toán" />
      <AdminPanel>
        {result.items.length ? (
          <AdminTable columns={["Mã đơn", "Khách hàng", "Tổng cộng", "Thanh toán", "Ngày tạo"]}>
            {result.items.map((order) => (
              <tr key={order.id}>
                <td className="px-4 py-3">
                  <Link href={`/admin/orders/${order.id}#payments`} className="font-bold text-blue-700 hover:underline">
                    {order.orderNumber}
                  </Link>
                </td>
                <td className="px-4 py-3">{order.customerName}</td>
                <td className="px-4 py-3">{formatVnd(order.totalAmount)}</td>
                <td className="px-4 py-3"><AdminStatusBadge status={adminStatus.payment(order.paymentStatus)} /></td>
                <td className="px-4 py-3">{formatCustomerDate(order.createdAt)}</td>
              </tr>
            ))}
          </AdminTable>
        ) : <AdminEmpty title="Chưa có đơn hàng" description="Thanh toán sẽ xuất hiện sau khi khách đặt hàng." />}
        <AdminPagination page={result.meta.page} totalPages={result.meta.totalPages} basePath="/admin/payments" />
      </AdminPanel>
    </>
  );
}
