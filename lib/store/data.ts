"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import { apiGet } from "@/lib/api-client";
import { CURRENT_YEAR, nowIso } from "@/lib/clock";
import { nextDocNumber, type Counters, type DocKind } from "@/lib/numbering";
import type { AuditEntry } from "@/lib/types/common";
import type { ReferenceData } from "@/lib/types/reference";
import { useSession } from "./session";

export type LoadStatus = "idle" | "loading" | "ready" | "error";

/**
 * The mock database in the browser.
 * Seeded from the mock API, persisted to localStorage, reset on demand.
 * Module slices (work centers, BOMs, orders …) are added to this store as each
 * module is built; every mutation goes through an action that logs an audit entry.
 */
export interface DataState {
  status: LoadStatus;
  reference: ReferenceData | null;
  counters: Counters;
  audit: AuditEntry[];

  load: () => Promise<void>;
  reset: () => Promise<void>;
  /** Reserve the next document number of a kind (e.g. MO-2026-000015). */
  nextNumber: (kind: DocKind) => string;
  logAudit: (e: Omit<AuditEntry, "id" | "at" | "userId" | "userName" | "role"> & { at?: string }) => void;
}

let auditSeq = 0;
const auditId = () => `aud-${Date.now().toString(36)}-${(auditSeq++).toString(36)}`;

export const useData = create<DataState>()(
  persist(
    immer((set, get) => ({
      status: "idle",
      reference: null,
      counters: {},
      audit: [],

      load: async () => {
        if (get().status === "loading") return;
        set((s) => {
          s.status = "loading";
        });
        try {
          const reference = await apiGet<ReferenceData>("reference");
          set((s) => {
            s.reference = reference;
            s.status = "ready";
          });
        } catch {
          set((s) => {
            s.status = "error";
          });
        }
      },

      reset: async () => {
        set((s) => {
          s.reference = null;
          s.counters = {};
          s.audit = [];
          s.status = "idle";
        });
        await get().load();
      },

      nextNumber: (kind) => {
        const r = nextDocNumber(get().counters, kind, CURRENT_YEAR);
        set((s) => {
          s.counters = r.counters;
        });
        return r.number;
      },

      logAudit: (e) => {
        const user = useSession.getState().user;
        set((s) => {
          s.audit.push({ ...e, id: auditId(), at: e.at ?? nowIso(), userId: user.id, userName: user.name, role: user.role });
        });
      },
    })),
    {
      name: "mfg-mock-data",
      version: 1,
      skipHydration: true,
      partialize: (s) => ({ reference: s.reference, counters: s.counters, audit: s.audit }),
    },
  ),
);

/** Reference data (null until loaded). */
export const useReference = () => useData((s) => s.reference);
export const useDataStatus = () => useData((s) => s.status);
