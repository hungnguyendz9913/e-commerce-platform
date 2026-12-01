import { proxyPaymentMutation } from "@/lib/commerce/payment-server";

export async function POST(request: Request, context: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await context.params;
  return proxyPaymentMutation(request, `/payments/mock/${encodeURIComponent(paymentId)}/outcome`);
}
