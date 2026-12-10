"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { ReadingLocale } from "@/lib/locales";
import { descriptionLines } from "@/lib/item-preview-data";
import { previewCopy } from "@/lib/item-preview-copy";

type Item = { id: number; name: string; description: string[]; descriptionLocale: string | null; hasImage: boolean };
type Target = { element: HTMLElement; id: string; mode: "hover" | "focus" | "tap" };
type RequestEntry = { expires: number; result: Promise<Item | null> };
const requests = new Map<string, RequestEntry>();

function load(url: string) {
  const cached = requests.get(url);
  if (cached && cached.expires > Date.now()) return cached.result;
  const entry: RequestEntry = {
    expires: Infinity,
    result: fetch(url, { signal: AbortSignal.timeout(6000) }).then(async response => {
      if (!response.ok) throw new Error("Item unavailable");
      const item: Item = await response.json();
      entry.expires = Date.now() + 30_000;
      return item;
    }).catch(() => {
      requests.delete(url);
      return null;
    }),
  };
  for (const [key, value] of requests) if (value.expires <= Date.now()) requests.delete(key);
  requests.set(url, entry);
  return entry.result;
}

export function ItemPreviews({ locale, children }: { locale: ReadingLocale; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const active = useRef<Target | null>(null);
  const panelId = useId();
  const [target, setTarget] = useState<Target | null>(null);
  const labels = previewCopy[locale];

  useEffect(() => {
    const scope = root.current!;
    let timer: ReturnType<typeof setTimeout>;
    let touch = false;
    let restoring = false;
    function trigger(node: EventTarget | null) {
      const element = node instanceof Element ? node.closest<HTMLElement>("[data-item-id]") : null;
      return element && scope.contains(element) ? element : null;
    }
    function select(next: Target | null) {
      clearTimeout(timer);
      active.current = next;
      setTarget(next);
    }
    function close(restore = false) {
      const previous = active.current;
      select(null);
      if (restore && previous) {
        restoring = true;
        previous.element.focus({ preventScroll: true });
        restoring = false;
      }
    }
    function open(element: HTMLElement, mode: Target["mode"]) {
      select({ element, id: element.dataset.itemId!, mode });
    }
    function over(event: PointerEvent) {
      if (event.pointerType === "touch" || active.current?.mode === "tap") return;
      const element = trigger(event.target);
      if (!element || element === trigger(event.relatedTarget) || element === active.current?.element) return;
      clearTimeout(timer);
      timer = setTimeout(() => open(element, "hover"), 250);
    }
    function out(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const element = trigger(event.target);
      if (!element || element === trigger(event.relatedTarget)) return;
      clearTimeout(timer);
      if (active.current?.mode === "hover" && !insidePanel(event.relatedTarget)) {
        timer = setTimeout(() => close(), 160);
      }
    }
    function insidePanel(node: EventTarget | null) {
      return node instanceof Node && !!panel.current?.contains(node);
    }
    function focus(event: FocusEvent) {
      const element = trigger(event.target);
      if (!restoring && element?.matches(":focus-visible")) open(element, "focus");
    }
    function blur(event: FocusEvent) {
      if (active.current?.mode === "focus" && !insidePanel(event.relatedTarget) && !trigger(event.relatedTarget)) close();
    }
    function down(event: PointerEvent) {
      touch = event.pointerType === "touch";
      if (!insidePanel(event.target) && !trigger(event.target)) close();
    }
    function click(event: MouseEvent) {
      const element = trigger(event.target);
      if (!element) return;
      const tappedIcon = touch && event.detail > 0 && event.target instanceof Element && event.target.matches(".wiki-item-icon");
      if (element.tagName !== "BUTTON" && !tappedIcon) return;
      event.preventDefault();
      if (active.current?.element === element && active.current.mode === "tap") close();
      else open(element, "tap");
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (active.current) event.preventDefault();
        close(insidePanel(document.activeElement));
      } else if (event.key === "ArrowDown" && panel.current && trigger(event.target) === active.current?.element) {
        event.preventDefault();
        panel.current.focus({ preventScroll: true });
      }
    }
    function panelOver(event: PointerEvent) {
      if (insidePanel(event.target)) clearTimeout(timer);
    }
    function panelOut(event: PointerEvent) {
      if (active.current?.mode === "hover" && insidePanel(event.target) && !insidePanel(event.relatedTarget) &&
          trigger(event.relatedTarget) !== active.current.element && !insidePanel(document.activeElement)) {
        timer = setTimeout(() => close(), 160);
      }
    }

    scope.addEventListener("pointerover", over);
    scope.addEventListener("pointerout", out);
    scope.addEventListener("focusin", focus);
    scope.addEventListener("click", click);
    document.addEventListener("focusout", blur);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointerover", panelOver);
    document.addEventListener("pointerout", panelOut);
    document.addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      scope.removeEventListener("pointerover", over);
      scope.removeEventListener("pointerout", out);
      scope.removeEventListener("focusin", focus);
      scope.removeEventListener("click", click);
      document.removeEventListener("focusout", blur);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerover", panelOver);
      document.removeEventListener("pointerout", panelOut);
      document.removeEventListener("keydown", key);
    };
  }, []);

  useLayoutEffect(() => {
    if (!target || !panel.current) return;
    const box = panel.current;
    const anchor = target.element;
    function position() {
      const rect = anchor.getBoundingClientRect();
      const { width, height } = box.getBoundingClientRect();
      const viewport = document.documentElement;
      const left = Math.max(8, Math.min(rect.left, viewport.clientWidth - width - 8));
      const top = rect.bottom + height + 14 <= viewport.clientHeight ? rect.bottom + 6 : rect.top - height - 6;
      box.style.visibility = rect.bottom <= 0 || rect.top >= viewport.clientHeight ||
        rect.right <= 0 || rect.left >= viewport.clientWidth ? "hidden" : "visible";
      box.style.left = `${left}px`;
      box.style.top = `${Math.max(8, Math.min(top, viewport.clientHeight - height - 8))}px`;
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(box);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    anchor.setAttribute("aria-describedby", panelId);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      anchor.removeAttribute("aria-describedby");
    };
  }, [target, panelId]);

  return <><div className="wiki-item-preview-scope" ref={root}>{children}</div>
    {target && createPortal(
      <div className="wiki-item-preview" id={panelId} ref={panel} tabIndex={-1}
        role="region" aria-label={labels.open}>
        {target.mode === "tap" && <button type="button" className="wiki-item-preview-close" aria-label={labels.close}
          onClick={() => {
            target.element.focus({ preventScroll: true });
            active.current = null;
            setTarget(null);
          }}><X size={16} aria-hidden="true" /></button>}
        <PreviewDetails key={`${target.id}:${locale}`} id={target.id} locale={locale} />
      </div>, document.body)}
  </>;
}

