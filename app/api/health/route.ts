import { getDb } from "@/lib/db";
import { evaluateHealth } from "@/lib/health";
import pkg from "../../../package.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let databaseOk = false;
  try {
    getDb().prepare("SELECT 1 AS ok").get();
    databaseOk = true;
  } catch {
    databaseOk = false;
  }
  const { httpStatus, payload } = evaluateHealth({
    databaseOk,
    version: pkg.version,
    uptimeSeconds: process.uptime(),
  });
  return Response.json(payload, {
    status: httpStatus,
    headers: { "cache-control": "no-store" },
  });
}
