import PasswordResetForm from "@/components/auth/password-reset-form";

export const metadata = {
  title: "Đặt lại mật khẩu",
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return <PasswordResetForm mode="reset" />;
}
