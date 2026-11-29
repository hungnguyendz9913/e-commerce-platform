import { requestPasswordResetWithBackend } from "@/lib/auth/api";
import { errorResponse, jsonResponse } from "@/lib/auth/route-handler";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    return jsonResponse(await requestPasswordResetWithBackend(payload));
  } catch (error) {
    return errorResponse(error, "Không thể gửi yêu cầu đặt lại mật khẩu.");
  }
}
