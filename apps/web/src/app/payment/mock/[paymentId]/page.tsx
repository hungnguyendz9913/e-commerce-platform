import { notFound } from "next/navigation";
import PaymentSessionClient from "@/components/commerce/payment-session-client";
import { isMockPaymentEnabled } from "@/lib/commerce/payment-server";

export const metadata = { title: "Cổng thanh toán mô phỏng | ShopVN" };

export default async function MockPaymentPage({ params }: { params: Promise<{ paymentId: string }> }) {
  if (!(await isMockPaymentEnabled())) notFound();
  const { paymentId } = await params;
  return <PaymentSessionClient gateway paymentId={paymentId} />;
}
