"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { commerceFetch } from "@/lib/commerce/client";
import { getCustomerOrderDetail } from "@/lib/customer/account";
import { formatVnd } from "@/lib/commerce/normalizers";
import { PaymentStatusBadge } from "@/components/customer/status";

type PaymentStatus = {
  id: string;
  orderId: string;
  orderNumber: string;
  orderPaymentStatus: string;
  orderPaymentPending: boolean;
  status: string;
  isLatestAttempt: boolean;
  amount: string;
  paymentUrl: string | null;
  canRetry: boolean;
  expiresAt: string | null;
};

const outcomes = {
  SUCCEEDED: "Mô phỏng thành công",
  FAILED: "Mô phỏng thất bại",
  CANCELED: "Mô phỏng hủy thanh toán",
  EXPIRED: "Mô phỏng hết thời gian",
} as const;

const titles: Record<string, string> = {
  PENDING: "Đang chờ xác nhận thanh toán",
  PROCESSING: "Đang xử lý thanh toán",
  SUCCEEDED: "Thanh toán thành công",
  FAILED: "Thanh toán thất bại",
  CANCELED: "Thanh toán đã hủy",
  EXPIRED: "Thanh toán đã hết hạn",
  REFUNDED: "Thanh toán đã hoàn tiền",
};

const primaryAction = "rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60";
const secondaryAction = "rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60";

type PaymentSessionProps = {
  paymentId?: string;
  orderId?: string;
  gateway?: boolean;
};

export default function PaymentSessionClient(props: PaymentSessionProps) {
  return <PaymentSession key={props.paymentId ?? props.orderId} {...props} />;
}

