import { ok } from "@/lib/mock-api";
import { audit } from "@/lib/mock-data";

/** Seed entries of the unified audit log (history before the demo session). */
export async function GET() {
  return ok(audit);
}
