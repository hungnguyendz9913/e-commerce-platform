import { resetPasswordWithBackend } from "@/lib/auth/api";
import {
  clearSessionCookies,
  errorResponse,
  jsonResponse,
} from "@/lib/auth/route-handler";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const result = await resetPasswordWithBackend(payload);
    return clearSessionCookies(jsonResponse(result));
  } catch (error) {
    return errorResponse(error, "Không thể đặt lại mật khẩu.");
  }
}
