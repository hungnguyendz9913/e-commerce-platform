import Link from "next/link";
import { notFound } from "next/navigation";
import OrderStatusForm from "@/components/admin/order-status-form";
import {
  AdminPageHeader,
  AdminPanel,
  AdminStatusBadge,
  AdminTable,
} from "@/components/admin/admin-ui";
import { getAdminOrderFromServer } from "@/lib/admin/server";
import { adminStatus } from "@/lib/admin/status";
import { AdminApiError } from "@/lib/admin/types";
import { formatVnd } from "@/lib/commerce/normalizers";
import { formatCustomerDate } from "@/lib/customer/normalizers";

export const metadata = { title: "Chi tiết đơn hàng" };

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  const order = await getAdminOrderFromServer(orderId).catch((error: unknown) => {
    if (error instanceof AdminApiError && [400, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  });

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex text-sm font-bold text-blue-700 hover:underline">
        Quay lại đơn hàng
      </Link>
      <AdminPageHeader title={order.orderNumber} description={formatCustomerDate(order.createdAt)} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid gap-5">
          <AdminPanel>
            <h3 className="p-4 font-bold">Sản phẩm</h3>
            <AdminTable columns={["Tên sản phẩm", "SKU", "Số lượng", "Đơn giá", "Thành tiền"]}>
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">{item.productName}</td>
                  <td className="px-4 py-3">{item.sku}</td>
                  <td className="px-4 py-3">{item.quantity}</td>
                  <td className="px-4 py-3">{formatVnd(item.unitPrice)}</td>
                  <td className="px-4 py-3">{formatVnd(item.totalPrice)}</td>
                </tr>
              ))}
            </AdminTable>
          </AdminPanel>
          <AdminPanel className="p-4">
            <h3 className="font-bold">Giao hàng</h3>
            <dl className="mt-3 grid gap-2 text-sm">
              <Detail label="Khách hàng" value={order.customerName} />
              <Detail label="Email" value={order.customerEmail} />
              <Detail label="Người nhận" value={order.recipientName} />
              <Detail label="Điện thoại" value={order.recipientPhone} />
              <Detail label="Địa chỉ" value={order.shippingAddress} />
            </dl>
          </AdminPanel>
          {order.statusHistory.length ? (
            <AdminPanel className="p-4">
              <h3 className="font-bold">Lịch sử trạng thái</h3>
              <ul className="mt-3 space-y-3 text-sm">
                {order.statusHistory.map((entry) => (
                  <li key={entry.id}>
                    <p className="font-medium">
                      {adminStatus.order(entry.fromStatus).label} → {adminStatus.order(entry.toStatus).label}
                    </p>
                    <p className="text-slate-500">{formatCustomerDate(entry.createdAt)}</p>
                    {entry.note ? <p>{entry.note}</p> : null}
                  </li>
                ))}
              </ul>
            </AdminPanel>
          ) : null}
        </div>
        <div className="grid content-start gap-5">
          <AdminPanel className="grid gap-3 p-4">
            <h3 className="font-bold">Trạng thái đơn hàng</h3>
            <div role="status" aria-label="Trạng thái đơn hàng">
              <AdminStatusBadge status={adminStatus.order(order.status)} />
            </div>
            <OrderStatusForm key={order.status} orderId={order.id} currentStatus={order.status} />
          </AdminPanel>
          <AdminPanel className="grid gap-3 p-4">
            <h3 id="payments" className="font-bold">Thanh toán</h3>
            <div><AdminStatusBadge status={adminStatus.payment(order.paymentStatus)} /></div>
            <dl className="grid gap-2 text-sm">
              <Detail label="Tạm tính" value={formatVnd(order.subtotalAmount)} />
              <Detail label="Giảm giá" value={formatVnd(order.discountAmount)} />
              <Detail label="Phí giao hàng" value={formatVnd(order.shippingFee)} />
              <Detail label="Thuế" value={formatVnd(order.taxAmount)} />
              <Detail label="Tổng cộng" value={formatVnd(order.totalAmount)} />
            </dl>
            {order.payments.map((payment) => (
              <div key={payment.id} className="grid gap-2 border-t border-slate-100 pt-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span>{payment.provider}{payment.attempt ? ` · Lần ${payment.attempt}` : ""}</span>
                  <span>{formatVnd(payment.amount)}</span>
                  <AdminStatusBadge status={adminStatus.payment(payment.status)} />
                </div>
                {payment.externalPaymentId && <p className="break-all text-slate-600">Mã phiên {payment.externalPaymentId}</p>}
                {payment.transactionReferences.map((reference) => (
                  <p key={reference} className="break-all text-slate-600">Mã giao dịch {reference}</p>
                ))}
                {!!payment.history.length && (
                  <ul className="space-y-1 text-slate-600" aria-label="Lịch sử thanh toán">
                    {payment.history.map((entry) => (
                      <li key={entry.id}>
                        {entry.fromStatus ? `${adminStatus.payment(entry.fromStatus).label} → ` : ""}
                        {adminStatus.payment(entry.toStatus).label} · {formatCustomerDate(entry.createdAt)}
                      </li>
                    ))}
                  </ul>
                )}
                {payment.events.filter((event) => event.processingStatus === "IGNORED").map((event) => (
                  <p key={event.id} className="text-slate-600">Sự kiện đã bỏ qua · {adminStatus.payment(event.eventType).label}</p>
                ))}
              </div>
            ))}
          </AdminPanel>
        </div>
      </div>
    </>
  );
}

function Detail({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium">{value || "—"}</dd>
    </div>
  );
}
