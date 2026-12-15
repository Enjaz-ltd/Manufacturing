/** Validation helpers shared by master-data entities (code/name rules). Pure. */

export const MD_MSG = {
  required: "هذا الحقل إلزامي",
  codeTaken: "الكود مستخدم مسبقاً",
  nameTaken: "الاسم مستخدم مسبقاً",
  codeFormat: "الكود يقبل الحروف والأرقام و - _ فقط",
  codeLength: "الحد الأقصى 50 حرفاً",
  nameLength: "الحد الأقصى 200 حرف",
  min0: "القيمة يجب أن تكون صفراً أو أكثر",
  integer: "القيمة يجب أن تكون عدداً صحيحاً",
} as const;

// Letters (any script) + digits + - _
export const CODE_RE = /^[\p{L}\p{N}_-]+$/u;

type Named = { id: string; code: string; name: string; organizationId: string };

/** Code: required, ≤ 50, letters/digits/-/_, unique in the organization (case-insensitive). */
export function codeError(code: string, id: string | undefined, orgId: string, others: Named[]): string | undefined {
  const c = code.trim();
  if (!c) return MD_MSG.required;
  if (c.length > 50) return MD_MSG.codeLength;
  if (!CODE_RE.test(c)) return MD_MSG.codeFormat;
  if (others.some((o) => o.id !== id && o.organizationId === orgId && o.code.trim().toLowerCase() === c.toLowerCase())) return MD_MSG.codeTaken;
}

/** Name: required, ≤ 200, unique in the organization. */
export function nameError(name: string, id: string | undefined, orgId: string, others: Named[]): string | undefined {
  const n = name.trim();
  if (!n) return MD_MSG.required;
  if (n.length > 200) return MD_MSG.nameLength;
  if (others.some((o) => o.id !== id && o.organizationId === orgId && o.name.trim() === n)) return MD_MSG.nameTaken;
}

/** ≥ 0 number check (null/NaN = required). */
export function nonNegError(v: number | null | undefined, { integer = false, optional = false } = {}): string | undefined {
  if (v === null || v === undefined || Number.isNaN(v)) return optional ? undefined : MD_MSG.required;
  if (v < 0) return MD_MSG.min0;
  if (integer && !Number.isInteger(v)) return MD_MSG.integer;
}
