"use client";

import { useEffect, useRef, useState } from "react";
import type { ReadingLocale } from "@/lib/locales";
import type { ApiError, Change, Session } from "@/lib/suggestion-api";
import { difference } from "@/lib/correction-draft";

export async function request<T>(path: string, csrf?: string, body?: object): Promise<T> {
  const result = await fetch(`/api/suggestions/${path}`, {
    cache: "no-store", signal: AbortSignal.timeout(20000),
    ...(csrf === undefined ? {} : {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify(body ?? {}),
    }),
  });
  const data = await result.json();
  if (!result.ok) throw data;
  return data;
}

export function Failure({ error, locale, retry }: { error: ApiError; locale: ReadingLocale; retry?: () => void }) {
  const es = locale === "es";
  const [seconds, setSeconds] = useState(error.retryAfter ?? 0);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  const messages: Record<string, string> = {
    unauthorized: es ? "Vuelve a iniciar sesión." : "Please sign in again.",
    forbidden: es ? "No tienes permiso para esta acción." : "You do not have permission for this action.",
    blocked: es ? "Esta cuenta tiene una sanción activa." : "This account is currently blocked.",
    challenge: es ? "La verificación falló o caducó." : "Verification failed or expired.",
    rate_limit: es ? "Demasiados intentos." : "Too many attempts.",
    conflict: es ? "La versión cambió. Actualiza para compararla." : "The version changed. Refresh to compare.",
    invalid: es ? "Revisa los datos ingresados." : "Please check your input.",
    too_large: es ? "La propuesta es demasiado larga." : "Your suggestion is too long.",
    duplicate: es ? "Ya existe esta propuesta." : "This suggestion already exists.",
    csrf: es ? "Tu sesión caducó." : "Your session expired.",
    storage: es ? "Habilita el almacenamiento de sesión para conservar el borrador." : "Enable session storage to keep the draft.",
    unavailable: es ? "El servicio no está disponible en este momento." : "Service is temporarily unavailable.",
  };
  return <div className="suggest-error" role="alert">
    {messages[error.error] ?? messages.unavailable}{" "}
    {seconds > 0 ? `${es ? "Espera" : "Wait"} ${seconds} s` : retry &&
      <button className="suggest-link" onClick={retry} type="button">{es ? "Reintentar" : "Retry"}</button>}
  </div>;
}

export function Diff({ change }: { change: Change }) {
  const { prefix, removed, added, suffix } = difference(change);
  return <span className="suggest-diff">{prefix}{removed && <del>{removed}</del>}{added && <ins>{added}</ins>}{suffix}</span>;
}

type Challenge = {
  render: (element: HTMLElement, options: object) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window { turnstile?: Challenge }
}

type Props = {
  session: Session;
  locale: ReadingLocale;
  returnTo: string;
  submit?: (token: string) => Promise<void>;
  failure: (error: ApiError) => void;
};

export function Verification({ session, locale, returnTo, submit, failure }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const es = locale === "es";
  const action = submit ? "submit" : "login";
  const { siteKey, csrf } = session;
  useEffect(() => {
    if (!siteKey) return;
    let id: string | undefined;
    let mounted = true;
    function fail() {
      if (mounted) failure({ error: "challenge" });
    }
    const timeout = setTimeout(fail, 18000);
    function render() {
      clearTimeout(timeout);
      if (!mounted) return;
      if (!box.current || !window.turnstile) return fail();
      try {
        id = window.turnstile.render(box.current, {
          sitekey: siteKey, action, language: locale, size: "flexible", retry: "never",
          callback: setToken, "error-callback": fail, "expired-callback": fail, "timeout-callback": fail,
        });
      } catch { fail(); }
    }
    let script: HTMLScriptElement | undefined;
    if (window.turnstile) render();
    else {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload = render;
      script.onerror = fail;
      document.head.append(script);
    }
    return () => {
      mounted = false;
      clearTimeout(timeout);
      if (id) window.turnstile?.remove(id);
      script?.remove();
    };
  }, [siteKey, action, locale, failure]);

  async function verify() {
    setBusy(true);
    try {
      if (submit) await submit(token);
      else {
        const { url } = await request<{ url: string }>("login", csrf, { token, returnTo });
        location.assign(url);
      }
    } catch (error) {
      failure(error as ApiError);
    }
  }

  if (!siteKey) return <Failure locale={locale} error={{ error: "unavailable" }} />;
  return <>
    <div ref={box} />
    <button className="button button-primary" type="button" onClick={verify} disabled={busy || !token}>
      {submit ? (es ? "Confirmar envío" : "Confirm submission") : (es ? "Iniciar sesión con Discord" : "Sign in with Discord")}
    </button>
  </>;
}
