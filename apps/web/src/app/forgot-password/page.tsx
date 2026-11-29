import PasswordResetForm from "@/components/auth/password-reset-form";

export const metadata = {
  title: "Quên mật khẩu",
};

export default function ForgotPasswordPage() {
  return <PasswordResetForm mode="request" />;
}
