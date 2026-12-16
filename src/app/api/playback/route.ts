import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { playbackGet, pickPlaybackUrl } from "@/lib/server-api";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const accessToken = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    const showId = new URL(request.url).searchParams.get("showId");
    if (!accessToken || !showId) {
      return NextResponse.json({ error: "Login dan show ID diperlukan." }, { status: 401, headers: noStore });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("Supabase belum dikonfigurasi.");

    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } }
    });

    const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
    if (authError || !authData.user) {
      return NextResponse.json({ error: "Sesi login tidak valid." }, { status: 401, headers: noStore });
    }

    const { data: grant, error: grantError } = await supabase
      .from("show_access_grants")
      .select("schedule_id")
      .eq("user_id", authData.user.id)
      .eq("schedule_id", showId)
      .maybeSingle();
    if (grantError) throw grantError;
    if (!grant) {
      return NextResponse.json({ error: "Redeem token diperlukan untuk show ini.", code: "TOKEN_REQUIRED" }, { status: 403, headers: noStore });
    }

    const upstream = await playbackGet();
    if (upstream.status === 404) {
      return NextResponse.json(
        { error: upstream.body?.error || "Show belum live saat ini.", code: "NOT_LIVE" },
        { status: 404, headers: noStore }
      );
    }
    if (upstream.status === 403) {
      return NextResponse.json(
        { error: "Host playback ditolak. Pastikan PLAYBACK_HOST (xvistream.biz.id) terdaftar di server playback.", code: "HOST_REJECTED" },
        { status: 502, headers: noStore }
      );
    }
    if (upstream.status < 200 || upstream.status >= 300) {
      return NextResponse.json({ error: `Playback API error ${upstream.status}.`, code: "UPSTREAM" }, { status: 502, headers: noStore });
    }

    const streamUrl = pickPlaybackUrl(upstream.body);
    if (!streamUrl) {
      return NextResponse.json({ error: "Playback API tidak mengembalikan URL stream.", code: "NO_URL" }, { status: 502, headers: noStore });
    }
    // Hanya URL stream yang diteruskan ke browser, bukan seluruh respons upstream.
    return NextResponse.json({ url: streamUrl }, { headers: noStore });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Playback error" }, { status: 502, headers: noStore });
  }
}
