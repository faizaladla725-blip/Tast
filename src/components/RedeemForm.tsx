"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";

export default function RedeemForm({
  scheduleId,
  onSuccess
}: {
  scheduleId: string;
  onSuccess: (accessToken: string) => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function redeem(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const client = supabaseBrowser();
      const { data: sessionData } = await client.auth.getSession();
      const session = sessionData.session;
      if (!session) {
        setMessage("Login dahulu untuk redeem token.");
        return;
      }
      const { data, error } = await client.rpc("redeem_show_token", {
        p_code: code.trim(),
        p_schedule_id: scheduleId
      });
      if (error) throw error;
      if (data?.success) {
        setMessage(data.message || "Token diterima. Membuka show…");
        onSuccess(session.access_token);
      } else {
        setMessage(data?.message || "Token tidak valid atau sudah digunakan.");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Redeem gagal.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="redeem-form" onSubmit={redeem}>
    <input
      aria-label="Kode redeem show"
      placeholder="Masukkan kode token show"
      value={code}
      onChange={e => setCode(e.target.value)}
      autoComplete="off"
      required
    />
    <button className="primary" disabled={busy || !scheduleId || !code.trim()}>
      {busy ? "Memeriksa…" : "Redeem token"}
    </button>
    {message && <small role="status">{message}</small>}
  </form>;
}