"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Check, Copy, Link2, MapPin } from "lucide-react";

import { findHeadingFragment } from "@/lib/heading-slug";

export function ArticleAnchors() {
  const path = usePathname();
  useEffect(() => {
    let frame = 0;
    function scrollToFragment() {
      const target = findHeadingFragment(location.hash);
      if (target) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
      }
    }
    scrollToFragment();
    window.addEventListener("hashchange", scrollToFragment);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", scrollToFragment);
    };
  }, [path]);
  return null;
}

function useClipboard() {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const reset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(reset.current), []);
  async function copy(value: string) {
    clearTimeout(reset.current);
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    reset.current = setTimeout(() => setStatus("idle"), 1700);
  }
  return { status, copy };
}

export function CopyHeadingLink({ fragment, heading, label, copied, failed }: {
  fragment: string; heading: string; label: string; copied: string; failed: string;
}) {
  const { status, copy } = useClipboard();
  return <button className="wiki-heading-link" type="button" aria-label={`${label}: ${heading}`} title={label}
    onClick={() => {
      const url = new URL(location.href);
      url.hash = encodeURIComponent(fragment);
      void copy(url.href);
    }}>
    {status === "copied" ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
    <span className="wiki-copy-status" role="status">{status === "copied" ? copied : status === "failed" ? failed : ""}</span>
  </button>;
}

export function CopyNavi({ map, x, y, label, copied, failed }: {
  map: string; x: string; y: string; label: string; copied: string; failed: string;
}) {
  const command = `/navi ${map} ${x}/${y}`;
  const { status, copy } = useClipboard();
  return <button className="copy-navi" type="button" onClick={() => void copy(command)}
    aria-label={`${label}: ${command}`} title={command}>
    <MapPin size={14} aria-hidden="true" />
    <span className="navi-destination">{map} {x}, {y}</span>
    {status === "copied" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
    <span className="wiki-copy-status" role="status">{status === "copied" ? copied : status === "failed" ? failed : ""}</span>
  </button>;
}
