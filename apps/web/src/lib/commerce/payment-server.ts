import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/auth/api";
import { proxyCommerceRequest } from "./proxy";

export async function isMockPaymentEnabled() {
  try {
    const response = await fetch(`${getApiBaseUrl()}/payments/methods`, { cache: "no-store" });
    return response.ok && (await response.json()).mockEnabled === true;
  } catch {
    return false;
  }
}

export function proxyPaymentMutation(request: Request, path: string) {
  const type = request.headers.get("content-type")?.split(";")[0];
  if (type !== "application/json" || request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ message: "Yêu cầu thanh toán không hợp lệ." }, { status: 403 });
  }
  return proxyCommerceRequest(request, path);
}
