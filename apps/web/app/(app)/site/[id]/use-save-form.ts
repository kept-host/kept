"use client";

/**
 * One explicit save for a group of page fields — the General → Details card
 * and the "How it was made" tab both edit `PATCH /api/sites/:id` through it.
 *
 * Only what changed is sent, checked first against the route's own schema so a
 * field's error sits under the field. The fields repaint from the RESPONSE, not
 * from what was typed (clearing the title hands it back to the page's own
 * `<title>`). A server render that brings new values (a replace re-titled the
 * page, an agent sent a new model) is adopted while the form is clean, never
 * over an edit in progress.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { siteUpdateRequestSchema, type SiteUpdateRequest, type StudioSite } from "@kept/shared";

import { updatePage } from "@/lib/sites/owner-client";

/** How long "Saved." stays before the bar folds away. */
const SAVED_MS = 1800;

export type SavePhase =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; message: string }
  | { kind: "error"; message: string };

type FormValues = Record<string, string | boolean | null>;

export function useSaveForm<V extends FormValues>({
  siteId,
  initial,
  fromSite,
  fieldMessages,
  invalidMessage,
  savedMessage,
}: {
  siteId: string;
  /** The values as the server rendered them. */
  initial: V;
  /** The same fields from the route's response. */
  fromSite: (site: StudioSite) => V;
  /** A field's own sentence for a schema refusal; otherwise the schema's. */
  fieldMessages: Partial<Record<keyof V, string>>;
  /** The bar's sentence when a field is refused before sending. */
  invalidMessage: string;
  /** The bar's sentence after a save, from the fields that changed. */
  savedMessage: (changed: readonly (keyof V)[]) => string;
}) {
  const router = useRouter();
  const [baseline, setBaseline] = useState(initial);
  const [values, setValues] = useState(initial);
  const [phase, setPhase] = useState<SavePhase>({ kind: "idle" });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof V, string>>>({});
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abort = useRef<AbortController | null>(null);

  const fields = Object.keys(initial) as (keyof V)[];
  const changed = fields.filter((field) => values[field] !== baseline[field]);
  const dirty = changed.length > 0;
  const busy = phase.kind === "saving";

  // Adopt a new server render while clean — React's "adjust state on a prop
  // change" pattern, so no effect paints the stale value first.
  const propsKey = JSON.stringify(initial);
  const [seenKey, setSeenKey] = useState(propsKey);
  if (propsKey !== seenKey) {
    setSeenKey(propsKey);
    if (!dirty && !busy) {
      setBaseline(initial);
      setValues(initial);
    }
  }

  useEffect(() => {
    return () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
      abort.current?.abort();
    };
  }, []);

  function edit(next: Partial<V>) {
    setValues((current) => ({ ...current, ...next }));
    setFieldErrors((current) => {
      const rest = { ...current };
      for (const field of Object.keys(next) as (keyof V)[]) delete rest[field];
      return rest;
    });
    if (!busy) setPhase({ kind: "idle" });
  }

  function discard() {
    setValues(baseline);
    setFieldErrors({});
    setPhase({ kind: "idle" });
  }

  async function save() {
    if (!dirty || busy) return;
    const body = Object.fromEntries(changed.map((field) => [field, values[field]])) as SiteUpdateRequest;

    const checked = siteUpdateRequestSchema.safeParse(body);
    if (!checked.success) {
      const errors: Partial<Record<keyof V, string>> = {};
      for (const issue of checked.error.issues) {
        const field = issue.path[0] as keyof V | undefined;
        if (field !== undefined && !errors[field]) errors[field] = fieldMessages[field] ?? issue.message;
      }
      setFieldErrors(errors);
      setPhase({ kind: "error", message: invalidMessage });
      return;
    }

    if (savedTimer.current) clearTimeout(savedTimer.current);
    setPhase({ kind: "saving" });
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const outcome = await updatePage(siteId, body, controller.signal);
    if (controller.signal.aborted) return;

    if (!outcome.ok) {
      setPhase({ kind: "error", message: outcome.error.message });
      return;
    }
    const saved = fromSite(outcome.site);
    setBaseline(saved);
    setValues(saved);
    setFieldErrors({});
    setPhase({ kind: "saved", message: savedMessage(changed) });
    savedTimer.current = setTimeout(() => setPhase({ kind: "idle" }), SAVED_MS);
    router.refresh();
  }

  return {
    values,
    edit,
    discard,
    save,
    phase,
    dirty,
    busy,
    fieldErrors,
    /** The bar shows while there is something to say. */
    showBar: dirty || phase.kind !== "idle",
    /** `data-phase` for the bar. */
    barPhase: phase.kind === "idle" ? (dirty ? "dirty" : "clean") : phase.kind,
  };
}
