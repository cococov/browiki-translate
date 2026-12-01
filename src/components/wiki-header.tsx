"use client";

import { ChevronDown, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { findHeadingFragment } from "@/lib/heading-slug";
import { languages, locales, type Locale } from "@/lib/locales";

export function WikiHeader({ children }: { children: ReactNode }) {
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = header.current;
    if (!element) return;
    function compact() {
      element?.toggleAttribute("data-compact", window.scrollY > 18);
    }
    compact();
    window.addEventListener("scroll", compact, { passive: true });
    return () => window.removeEventListener("scroll", compact);
  }, []);
  return <header ref={header} className="site-header">{children}</header>;
}

export function WikiLanguages({ locale, label, paths }: { locale: Locale; label: string; paths: Record<Locale, string> }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [hash, setHash] = useState("");
  const current = languages[locale];
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  return <details className="wiki-language-selector" ref={menu}
    onToggle={event => {
      if (!event.currentTarget.open) return;
      const heading = findHeadingFragment(location.hash)?.closest("h2, h3, h4, h5, h6");
      const id = heading?.id || heading?.querySelector("[id]")?.id;
      setHash(id ? `#${encodeURIComponent(id.replace(/^user-content-/, ""))}` : location.hash);
    }}
    onKeyDown={event => {
      if (event.key !== "Escape" || !event.currentTarget.open) return;
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }}>
    <summary aria-label={`${label} · ${current.label}`}>
      <img src={`/flags/${current.flag}.svg`} width={20} height={14} alt="" />
      <span lang={current.tag}>{current.label}</span>
      <ChevronDown size={14} aria-hidden="true" />
    </summary>
    <nav className="wiki-language-options" aria-label={label}>
      {locales.map(code => {
        const language = languages[code];
        const path = paths[code];
        const href = code === "pt" || path.includes("#") ? path : path + hash;
        return <Link key={code} href={href} lang={language.tag} hrefLang={language.tag}
          aria-current={code === locale ? "true" : undefined}
          onClick={() => { if (menu.current) menu.current.open = false; }}>
          <img src={`/flags/${language.flag}.svg`} width={20} height={14} alt="" />
          <span>{language.label}</span>
          {code === locale && <Check size={14} aria-hidden="true" />}
        </Link>;
      })}
    </nav>
  </details>;
}
