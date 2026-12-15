import { labels } from "@/lib/i18n/labels";
import type { Operation } from "@/lib/types/manufacturing";

const L = labels.operations;

/** "18 د" or "—" */
export function Minutes({ value, muted }: { value: number; muted?: boolean }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={muted ? "text-muted-foreground tabular-nums" : "tabular-nums"}>
      {value} <span className="text-muted-foreground">د</span>
    </span>
  );
}

/** Workers cell: blank → "from work center (n)". */
export function WorkersCell({ op, centerWorkers }: { op: Pick<Operation, "workers">; centerWorkers?: number | null }) {
  if (op.workers === null) return <span className="text-xs text-muted-foreground">{L.workersFromCenter(centerWorkers ?? null)}</span>;
  return <span className="tabular-nums">{op.workers}</span>;
}
