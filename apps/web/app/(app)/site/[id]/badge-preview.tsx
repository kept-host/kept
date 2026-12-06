"use client";

/**
 * The live badge preview on the "How it was made" tab: `renderBadge`'s own
 * markup, so the preview is the badge visitors get.
 *
 * The markup carries a DECLARATIVE shadow root, which `innerHTML` does not
 * parse — so it goes into a shadow root of our own, and each
 * `<template shadowrootmode>` is attached by hand. Our shadow root also keeps
 * the badge's CSS and text out of the screen's document. The badge positions
 * itself `fixed`; the stage's `contain` makes the stage its containing block,
 * so it sits in the stage's corner, not the window's. A minimal badge's
 * `<details>` is opened, as the design shows it.
 */
import { useEffect, useRef } from "react";

export function BadgePreview({ html }: { html: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const root = element.shadowRoot ?? element.attachShadow({ mode: "open" });
    root.innerHTML = html;
    for (const template of root.querySelectorAll<HTMLTemplateElement>("template[shadowrootmode]")) {
      const parent = template.parentElement;
      if (!parent) continue;
      const mode = template.getAttribute("shadowrootmode") === "closed" ? "closed" : "open";
      const shadow = parent.attachShadow({ mode });
      shadow.append(template.content);
      template.remove();
      for (const details of shadow.querySelectorAll("details")) details.open = true;
    }
  }, [html]);

  return (
    <div
      data-testid="badge-preview"
      inert
      className="relative h-[220px] overflow-hidden rounded-[var(--r-md)] border border-border bg-bg [contain:layout_paint]"
    >
      <div ref={host} />
    </div>
  );
}
