import { NextResponse } from "next/server";
export async function GET() {
  return NextResponse.json(
    { status: "protected", message: "Redeem a show token, then request /api/playback?showId=..." },
    { status: 403 }
  );
}