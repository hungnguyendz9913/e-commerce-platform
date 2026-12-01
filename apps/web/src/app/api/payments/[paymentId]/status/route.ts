import { proxyCommerceRequest } from "@/lib/commerce/proxy";

export async function GET(request: Request, context: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await context.params;
  return proxyCommerceRequest(request, `/payments/${encodeURIComponent(paymentId)}/status`);
}