function PreviewDetails({ id, locale }: { id: string; locale: ReadingLocale }) {
  const [item, setItem] = useState<Item | null>();
  const [imageFailed, setImageFailed] = useState(false);
  const url = `/api/items/${id}`;
  useEffect(() => {
    let current = true;
    void load(`${url}?locale=${locale}`).then(result => {
      if (current) setItem(result);
    });
    return () => { current = false; };
  }, [url, locale]);

  if (!item) return <div role="status">{item === undefined ? previewCopy[locale].loading : previewCopy[locale].missing}</div>;
  return <>
    <div className="wiki-item-preview-header" aria-live="polite">
      {item.hasImage && !imageFailed && <img src={`${url}/image?locale=${locale}`} alt="" onError={() => setImageFailed(true)} />}
      <div><strong>{item.name}</strong><small>ID {item.id}</small></div>
    </div>
    <div className="wiki-item-preview-description" lang={item.descriptionLocale ?? undefined}>
      {descriptionLines(item.description).map((line, index) => line === null ? <hr key={index} /> :
        <div key={index}>{line.map((part, segment) => <span key={segment}
          style={part.color ? { color: `color-mix(in srgb, ${part.color} 28%, var(--text))` } : undefined}>{part.text}</span>)}</div>)}
    </div>
  </>;
}
