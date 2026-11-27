// Health check — used by platform health checks and uptime pings that keep
// free-tier services warm. Served by the portable API router.
export async function GET() {
  return Response.json({
    ok: true,
    service: "noema-ai-api",
    time: new Date().toISOString(),
  });
}
