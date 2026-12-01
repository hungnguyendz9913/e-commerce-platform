import { proxyCommerceRequest } from "@/lib/commerce/proxy";

type CustomerOrderRouteContext = {
  params: Promise<{ orderId: string }>;
};

export async function GET(
  request: Request,
  { params }: CustomerOrderRouteContext,
) {
  const { orderId } = await params;
  const query = new URL(request.url).searchParams.toString();
  return proxyCommerceRequest(
    request,
    `/orders/${encodeURIComponent(orderId)}/payment-history?${query}`,
  );
}
