"use client";

/**
 * The page screen's form rows — the design's switch row (label, note, switch at
 * the right) and a labelled field with its note or its error underneath.
 */
import { useId, type ReactNode } from "react";

import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export const FIELD_CLASS = "h-11 rounded-[var(--r-sm)] text-[15px] shadow-none";

export function ToggleRow({
  label,
  note,
  checked,
  disabled,
  onChange,
  testId,
  divided = true,
  children,
}: {
  label: string;
  note: ReactNode;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  testId: string;
  /** The hairline above — every row but a first one. */
  divided?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  const noteId = useId();
  return (
    <div className={cn("flex items-center gap-3", divided && "border-t border-border pt-3")}>
      <span className="flex min-w-0 flex-1 flex-col leading-[1.35]">
        <label htmlFor={id} className="text-[15px] text-text">
          {label}
        </label>
        <span id={noteId} className="text-[13px] text-pretty text-text-secondary">
          {note}
          {children}
        </span>
      </span>
      <Switch
        id={id}
        data-testid={testId}
        checked={checked}
        disabled={disabled}
        aria-describedby={noteId}
        onCheckedChange={onChange}
        className="data-[state=unchecked]:bg-text-muted"
      />
    </div>
  );
}

/** A labelled text field. An error replaces the note: a red dot, the sentence in text colour. */
export function TextField({
  label,
  hint,
  note,
  error,
  children,
}: {
  label: string;
  /** After the label, quieter — "· optional". */
  hint?: string;
  note?: ReactNode;
  error?: string;
  children: (ids: { id: string; describedBy: string; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const noteId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
        {hint ? <span className="font-normal text-text-secondary"> {hint}</span> : null}
      </label>
      {children({ id, describedBy: noteId, invalid: error !== undefined })}
      {error !== undefined ? (
        <FieldError id={noteId} message={error} />
      ) : note ? (
        <p id={noteId} className="text-[13px] text-text-secondary">
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** An error under a field: a red dot, the sentence in text colour. */
export function FieldError({ id, message, className }: { id?: string; message: string; className?: string }) {
  return (
    <p id={id} role="alert" className={cn("flex items-center gap-2 text-[13px] text-text", className)}>
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-danger" />
      {message}
    </p>
  );
}
