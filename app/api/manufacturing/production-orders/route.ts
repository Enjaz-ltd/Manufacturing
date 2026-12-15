import { ok } from "@/lib/mock-api";
import { manufacturing } from "@/lib/mock-data";

export async function GET() {
  return ok(manufacturing.productionOrders);
}
