import { proxyPaymentMutation } from "@/lib/commerce/payment-server";

export function POST(request: Request) {
  return proxyPaymentMutation(request, "/payments/create");
}
