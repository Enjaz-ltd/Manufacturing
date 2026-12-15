import type { NextRequest } from "next/server";
import { notFound, ok } from "@/lib/mock-api";
import { REFERENCE_KEYS, reference, type ReferenceKey } from "@/lib/mock-data";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/reference/[resource]">) {
  const { resource } = await ctx.params;
  if (!REFERENCE_KEYS.includes(resource as ReferenceKey)) return notFound();
  return ok(reference[resource as ReferenceKey]);
}
