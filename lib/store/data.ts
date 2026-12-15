"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import { apiGet } from "@/lib/api-client";
import { diffChanges } from "@/lib/audit";
import { CURRENT_YEAR, nowIso } from "@/lib/clock";
import { RATE_FIELDS, type WorkCenterDraft } from "@/lib/engine/work-centers";
import { labels } from "@/lib/i18n/labels";
import { nextDocNumber, type Counters, type DocKind } from "@/lib/numbering";
import type { AuditEntry } from "@/lib/types/common";
import type { WorkCenter } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";
import { useSession } from "./session";

export type LoadStatus = "idle" | "loading" | "ready" | "error";

type NewAudit = Omit<AuditEntry, "id" | "at" | "userId" | "userName" | "role"> & { at?: string };

/**
 * The mock database in the browser.
 * Seeded from the mock API, persisted to localStorage, reset on demand.
 * Module slices are added as each module is built; every mutation goes through
 * an action that logs an audit entry.
 */
export interface DataState {
  status: LoadStatus;
  reference: ReferenceData | null;
  counters: Counters;
  audit: AuditEntry[];
  workCenters: WorkCenter[];

  load: () => Promise<void>;
  reset: () => Promise<void>;
  /** Reserve the next document number of a kind (e.g. MO-2026-000015). */
  nextNumber: (kind: DocKind) => string;
  logAudit: (e: NewAudit) => void;

  // Work centers
  saveWorkCenter: (draft: WorkCenterDraft) => string;
  setWorkCenterActive: (id: string, active: boolean) => void;
  deleteWorkCenter: (id: string) => void;
}

let seq = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function auditEntry(e: NewAudit): AuditEntry {
  const user = useSession.getState().user;
  return { ...e, id: uid("aud"), at: e.at ?? nowIso(), userId: user.id, userName: user.name, role: user.role };
}

const WC_LABELS = labels.workCenters;

export const useData = create<DataState>()(
  persist(
    immer((set, get) => ({
      status: "idle",
      reference: null,
      counters: {},
      audit: [],
      workCenters: [],

      load: async () => {
        if (get().status === "loading") return;
        set((s) => {
          s.status = "loading";
        });
        try {
          const [reference, workCenters, audit] = await Promise.all([
            apiGet<ReferenceData>("reference"),
            apiGet<WorkCenter[]>("manufacturing/work-centers"),
            apiGet<AuditEntry[]>("audit"),
          ]);
          set((s) => {
            s.reference = reference;
            s.workCenters = workCenters;
            s.audit = audit;
            s.counters = {};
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
          s.workCenters = [];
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
        set((s) => {
          s.audit.push(auditEntry(e));
        });
      },

      // ---- Work centers -------------------------------------------------
      saveWorkCenter: (draft) => {
        const now = nowIso();
        const user = useSession.getState().user;
        const clean = { ...draft, code: draft.code.trim(), name: draft.name.trim() };
        if (!draft.id) {
          const id = uid("wc");
          set((s) => {
            s.workCenters.push({ ...clean, id, createdAt: now, createdBy: user.name, updatedAt: now });
            s.audit.push(auditEntry({ entity: "workCenter", entityId: id, action: "create", label: WC_LABELS.audit.create, at: now }));
          });
          return id;
        }
        const before = get().workCenters.find((w) => w.id === draft.id);
        if (!before) return draft.id;
        const after: WorkCenter = { ...before, ...clean, id: before.id, updatedAt: now };
        const changes = diffChanges(before, after, WC_LABELS.fields);
        const changedKeys = (Object.keys(WC_LABELS.fields) as (keyof WorkCenter)[]).filter(
          (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
        );
        const ratesOnly = changedKeys.length > 0 && changedKeys.every((k) => (RATE_FIELDS as readonly string[]).includes(k));
        set((s) => {
          const i = s.workCenters.findIndex((w) => w.id === before.id);
          s.workCenters[i] = after;
          if (changes.length)
            s.audit.push(
              auditEntry({
                entity: "workCenter",
                entityId: before.id,
                action: ratesOnly ? "editRates" : "edit",
                label: ratesOnly ? WC_LABELS.audit.editRates : WC_LABELS.audit.edit,
                changes,
                at: now,
              }),
            );
        });
        return before.id;
      },

      setWorkCenterActive: (id, active) => {
        set((s) => {
          const wc = s.workCenters.find((w) => w.id === id);
          if (!wc || wc.isActive === active) return;
          wc.isActive = active;
          wc.updatedAt = nowIso();
          s.audit.push(
            auditEntry({
              entity: "workCenter",
              entityId: id,
              action: active ? "activate" : "deactivate",
              label: active ? WC_LABELS.audit.activate : WC_LABELS.audit.deactivate,
            }),
          );
        });
      },

      deleteWorkCenter: (id) => {
        set((s) => {
          const wc = s.workCenters.find((w) => w.id === id);
          if (!wc) return;
          s.workCenters = s.workCenters.filter((w) => w.id !== id);
          s.audit.push(auditEntry({ entity: "workCenter", entityId: id, action: "delete", label: WC_LABELS.audit.delete, details: `${wc.code} — ${wc.name}` }));
        });
      },
    })),
    {
      name: "mfg-mock-data",
      version: 2,
      skipHydration: true,
      // Any older shape is dropped; the hydrator then reloads everything from the API.
      migrate: () => ({}) as Partial<DataState>,
      partialize: (s) => ({ reference: s.reference, counters: s.counters, audit: s.audit, workCenters: s.workCenters }),
    },
  ),
);

/** Reference data (null until loaded). */
export const useReference = () => useData((s) => s.reference);
export const useDataStatus = () => useData((s) => s.status);
