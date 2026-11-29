"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AdminInput, AdminSelect } from "@/components/admin/admin-ui";
import { updateAdminOrderStatus } from "@/lib/admin/service";
import { orderStatusMap } from "@/lib/admin/status";

export default function OrderStatusForm({
  orderId,
  currentStatus,
}: {
  orderId: string;
  currentStatus: string;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const busy = saving || refreshing;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const status = String(data.get("status") ?? "");
    const note = String(data.get("note") ?? "").trim() || undefined;
    setSaving(true);
    setError("");

    try {
      await updateAdminOrderStatus(orderId, status, note);
      startTransition(() => router.refresh());
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể cập nhật trạng thái.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-3">
      <label className="grid gap-2 text-sm font-medium">
        Trạng thái mới
        <AdminSelect name="status" required defaultValue="" disabled={busy}>
          <option value="" disabled>Chọn trạng thái</option>
          {Object.entries(orderStatusMap).map(([status, { label }]) => (
            <option key={status} value={status} disabled={status === currentStatus}>{label}</option>
          ))}
        </AdminSelect>
      </label>
      <label className="grid gap-2 text-sm font-medium">
        Ghi chú
        <AdminInput name="note" maxLength={500} disabled={busy} />
      </label>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <button type="submit" disabled={busy} className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
        {busy ? "Đang cập nhật..." : "Cập nhật trạng thái"}
      </button>
    </form>
  );
}
