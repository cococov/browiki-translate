"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { ReadingLocale } from "@/lib/locales";
import type { ApiError, AuditEvent, Session, Status, Suggestion, User } from "@/lib/suggestion-api";
import { draftKey, readDraft, saveDraft } from "@/lib/correction-draft";
import { Diff, Failure, request, Verification } from "./suggestion-access";
import "./suggestions.css";

const states: Record<ReadingLocale, Record<Status, string>> = {
  es: {
    pending: "Pendiente", accepted: "Aceptada, pendiente de publicación", rejected: "Rechazada",
    outdated: "Requiere actualización", published: "Publicada",
  },
  en: {
    pending: "Pending", accepted: "Accepted, awaiting publication", rejected: "Rejected",
    outdated: "Update required", published: "Published",
  },
};
const actions: Record<ReadingLocale, Record<string, string>> = {
  es: { ...states.es, submitted: "Enviada", banned: "Baneo", suspended: "Suspensión", unblocked: "Sanción levantada" },
  en: { ...states.en, submitted: "Submitted", banned: "Banned", suspended: "Suspended", unblocked: "Unblocked" },
};

function date(value: string, locale: ReadingLocale) {
  return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

function restriction(value: string, locale: ReadingLocale) {
  if (value === "infinity") return locale === "es" ? "Baneo indefinido" : "Banned indefinitely";
  return (locale === "es" ? "Suspensión hasta " : "Suspended until ") + date(value, locale);
}

type Listing = { items: Suggestion[]; events?: AuditEvent[] };
type Authenticated = { locale: ReadingLocale; user: User; csrf: string; refresh: () => void };

export function SuggestionInbox({ locale }: { locale: ReadingLocale }) {
  const es = locale === "es";
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState<ApiError>();
  const [version, setVersion] = useState(0);
  const [queue, setQueue] = useState(false);
  function refresh() {
    setError(undefined);
    setSession(undefined);
    setVersion(n => n + 1);
  }
  useEffect(() => {
    let active = true;
    request<Session>("session").then(data => {
      if (active) setSession(data);
    }, err => { if (active) setError(err); });
    return () => { active = false; };
  }, [version]);

  const user = session?.user;
  const reviewer = user && !user.blockedUntil && user.role !== "author";
  const mine = es ? "Mis sugerencias" : "My suggestions";
  const review = es ? "Bandeja de revisión" : "Review queue";
  return <div className="suggest-inbox">
    <h1>{queue && reviewer ? review : mine}</h1>
    {error ? <Failure error={error} locale={locale} retry={refresh} /> :
      !session ? <p role="status">{es ? "Cargando…" : "Loading…"}</p> : !user ?
        <div className="suggest-access">
          {new URLSearchParams(location.search).has("authError") && <Failure locale={locale} error={{ error: "unauthorized" }} />}
          <Verification session={session} locale={locale} returnTo={location.pathname} failure={setError} />
        </div> : <>
          <div className="suggest-bar">
            <strong>{user.name}</strong>
            {reviewer && <button className="suggest-link" onClick={() => setQueue(!queue)}>{queue ? mine : review}</button>}
            <button className="suggest-link" onClick={() => request("logout", session.csrf).then(refresh, setError)}>
              {es ? "Cerrar sesión" : "Sign out"}
            </button>
          </div>
          {user.blockedUntil && <p className="suggest-error">{restriction(user.blockedUntil, locale)}</p>}
          <Inbox key={String(queue)} queue={Boolean(queue && reviewer)} locale={locale} user={user} csrf={session.csrf} refresh={refresh} />
        </>}
  </div>;
}

function Inbox({ queue, ...auth }: Authenticated & { queue: boolean }) {
  const { locale, refresh } = auth;
  const es = locale === "es";
  const [path, setPath] = useState(queue ? "queue" : "mine");
  const [listing, setListing] = useState<Listing>();
  const [error, setError] = useState<ApiError>();
  const [open, setOpen] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setListing(undefined);
    request<Listing>(path).then(data => {
      if (active) setListing(data);
    }, err => { if (active) setError(err); });
    return () => { active = false; };
  }, [path, version]);
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => query.set(name, String(value).trim()));
    setPath("queue?" + query);
    reload();
  }
  function reload() {
    setOpen("");
    setError(undefined);
    setVersion(n => n + 1);
  }

  return <>
    {queue && <form className="suggest-filters" onSubmit={filter}>
      <label>{es ? "ID de artículo" : "Article ID"}<input name="articleId" inputMode="numeric" pattern="[1-9][0-9]{0,8}" /></label>
      <label>{es ? "Idioma" : "Language"}<select name="locale">
        <option value="">{es ? "Todos" : "All"}</option><option value="es">Español</option><option value="en">English</option>
      </select></label>
      <label>{es ? "ID de Discord del autor" : "Author Discord ID"}<input name="authorId" inputMode="numeric" /></label>
      <label>{es ? "Estado" : "Status"}<select name="status">
        {Object.entries(states[locale]).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        <option value="all">{es ? "Todos" : "All"}</option>
      </select></label>
      <button className="button button-outline">{es ? "Filtrar" : "Filter"}</button>
    </form>}
    {error ? <Failure error={error} locale={locale} retry={refresh} /> :
      !listing ? <p role="status">{es ? "Cargando…" : "Loading…"}</p> : !listing.items.length ?
        <p>{es ? "No hay sugerencias." : "No suggestions."}</p> :
        listing.items.map(item => <article className="suggest-entry" key={item.id}>
          <button className="suggest-toggle" aria-expanded={open === item.id} onClick={() => setOpen(open === item.id ? "" : item.id)}>
            <span><strong>{item.title}</strong> · {item.sectionLabel || (es ? "Inicio" : "Overview")} · {item.locale.toUpperCase()}
              <small>{date(item.createdAt, locale)} · #{item.articleId} {queue && ` · ${item.authorName} (${item.authorId})`}</small>
              {queue && item.blockedUntil && <small className="suggest-error">{restriction(item.blockedUntil, locale)}</small>}
            </span>
            <strong data-status={item.status}>{states[locale][item.status]}</strong>
          </button>
          {open === item.id && <Proposal {...auth} refresh={reload} item={item} queue={queue} />}
        </article>)}
  </>;
}

