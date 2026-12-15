import { ok } from "@/lib/mock-api";
import { reference } from "@/lib/mock-data";

/** All reference data in one payload (used by the client store on load/reset). */
export async function GET() {
  return ok(reference);
}
