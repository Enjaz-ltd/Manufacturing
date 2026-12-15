"use client";

import { useEffect } from "react";
import { useSession } from "@/lib/store/session";
import { useUi } from "@/lib/store/ui";

/**
 * Persisted stores skip automatic hydration so the first client render matches
 * the server HTML; they rehydrate from localStorage right after mount.
 */
export function StoreHydrator() {
  useEffect(() => {
    void useSession.persist.rehydrate();
    void useUi.persist.rehydrate();
  }, []);
  return null;
}
