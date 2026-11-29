import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import PasswordResetForm from "../src/components/auth/password-reset-form";
import { requestPasswordReset, resetPassword } from "../src/lib/auth/client";

jest.mock("../src/lib/auth/client", () => ({
  requestPasswordReset: jest.fn(),
  resetPassword: jest.fn(),
}));

afterEach(() => {
  jest.resetAllMocks();
  window.history.replaceState(null, "", "/");
});

it("shows the same generic confirmation after submitting the request form", async () => {
  jest.mocked(requestPasswordReset).mockResolvedValue({
    data: { message: "If the account exists, an email will be sent." },
  });
  render(<PasswordResetForm mode="request" />);

  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "customer@example.com" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Gửi liên kết đặt lại mật khẩu" }),
  );

  expect(await screen.findByRole("status")).toBeTruthy();
  expect(requestPasswordReset).toHaveBeenCalledWith("customer@example.com");
});

it("submits the email fragment only in the reset payload and clears it after success", async () => {
  window.history.replaceState(null, "", "/reset-password#token=reset+token");
  jest.mocked(resetPassword).mockResolvedValue({
    data: { message: "Password has been reset." },
  });
  render(<PasswordResetForm mode="reset" />);

  const password = "NewPassword123";
  fireEvent.change(screen.getByLabelText("Mật khẩu mới"), {
    target: { value: password },
  });
  fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu"), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole("button", { name: "Lưu mật khẩu mới" }));

  expect(await screen.findByRole("status")).toBeTruthy();
  expect(resetPassword).toHaveBeenCalledWith({
    token: "reset token",
    password,
    confirmPassword: password,
  });
  expect(window.location.hash).toBe("");
});
