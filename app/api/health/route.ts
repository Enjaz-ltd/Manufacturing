import { ok } from "@/lib/mock-api";
import { TODAY } from "@/lib/clock";

export async function GET() {
  return ok({ status: "ok", today: TODAY, mode: "mock" });
}
