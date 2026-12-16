import { NextResponse } from "next/server";
import { theaterGet, toArray, UpstreamError } from "@/lib/server-api";

export async function GET() {
  try {
    return NextResponse.json(toArray(await theaterGet("/api/theater")));
  } catch (e) {
    const status = e instanceof UpstreamError && e.status === 401 ? 401 : 502;
    const message = e instanceof UpstreamError && e.code === "BAD_KEY"
      ? "API key JKT48Connect tidak dikenal. Buat key baru di api.jkt48connect.app/dashboard/keys."
      : e instanceof Error ? e.message : "Theater API error";
    return NextResponse.json({ error: message }, { status });
  }
}
