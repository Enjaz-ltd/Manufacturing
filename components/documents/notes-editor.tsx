"use client";

import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";

const tools: { icon: LucideIcon; cmd: string; arg?: string; label: string }[] = [
  { icon: Undo2, cmd: "undo", label: "تراجع" },
  { icon: Redo2, cmd: "redo", label: "إعادة" },
  { icon: Bold, cmd: "bold", label: "غامق" },
  { icon: Italic, cmd: "italic", label: "مائل" },
  { icon: Strikethrough, cmd: "strikeThrough", label: "يتوسطه خط" },
  { icon: Underline, cmd: "underline", label: "تسطير" },
  { icon: AlignRight, cmd: "justifyRight", label: "محاذاة لليمين" },
  { icon: AlignCenter, cmd: "justifyCenter", label: "توسيط" },
  { icon: AlignLeft, cmd: "justifyLeft", label: "محاذاة لليسار" },
  { icon: AlignJustify, cmd: "justifyFull", label: "ضبط" },
  { icon: ListOrdered, cmd: "insertOrderedList", label: "قائمة مرقمة" },
  { icon: List, cmd: "insertUnorderedList", label: "قائمة نقطية" },
  { icon: Link2, cmd: "createLink", label: "رابط" },
  { icon: Quote, cmd: "formatBlock", arg: "blockquote", label: "اقتباس" },
  { icon: Eraser, cmd: "removeFormat", label: "مسح التنسيق" },
];

/**
 * Notes editor with the toolbar from the screenshot ("ملاحظات تُطبع على المستند").
 * Stores simple HTML. Read-only mode renders the HTML.
 */
export function NotesEditor({
  value,
  onChange,
  readOnly,
  label = labels.common.notesPrinted,
  className,
}: {
  value: string;
  onChange?: (html: string) => void;
  readOnly?: boolean;
  label?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value;
  }, [value]);

  const exec = (cmd: string, arg?: string) => {
    if (readOnly) return;
    ref.current?.focus();
    if (cmd === "createLink") {
      const url = window.prompt("https://");
      if (!url) return;
      document.execCommand(cmd, false, url);
    } else {
      document.execCommand(cmd, false, arg);
    }
    onChange?.(ref.current?.innerHTML ?? "");
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="text-xs font-medium text-foreground/80">{label}</div>
      <div className="overflow-hidden rounded-lg border">
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-0.5 border-b px-2 py-1.5">
            {tools.map((t) => (
              <button
                key={t.cmd + (t.arg ?? "")}
                type="button"
                title={t.label}
                aria-label={t.label}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => exec(t.cmd, t.arg)}
                className="inline-flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <t.icon className="size-3.5" />
              </button>
            ))}
          </div>
        )}
        <div
          ref={ref}
          contentEditable={!readOnly}
          suppressContentEditableWarning
          onInput={() => onChange?.(ref.current?.innerHTML ?? "")}
          className={cn(
            "min-h-28 px-3 py-2.5 text-sm outline-none [&_blockquote]:border-s-4 [&_blockquote]:ps-3 [&_blockquote]:text-muted-foreground [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5",
            readOnly && "min-h-12 bg-muted/30",
          )}
        />
      </div>
    </div>
  );
}
