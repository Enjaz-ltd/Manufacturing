"use client";

import { useEffect } from "react";
import { useData } from "@/lib/store/data";
import { useSession } from "@/lib/store/session";
import { useUi } from "@/lib/store/ui";

/**
 * Persisted stores skip automatic hydration so the first client render matches
 * the server HTML; they rehydrate from localStorage right after mount.
 * The data store is then seeded from the mock API if it is empty.
 */
export function StoreHydrator() {
  useEffect(() => {
    void useSession.persist.rehydrate();
    void useUi.persist.rehydrate();
    void Promise.resolve(useData.persist.rehydrate()).then(() => {
      const { reference, load } = useData.getState();
      if (reference) useData.setState({ status: "ready" });
      else void load();
    });
  }, []);
  return null;
}
