import "server-only";
import https from "node:https";

const DEFAULT_BASE = "https://api.jkt48connect.app";
const DEFAULT_PLAYBACK = "https://st.jkt48connect.com/api/v2/stream/playback";
const DEFAULT_HOST = "https://xvistream.biz.id";

export class UpstreamError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function originOf(value: string | undefined, fallback: string) {
  try { return new URL(value || fallback).origin; } catch { return fallback; }
}

/** Host JKT48Connect. Host lama (v2.jkt48connect.*) otomatis dialihkan ke api.jkt48connect.app. */
function connectBase() {
  const configured = process.env.JKT48CONNECT_BASE_URL || DEFAULT_BASE;
  return /v2\.jkt48connect/i.test(configured) ? DEFAULT_BASE : configured;
}

/** GET ke JKT48Connect (jadwal teater, dll). Key dikirim lewat header X-API-Key, hanya dari server. */
export async function connectGet(path: string, revalidate = 60) {
  const apiKey = process.env.JKT48CONNECT_API_KEY;
  if (!apiKey) throw new UpstreamError("JKT48CONNECT_API_KEY belum diatur di environment.", 500, "NO_KEY");
  const response = await fetch(new URL(path, connectBase()), {
    headers: { "X-API-Key": apiKey, Accept: "application/json" },
    next: { revalidate }
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body && typeof body === "object" && (body as any).message) || `JKT48Connect error ${response.status}`;
    throw new UpstreamError(String(message), response.status, response.status === 401 ? "BAD_KEY" : undefined);
  }
  return body;
}
export const theaterGet = connectGet;
export const jkt48Get = connectGet;

/** Ambil array pertama dari respons API (array langsung, atau di dalam data/theater/shows/...). */
export function toArray(body: unknown): any[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    for (const key of ["data", "theater", "theaters", "shows", "results", "items"]) {
      if (Array.isArray(obj[key])) return obj[key] as any[];
    }
    for (const value of Object.values(obj)) if (Array.isArray(value)) return value;
  }
  return [];
}

export type PlaybackResult = { status: number; body: any };

/**
 * Playback stream show. Server playback hanya menerima request yang membawa Origin/Referer
 * host terdaftar (PLAYBACK_HOST); tanpa itu jawabannya 403 "Direct playback stream access is not allowed".
 * Pakai node:https supaya header Origin/Referer pasti terkirim apa adanya.
 */
export function playbackGet(): Promise<PlaybackResult> {
  const endpoint = new URL(process.env.JKT48_PLAYBACK_API_URL || DEFAULT_PLAYBACK);
  const host = originOf(process.env.PLAYBACK_HOST, DEFAULT_HOST);
  return new Promise((resolve, reject) => {
    const req = https.request(endpoint, {
      method: "GET",
      headers: { Accept: "application/json", Origin: host, Referer: `${host}/`, "User-Agent": "BAYZZSTREAM/1.0" },
      timeout: 10000
    }, res => {
      const chunks: Buffer[] = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let body: any = null;
        try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
        resolve({ status: res.statusCode || 0, body });
      });
    });
    req.on("timeout", () => req.destroy(new UpstreamError("Playback API timeout.", 504, "TIMEOUT")));
    req.on("error", reject);
    req.end();
  });
}

/** Cari URL stream (utamakan .m3u8) di respons playback. */
export function pickPlaybackUrl(body: unknown): string {
  const queue: unknown[] = [body];
  const preferred = /^(hls|hlsurl|hls_url|playbackurl|playback_url|streamurl|stream_url|url|master|manifest)$/i;
  let fallback = "";
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== "object") continue;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (typeof value === "string" && /^https?:\/\//i.test(value)) {
        if (/\.m3u8(\?|$)/i.test(value)) return value;
        if (!fallback && preferred.test(key)) fallback = value;
      } else if (value && typeof value === "object") queue.push(value);
    }
  }
  return fallback;
}
