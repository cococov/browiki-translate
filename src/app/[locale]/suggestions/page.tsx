import { notFound } from "next/navigation";
import { WikiShell } from "@/components/wiki-shell";
import { SuggestionInbox } from "@/components/suggestion-inbox";
import { readingLocales } from "@/lib/locales";

export const metadata = { robots: { index: false, follow: false } };

export function generateStaticParams() {
  return readingLocales.map(locale => ({ locale }));
}

export default async function Suggestions({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (locale !== "es" && locale !== "en") notFound();
  return <WikiShell locale={locale}><SuggestionInbox locale={locale} /></WikiShell>;
}
