"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { requestPasswordReset, resetPassword } from "@/lib/auth/client";

const inputClass =
  "w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

export default function PasswordResetForm({
  mode,
}: {
  mode: "request" | "reset";
}) {
  const requesting = mode === "request";
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError("");

    try {
      if (requesting) {
        await requestPasswordReset(String(fields.get("email") ?? "").trim());
        setSuccess(
          "Nếu email thuộc một tài khoản đang hoạt động, bạn sẽ nhận được liên kết đặt lại mật khẩu.",
        );
        return;
      }

      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const devQuery = new URLSearchParams(window.location.search);
      const token = fragment.get("token") ?? devQuery.get("token");
      if (!token) {
        setError("Liên kết không hợp lệ. Hãy yêu cầu một liên kết mới.");
        return;
      }

      const password = String(fields.get("password") ?? "");
      const confirmPassword = String(fields.get("confirmPassword") ?? "");
      if (password !== confirmPassword) {
        setError("Mật khẩu xác nhận không khớp.");
        return;
      }
      await resetPassword({ token, password, confirmPassword });
      window.history.replaceState(null, "", window.location.pathname);
      setSuccess(
        "Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.",
      );
    } catch {
      setError(
        requesting
          ? "Không thể gửi yêu cầu. Vui lòng thử lại."
          : "Không thể đặt lại mật khẩu. Hãy kiểm tra liên kết và thử lại.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-950">
          {requesting ? "Quên mật khẩu" : "Đặt lại mật khẩu"}
        </h1>
        {success ? (
          <p role="status" className="text-sm text-slate-700">
            {success}
          </p>
        ) : (
          <form method="post" className="space-y-4" onSubmit={handleSubmit}>
            {requesting ? (
              <label className="block space-y-1 text-sm font-medium">
                <span>Email</span>
                <input
                  className={inputClass}
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={255}
                  required
                />
              </label>
            ) : (
              <>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Mật khẩu mới</span>
                  <input
                    className={inputClass}
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).+"
                    aria-describedby="password-requirements"
                    required
                  />
                </label>
                <p
                  id="password-requirements"
                  className="text-xs text-slate-600"
                >
                  Từ 8 đến 72 ký tự, gồm ít nhất một chữ hoa, một chữ thường và
                  một chữ số.
                </p>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Xác nhận mật khẩu</span>
                  <input
                    className={inputClass}
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                  />
                </label>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={pending}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400"
            >
              {requesting
                ? "Gửi liên kết đặt lại mật khẩu"
                : "Lưu mật khẩu mới"}
            </button>
          </form>
        )}
        <div className="flex flex-wrap gap-x-4 text-sm text-blue-600">
          <Link href="/login" className="hover:underline">
            Quay lại đăng nhập
          </Link>
          {!requesting && !success && (
            <Link href="/forgot-password" className="hover:underline">
              Yêu cầu liên kết mới
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
