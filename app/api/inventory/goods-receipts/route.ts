import { ok } from "@/lib/mock-api";
import { inventory } from "@/lib/mock-data";

export async function GET() {
  return ok(inventory.goodsReceipts);
}
