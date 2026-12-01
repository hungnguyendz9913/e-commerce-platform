import PaymentSessionClient from "@/components/commerce/payment-session-client";

export const metadata = { title: "Kết quả thanh toán | ShopVN" };

export default async function PaymentResultPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { paymentId, orderId } = await searchParams;
  return (
    <PaymentSessionClient
      key={String(paymentId ?? orderId ?? "")}
      paymentId={typeof paymentId === "string" ? paymentId : undefined}
      orderId={typeof orderId === "string" ? orderId : undefined}
    />
  );
}
