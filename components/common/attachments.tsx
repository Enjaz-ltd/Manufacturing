"use client";

import { Eye, FileText, ImageIcon, Paperclip, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import type { Attachment } from "@/lib/types/common";
import { cn } from "@/lib/utils";
import { Modal } from "./modal";

function sizeText(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Mock upload + preview (files stay in the browser session; nothing is sent anywhere). */
export function Attachments({
  value,
  onChange,
  readOnly,
  userName,
  className,
}: {
  value: Attachment[];
  onChange?: (value: Attachment[]) => void;
  readOnly?: boolean;
  userName?: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [drag, setDrag] = useState(false);

  const addFiles = (files: FileList | null) => {
    if (!files || !onChange) return;
    const added: Attachment[] = [...files].map((f) => ({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: f.name,
      size: f.size,
      type: f.type,
      url: URL.createObjectURL(f),
      uploadedAt: new Date().toISOString(),
      uploadedBy: userName,
    }));
    onChange([...value, ...added]);
  };

  return (
    <div className={cn("space-y-3", className)}>
      {!readOnly && (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            addFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex w-full flex-col items-center gap-1.5 rounded-xl border border-dashed p-5 text-xs text-muted-foreground transition-colors hover:bg-accent/50",
            drag && "border-primary bg-accent",
          )}
        >
          <Upload className="size-5" />
          {labels.common.dropFiles}
          <input ref={inputRef} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        </button>
      )}
      {value.length === 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Paperclip className="size-3.5" />
          {labels.common.none}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {value.map((a) => {
            const isImage = a.type.startsWith("image/");
            return (
              <li key={a.id} className="flex items-center gap-3 px-3 py-2">
                <span className="inline-flex size-8 items-center justify-center rounded-lg bg-muted">
                  {isImage ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm" dir="auto">
                    {a.name}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {sizeText(a.size)} · {formatDateTime(a.uploadedAt)}
                    {a.uploadedBy ? ` · ${a.uploadedBy}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-accent"
                  aria-label={labels.common.preview}
                  onClick={() => setPreview(a)}
                >
                  <Eye className="size-4" />
                </button>
                {!readOnly && onChange && (
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-danger-soft hover:text-danger"
                    aria-label={labels.common.remove}
                    onClick={() => onChange(value.filter((x) => x.id !== a.id))}
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!preview} onOpenChange={(o) => !o && setPreview(null)} title={preview?.name ?? ""} size="lg">
        {preview?.url && preview.type.startsWith("image/") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview.url} alt={preview.name} className="mx-auto max-h-[60vh] rounded-lg" />
        ) : preview?.url && preview.type === "application/pdf" ? (
          <iframe src={preview.url} title={preview.name} className="h-[60vh] w-full rounded-lg border" />
        ) : (
          <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground">
            <FileText className="size-10" />
            {preview?.name}
            <span className="text-xs">{preview ? sizeText(preview.size) : ""}</span>
          </div>
        )}
      </Modal>
    </div>
  );
}
