"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, PencilLine, Send } from "lucide-react";
import type { ReadingLocale } from "@/lib/locales";
import type { ApiError, Change, Session, Submission } from "@/lib/suggestion-api";
import { difference, draftKey, editText, readDraft, saveDraft, validChanges, type Draft } from "@/lib/correction-draft";
import { Diff, Failure, request, Verification } from "./suggestion-access";
import "./suggestions.css";

type Props = {
  children: ReactNode;
  articleId: number;
  locale: ReadingLocale;
  sourceRevision?: number;
  fingerprint?: string;
  referenceUrl?: string;
};

export function CorrectionEditor({ children, articleId, locale, sourceRevision, fingerprint, referenceUrl }: Props) {
  if (!sourceRevision || !fingerprint || !referenceUrl) return children;
  return <Editor edition={{ articleId, locale, sourceRevision, fingerprint }} referenceUrl={referenceUrl}>
    {children}
  </Editor>;
}

type Edition = Pick<Submission, "articleId" | "locale" | "sourceRevision" | "fingerprint">;
type Mode = "edit" | "preview" | "diff";
type Target = { block: HTMLElement; start?: number; end?: number };

function focusBlock({ block, start, end }: Target, editing: boolean) {
  for (let node = block.parentElement; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement) node.open = true;
  }
  block.scrollIntoView({ block: "center", inline: "nearest" });
  if (!editing) return;
  block.focus({ preventScroll: true });
  const node = block.firstChild;
  if (node?.nodeType === Node.TEXT_NODE && start !== undefined) {
    window.getSelection()?.setBaseAndExtent(node, start, node, end ?? start);
  }
}

function showDiff(block: HTMLElement, change: Change) {
  const { prefix, removed, added, suffix } = difference(change);
  block.replaceChildren(prefix);
  if (removed) block.appendChild(document.createElement("del")).textContent = removed;
  if (added) block.appendChild(document.createElement("ins")).textContent = added;
  block.append(suffix);
}