function PaymentSession({
  paymentId,
  orderId,
  gateway = false,
}: PaymentSessionProps) {
  const router = useRouter();
  const [payment, setPayment] = useState<PaymentStatus>();
  const [codOrder, setCodOrder] = useState<{ id: string; orderNumber: string; status: string }>();
  const [loading, setLoading] = useState(Boolean(paymentId || orderId));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    let active = true;
    let running = false;
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      if (!active || running) return;
      running = true;
      clearTimeout(timer);
      try {
        if (paymentId) {
          const status = await commerceFetch<PaymentStatus>(`/api/payments/${encodeURIComponent(paymentId)}/status`);
          if (!active) return;
          setPayment(status);
          setError("");
          if (status.orderPaymentPending) {
            timer = setTimeout(load, 1500);
          }
        } else if (orderId) {
          const order = await getCustomerOrderDetail(orderId);
          if (!active) return;
          if (order.paymentId) {
            router.replace(`/payment-result?paymentId=${encodeURIComponent(order.paymentId)}`);
          } else {
            setCodOrder(order);
          }
        }
      } catch (error) {
        if (active) {
          setError(error instanceof Error ? error.message : "Không thể tải trạng thái thanh toán.");
          if (paymentId && !(error && typeof error === "object" && "status" in error && [400, 401, 403, 404].includes(Number(error.status)))) {
            timer = setTimeout(load, 3000);
          }
        }
      } finally {
        running = false;
        if (active) setLoading(false);
      }
    }
    function refreshOnVisibility() {
      if (document.visibilityState === "visible") void load();
    }
    function refreshOnRestore(event: PageTransitionEvent) {
      if (event.persisted) void load();
    }

    void load();
    if (paymentId) {
      window.addEventListener("focus", load);
      window.addEventListener("pageshow", refreshOnRestore);
      document.addEventListener("visibilitychange", refreshOnVisibility);
    }
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("pageshow", refreshOnRestore);
      document.removeEventListener("visibilitychange", refreshOnVisibility);
    };
  }, [orderId, paymentId, refreshVersion, router]);

  async function submitOutcome(outcome: keyof typeof outcomes) {
    if (!payment?.paymentUrl || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      await commerceFetch(`/api/payments/mock/${encodeURIComponent(payment.id)}/outcome`, {
        method: "POST",
        body: JSON.stringify({ outcome }),
      });
      router.push(`/payment-result?paymentId=${encodeURIComponent(payment.id)}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể xử lý yêu cầu.");
      setRefreshVersion((version) => version + 1);
    } finally {
      setSubmitting(false);
    }
  }

  async function retry() {
    if (!payment?.canRetry || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const result = await commerceFetch<{ paymentUrl: string }>("/api/payments/create", {
        method: "POST",
        body: JSON.stringify({ orderId: payment.orderId, retryOf: payment.id }),
      });
      router.push(result.paymentUrl);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể tạo lượt thanh toán mới.");
      setRefreshVersion((version) => version + 1);
    } finally {
      setSubmitting(false);
    }
  }

  const status = payment?.orderPaymentStatus;
  const title = gateway ? "Cổng thanh toán mô phỏng"
    : status ? (titles[status] ?? "Kết quả thanh toán")
    : codOrder ? (codOrder.status === "CANCELED" ? "Đơn hàng đã hủy" : "Đặt hàng thành công")
    : loading ? "Đang tải trạng thái thanh toán" : "Kết quả thanh toán";
  const reference = payment?.orderNumber ?? codOrder?.orderNumber;
  const ownedOrderId = payment?.orderId ?? codOrder?.id;

  return (
    <main className="mx-auto grid min-h-[440px] max-w-[760px] place-items-center px-4 py-10 sm:px-6">
      <section className="w-full rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-slate-950" aria-live="polite">{title}</h1>
        {gateway && <p className="mt-3 text-sm text-slate-600">Đây là giao dịch thử nghiệm. Không phát sinh thanh toán thật.</p>}
        {gateway && status && <p className="mt-2 text-sm" role="status">Đơn hàng · {titles[status] ?? status}</p>}
        {codOrder && <p className="mt-3 text-sm text-slate-600">Thanh toán khi nhận hàng (<span>COD</span>).</p>}
        {reference && (
          <dl className="mx-auto mt-6 grid max-w-md gap-2 rounded-lg bg-slate-50 p-4 text-left text-sm">
            <div className="flex justify-between gap-4">
              <dt>Mã đơn</dt>
              <dd className="font-semibold">{reference}</dd>
            </div>
            {payment && (
              <>
                <div className="flex items-center justify-between gap-4">
                  <dt>Trạng thái lần thanh toán</dt>
                  <dd><PaymentStatusBadge status={payment.status} /></dd>
                </div>
                {payment.isLatestAttempt === false && (
                  <div className="flex justify-between gap-4">
                    <dt>Lần thanh toán</dt>
                    <dd>Lần trước</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <dt>Số tiền mô phỏng</dt>
                  <dd className="font-semibold">{formatVnd(Number(payment.amount))}</dd>
                </div>
              </>
            )}
          </dl>
        )}
        {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {gateway && !error && payment?.paymentUrl && Object.entries(outcomes).map(([outcome, label]) => (
            <button
              key={outcome}
              type="button"
              className={outcome === "SUCCEEDED" ? primaryAction : secondaryAction}
              disabled={submitting}
              onClick={() => void submitOutcome(outcome as keyof typeof outcomes)}
            >
              {label}
            </button>
          ))}
          {!gateway && !error && payment?.canRetry && (
            <button type="button" className={primaryAction} disabled={submitting} onClick={() => void retry()}>
              Thử thanh toán lại
            </button>
          )}
          {!gateway && !error && payment?.paymentUrl &&
            <Link href={payment.paymentUrl} className={primaryAction}>Tiếp tục thanh toán</Link>}
          {ownedOrderId && <Link href={`/customer/orders/${ownedOrderId}`} className={secondaryAction}>Xem đơn hàng</Link>}
          {(status === "SUCCEEDED" || codOrder) && <Link href="/products" className={primaryAction}>Tiếp tục mua sắm</Link>}
        </div>
      </section>
    </main>
  );
}