type ProposalProps = Authenticated & { item: Suggestion; queue: boolean };

function Proposal({ item, queue, ...auth }: ProposalProps) {
  const { locale, user } = auth;
  const es = locale === "es";
  const [history, setHistory] = useState<Listing>();
  const [error, setError] = useState<ApiError>();
  useEffect(() => {
    if (queue) request<Listing>("history?authorId=" + encodeURIComponent(item.authorId)).then(setHistory, setError);
  }, [queue, item.authorId]);
  function revise() {
    if (readDraft(draftKey(item)) && !confirm(es ? "¿Reemplazar el borrador guardado?" : "Replace your saved draft?")) return;
    const { articleId, locale, section, changes, summary, fingerprint, sourceRevision } = item;
    if (!saveDraft({ articleId, locale, section, changes, summary, fingerprint, sourceRevision, requestId: crypto.randomUUID() })) {
      return setError({ error: "storage" });
    }
    location.assign(item.articlePath + "#resume-edit");
  }
  return <div className="suggest-detail">
    <div className="suggest-bar">
      <a href={item.articlePath} target="_blank" rel="noopener">{es ? "Ver ficha actual" : "View current article"}</a>
      <a href={item.referenceUrl} target="_blank" rel="noopener">{es ? "Original (PT)" : "Source (PT)"} · {item.sourceRevision}</a>
    </div>
    {item.summary && <p>{item.summary}</p>}
    {item.reason && <p><strong>{es ? "Motivo" : "Reason"}</strong> · {item.reason}</p>}
    <h3>{es ? "Texto vigente" : "Current text"}</h3>
    <p>{item.context.map(block => block.text).join(" ") || (es ? "La sección cambió." : "The section changed.")}</p>
    <h3>{es ? "Cambios propuestos" : "Proposed changes"}</h3>
    <p>{item.context.map(block => {
      const change = item.changes.find(change => change.id === block.id);
      return <span key={block.id}>{change ? <Diff change={change} /> : block.text} </span>;
    })}</p>
    {item.changes.filter(change => !item.context.some(block => block.id === change.id)).map(change =>
      <p key={change.id}><Diff change={change} /></p>)}
    {!queue && !user.blockedUntil && ["rejected", "outdated"].includes(item.status) &&
      <button className="button button-primary" onClick={revise}>{es ? "Corregir y reenviar" : "Revise and resubmit"}</button>}
    {error && <Failure error={error} locale={locale} retry={auth.refresh} />}
    {queue && <>
      <details>
        <summary>{es ? "Historial del autor" : "Author history"} · {item.authorName} ({item.authorId})</summary>
        {history && <ul>
          {history.events?.map((event, i) => <li key={i}>
            <strong>{actions[locale][event.action]}</strong> · {date(event.createdAt, locale)} · {event.actorId}
            {event.proposalId && <> · {history.items.find(other => other.id === event.proposalId)?.title} · {event.proposalId}</>}
            {event.until && <> · {restriction(event.until, locale)}</>}
            {event.reason && <p>{event.reason}</p>}
            {event.note && <small>{es ? "Nota interna" : "Private note"} · {event.note}</small>}
          </li>)}
        </ul>}
      </details>
      {user.id === item.authorId ? <p>{es ? "No puedes revisar tu propio envío." : "You cannot review your own submission."}</p> :
        <Moderation {...auth} item={item} />}
    </>}
  </div>;
}