function Editor({ children, edition, referenceUrl }: { children: ReactNode; edition: Edition; referenceUrl: string }) {
  const { locale } = edition;
  const es = locale === "es";
  const key = draftKey(edition);
  const root = useRef<HTMLDivElement>(null);
  const target = useRef<Target | null>(null);
  const [selection, setSelection] = useState<(Target & { x: number; y: number }) | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [stored, setStored] = useState<Draft | null>(null);
  const [mode, setMode] = useState<Mode>("edit");
  const [sent, setSent] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [loginFailed, setLoginFailed] = useState(false);
  const section = draft?.section;

  function begin(block: HTMLElement, existing?: Draft, selected?: Target) {
    if (draft?.section === Number(block.dataset.section)) {
      if (mode === "edit") focusBlock({ block }, true);
      else {
        target.current = { block };
        setMode("edit");
      }
      return;
    }
    if (!existing && (draft?.changes.length || stored) &&
      !confirm(es ? "¿Descartar el borrador actual?" : "Discard the current draft?")) return;
    const same = existing && existing.fingerprint === edition.fingerprint && existing.sourceRevision === edition.sourceRevision;
    const next = same ? existing : {
      ...edition, section: Number(block.dataset.section), requestId: crypto.randomUUID(),
      changes: [], summary: existing?.summary ?? "", previous: existing?.changes ?? draft?.previous,
    };
    target.current = selected ?? { block };
    setDraft(next);
    setMode("edit");
    setSent(false);
    setSelection(null);
    setStored(null);
  }

  function resume(saved: Draft) {
    const body = root.current!;
    const block = body.querySelector<HTMLElement>(`[data-section="${saved.section}"][data-block="${saved.changes[0]?.id}"]`) ??
      body.querySelector<HTMLElement>(`[data-section="${saved.section}"]`) ?? body.querySelector<HTMLElement>("[data-block]");
    if (block) begin(block, saved);
  }

  useEffect(() => {
    const saved = readDraft(key);
    if (saved && location.hash === "#resume-edit") {
      resume(saved);
      const url = new URL(location.href);
      setLoginFailed(url.searchParams.has("authError"));
      url.searchParams.delete("authError");
      history.replaceState(history.state, "", url.pathname + url.search);
    } else setStored(saved);
  }, [key]);

  useEffect(() => {
    if (draft) setStorageError(!saveDraft(draft));
  }, [draft]);

  useEffect(() => {
    if (draft) return;
    function update() {
      const sel = window.getSelection();
      const range = sel?.rangeCount && !sel.isCollapsed && sel.toString().trim() ? sel.getRangeAt(0) : null;
      const block = range?.startContainer.parentElement?.closest<HTMLElement>("[data-block]");
      if (!range || !block || !root.current?.contains(block)) return setSelection(null);
      const rect = range.getBoundingClientRect();
      setSelection({
        block, start: range.startOffset, end: block.contains(range.endContainer) ? range.endOffset : block.textContent.length,
        x: Math.max(8, Math.min(innerWidth - 210, rect.left)), y: rect.top > 116 ? rect.top - 50 : rect.bottom + 6,
      });
    }
    document.addEventListener("selectionchange", update);
    window.addEventListener("scroll", update, true);
    return () => {
      document.removeEventListener("selectionchange", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [Boolean(draft)]);

  // Only touch text hosts. Re-rendering the article on every keystroke would
  // drop the caret and the browser's undo history. Restore on cancel/unmount.
  useLayoutEffect(() => {
    if (!draft) return;
    const blocks = root.current!.querySelectorAll<HTMLElement>(`[data-section="${section}"]`);
    const originals = new Map<HTMLElement, string>();
    const changes = new Map(draft.changes.map(change => [change.id, change]));
    let first: HTMLElement | undefined;
    function input(event: Event) {
      const block = event.currentTarget as HTMLElement;
      const id = Number(block.dataset.block);
      const value = block.textContent;
      setDraft(current => current && { ...current, changes: editText(current.changes, id, originals.get(block)!, value) });
    }
    for (const block of blocks) {
      originals.set(block, block.textContent);
      const change = changes.get(Number(block.dataset.block));
      if (change) {
        first ??= block;
        if (mode === "diff") showDiff(block, change);
        else block.textContent = change.after;
      }
      if (mode === "edit") {
        block.contentEditable = "plaintext-only";
        block.setAttribute("role", "textbox");
        block.setAttribute("aria-label", block.textContent.slice(0, 100));
        block.addEventListener("input", input);
      }
    }
    const destination = target.current ?? { block: first ?? blocks[0] };
    if (destination.block) focusBlock(destination, mode === "edit");
    target.current = null;
    return () => {
      for (const [block, value] of originals) {
        block.removeEventListener("input", input);
        block.removeAttribute("contenteditable");
        block.removeAttribute("role");
        block.removeAttribute("aria-label");
        block.textContent = value;
      }
    };
  }, [section, mode]);

  function finish(success: boolean) {
    try { sessionStorage.removeItem(key); } catch {}
    setConfirming(false);
    setDraft(null);
    setStored(null);
    setSent(success);
    setLoginFailed(false);
    if (success) root.current?.parentElement?.scrollIntoView();
  }

  return <div className="suggest-editor" data-mode={draft ? mode : undefined}>
    <div className="suggest-bar">
      {!draft ? <>
        {sent && <strong role="status"><Check size={16} /> {es ? "Sugerencia enviada" : "Suggestion submitted"}</strong>}
        <button className="suggest-link" type="button" onClick={() => {
          const block = root.current?.querySelector<HTMLElement>(".wiki-prose [data-block]") ??
            root.current?.querySelector<HTMLElement>("[data-block]");
          if (block) begin(block);
        }}><PencilLine size={15} />{es ? "Editar traducción" : "Edit translation"}</button>
        {stored && <button className="suggest-link" onClick={() => resume(stored)}>{es ? "Retomar borrador" : "Resume draft"}</button>}
        <a href={`/${locale}/suggestions`}>{es ? "Mis sugerencias" : "My suggestions"}</a>
      </> : <>
        {(["edit", "preview", "diff"] as const).map((view, i) => <button className="suggest-link" key={view}
          aria-pressed={mode === view} onClick={() => setMode(view)}>
          {(es ? ["Editar", "Vista previa", "Ver cambios"] : ["Edit", "Preview", "View changes"])[i]}
        </button>)}
        <a className="suggest-reference" href={referenceUrl} hrefLang="pt-BR" target="_blank" rel="noopener">
          {es ? "Original" : "Source"} (PT) <ArrowUpRight size={14} />
        </a>
        <button className="suggest-link" onClick={() => finish(false)}>{es ? "Cancelar" : "Cancel"}</button>
        <button className="button button-primary" disabled={!validChanges(draft.changes)} onClick={() => { setConfirming(true); setLoginFailed(false); }}>
          <Send size={14} />{es ? "Enviar a revisión" : "Submit for review"} ({draft.changes.length})
        </button>
        {loginFailed && <Failure locale={locale} error={{ error: "unauthorized" }} />}
        {storageError && <Failure locale={locale} error={{ error: "storage" }} />}
        {draft.changes.length > 0 && !validChanges(draft.changes) && <span role="alert">{es
          ? "Hasta 50 cambios de 1 a 4000 caracteres." : "Up to 50 changes of 1 to 4000 characters."}</span>}
        {draft.previous?.length ? <details className="suggest-previous" open>
          <summary>{es ? "La edición cambió. Adapta tu borrador al texto vigente." : "The edition changed. Adapt your draft to the current text."}</summary>
          {draft.previous.map(change => <p key={change.id}><Diff change={change} /></p>)}
        </details> : null}
      </>}
    </div>
    {selection && <button className="button button-primary suggest-selection" style={{ left: selection.x, top: selection.y }}
      onPointerDown={event => event.preventDefault()} onClick={() => begin(selection.block, undefined, selection)}>
      {es ? "Sugerir corrección" : "Suggest a correction"}
    </button>}
    <div ref={root} onClickCapture={event => {
      const node = event.target;
      if (!(node instanceof Element)) return;
      if (node.closest("[contenteditable]")) event.preventDefault();
      const edit = node.closest<HTMLElement>("[data-edit]");
      if (!edit) return;
      const block = root.current?.querySelector<HTMLElement>(`[data-section="${edit.dataset.edit}"]`);
      if (block) begin(block);
    }} onKeyDown={event => {
      if (event.key === "Enter" && (event.target as Element).closest("[contenteditable]")) event.preventDefault();
    }}>
      {children}
    </div>
    {confirming && draft && <ConfirmDraft draft={draft} storageError={storageError} setSummary={summary => setDraft({ ...draft, summary })}
      finish={finish} close={() => setConfirming(false)} />}
  </div>;
}

function ConfirmDraft({ draft, storageError, setSummary, finish, close }: {
  draft: Draft; storageError: boolean; setSummary: (value: string) => void; finish: (sent: boolean) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState<ApiError>();
  const { locale, changes, previous, ...submission } = draft;
  const es = locale === "es";
  function load() {
    setError(undefined);
    setSession(undefined);
    request<Session>("session").then(setSession, setError);
  }
  useEffect(() => {
    dialog.current!.showModal();
    load();
  }, []);

  return <dialog ref={dialog} className="suggest-dialog" onCancel={close} aria-labelledby="suggest-dialog-title">
    <h2 id="suggest-dialog-title">{es ? "Enviar a revisión" : "Submit for review"}</h2>
    <p>{es ? "La ficha pública seguirá igual hasta que se aprueben y publiquen los cambios."
      : "The public article stays unchanged until the edits are approved and published."}</p>
    <div className="suggest-comparison">{changes.map(change => <p key={change.id}><Diff change={change} /></p>)}</div>
    <label>{es ? "Resumen opcional" : "Optional summary"}
      <textarea rows={2} maxLength={500} value={draft.summary} onChange={event => setSummary(event.target.value)} />
    </label>
    {error?.edition ? <>
      <Failure locale={locale} error={error} />
      <div className="suggest-comparison">
        {changes.map(change => <p key={change.id}>{error.edition?.blocks.find(block => block.id === change.id)?.text ||
          (es ? "El fragmento cambió de posición." : "This fragment has moved.")}</p>)}
      </div>
      <button className="suggest-link" onClick={() => {
        if (!saveDraft(draft)) return setError({ error: "storage" });
        location.hash = "resume-edit";
        location.reload();
      }}>{es ? "Cargar edición actual" : "Load current edition"}</button>
    </> : error ? <Failure locale={locale} error={error} retry={load} /> :
      !session ? <p role="status">{es ? "Comprobando sesión…" : "Checking session…"}</p> :
      session.user?.blockedUntil ? <Failure locale={locale} error={{ error: "blocked" }} /> :
      !session.user && storageError ? <Failure locale={locale} error={{ error: "storage" }} /> :
        <Verification locale={locale} session={session} returnTo={location.pathname + "#resume-edit"} failure={setError}
          submit={session.user ? async token => {
            await request("submit", session.csrf, { ...submission, locale, changes, token });
            finish(true);
          } : undefined} />}
    <button className="suggest-link" onClick={close}>{es ? "Volver a editar" : "Back to editing"}</button>
  </dialog>;
}
