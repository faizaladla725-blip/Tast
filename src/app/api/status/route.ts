import { NextResponse } from "next/server";
import { connectGet, playbackGet, UpstreamError } from "@/lib/server-api";

// Cek cepat koneksi: GET /api/status. Tidak membuka rahasia apa pun.
export async function GET() {
  const result: Record<string, unknown> = {
    supabase_configured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    jkt48connect_key_set: Boolean(process.env.JKT48CONNECT_API_KEY)
  };
  try {
    await connectGet("/api/theater", 0);
    result.jkt48connect = "ok";
  } catch (e) {
    result.jkt48connect = e instanceof UpstreamError ? (e.code === "BAD_KEY" ? "key_tidak_dikenal" : `error_${e.status}`) : "tidak_terjangkau";
  }
  try {
    const p = await playbackGet();
    // 200 = ada show live, 404 = host diterima tapi belum ada show live, 403 = host ditolak
    result.playback = p.status === 200 ? "ok_live" : p.status === 404 ? "ok_belum_ada_live" : p.status === 403 ? "host_ditolak" : `error_${p.status}`;
  } catch {
    result.playback = "tidak_terjangkau";
  }
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
