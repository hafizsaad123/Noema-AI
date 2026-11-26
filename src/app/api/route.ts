// Health check — used by platform health checks (Render) and uptime pings
// that keep free-tier services warm.
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "noema-ai-api",
    time: new Date().toISOString(),
  });
}
