import type { RoleId } from "@/lib/i18n/labels";

export type Tone = "info" | "success" | "warning" | "danger" | "neutral" | "violet" | "brand";

export interface AuditEntry {
  id: string;
  entity: string; // e.g. "workCenter", "productionOrder"
  entityId: string;
  action: string; // machine key, e.g. "create", "release"
  label: string; // Arabic text shown in the timeline
  at: string; // ISO datetime
  userId: string;
  userName: string;
  role: RoleId;
  details?: string;
  changes?: AuditChange[];
}

export interface AuditChange {
  field: string;
  from?: string | number | null;
  to?: string | number | null;
}

export interface JournalLine {
  account: string; // account number
  accountName?: string;
  debit: number;
  credit: number;
  costCenterId?: string;
  costCenterName?: string;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  number: string; // JE-2026-…
  date: string; // YYYY-MM-DD
  reference: string; // production order number, per §12
  sourceType: string;
  sourceId: string;
  sourceNumber: string;
  lines: JournalLine[];
  isCorrection?: boolean;
}

export interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
  url?: string; // object URL (session only) or /public path
  uploadedAt: string;
  uploadedBy?: string;
}