function Moderation({ item, locale, user, csrf, refresh }: Authenticated & { item: Suggestion }) {
  const es = locale === "es";
  const [error, setError] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState("");
  const decision = action === "accepted" || action === "rejected";
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const reason = String(form.get("reason") ?? "").trim();
    const note = String(form.get("note") ?? "").trim();
    const until = action === "suspended" ? new Date(String(form.get("until"))).toISOString() : action === "banned" ? "infinity" : null;
    if (!decision && !confirm([actions[locale][action], item.authorName, item.authorId, until && restriction(until, locale), reason]
      .filter(Boolean).join("\n"))) return;
    setBusy(true);
    try {
      if (decision) await request("decision", csrf, { id: item.id, status: action, reason, note });
      else await request("sanction", csrf, { authorId: item.authorId, proposalId: item.id, until, reason, note });
      refresh();
    } catch (err) {
      setBusy(false);
      setError(err as ApiError);
    }
  }
  if (item.status !== "pending" && user.role !== "admin") return null;
  return <form className="suggest-moderation" onSubmit={apply}>
    <label>{es ? "Acción" : "Action"}
      <select required value={action} onChange={event => setAction(event.target.value)}>
        <option value="">{es ? "Elegir acción" : "Choose action"}</option>
        {item.status === "pending" && <>
          <option value="accepted">{es ? "Aceptar propuesta" : "Accept suggestion"}</option>
          <option value="rejected">{es ? "Rechazar propuesta" : "Reject suggestion"}</option>
        </>}
        {user.role === "admin" && <>
          <option value="suspended">{es ? "Suspender cuenta" : "Suspend account"}</option>
          <option value="banned">{es ? "Banear por tiempo indefinido" : "Ban indefinitely"}</option>
          {item.blockedUntil && <option value="unblocked">{es ? "Levantar sanción" : "Lift restriction"}</option>}
        </>}
      </select>
    </label>
    {action && <fieldset key={action} disabled={busy}>
      {action === "suspended" && <label>{es ? "Hasta (hora local)" : "Until (local time)"}<input name="until" type="datetime-local" required /></label>}
      {action !== "accepted" && <label>
        {decision ? (es ? "Motivo visible para el autor" : "Reason visible to the author") : (es ? "Motivo de la acción" : "Reason for the action")}
        <textarea name="reason" maxLength={1000} required />
      </label>}
      <label>{es ? "Nota interna opcional" : "Optional private note"}<textarea name="note" maxLength={1000} /></label>
      {error ? <Failure error={error} locale={locale} retry={() => {
        if (["conflict", "blocked", "forbidden", "unauthorized", "csrf"].includes(error.error)) location.reload();
        else setError(undefined);
      }} /> : <button className="button button-primary">{es ? "Confirmar" : "Confirm"}</button>}
    </fieldset>}
  </form>;
}
