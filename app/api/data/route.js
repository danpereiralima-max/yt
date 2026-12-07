import { NextResponse } from "next/server";
import { KEY_VIEW, redis } from "../../../lib/redis.js";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const view = (await redis().get(KEY_VIEW)) || { updatedAt: null, channels: [] };
    return NextResponse.json(view, { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" } });
  } catch (e) {
    return NextResponse.json({ error: e.message, channels: [] }, { status: 500 });
  }
}
