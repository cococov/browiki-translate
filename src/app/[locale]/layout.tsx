import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Script from "next/script";
import type { ReactNode } from "react";
import { wikiSite } from "@/lib/catalog";
import { isLocale, languages } from "@/lib/locales";
import "../styles.css";

export const metadata: Metadata = {
  metadataBase: new URL(wikiSite),
  title: { default: "ROLA Tools Wiki", template: "%s | ROLA Tools Wiki" },
};

export default async function LocaleLayout({ children, params }: {
  children: ReactNode; params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <html lang={languages[locale].tag} suppressHydrationWarning>
    <body>
      {children}
      <Script src="/resources.js" />
    </body>
  </html>;
}
