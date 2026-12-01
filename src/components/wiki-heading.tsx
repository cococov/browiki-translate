import { copy, type Locale } from "@/lib/locales";
import { CopyHeadingLink } from "./article-interactions";

export function HeadingLink({ fragment, title, locale }: { fragment: string; title: string; locale: Locale }) {
  const text = copy[locale];
  return <CopyHeadingLink fragment={fragment} heading={title} label={text.copyHeading}
    copied={text.headingCopied} failed={text.headingCopyFailed} />;
}

export function WikiHeading({ as: Heading, id, title, locale, lang }: {
  as: "h1" | "h2" | "h3"; id: string; title: string; locale: Locale; lang?: string;
}) {
  return <Heading id={id} lang={lang}>{title}<HeadingLink fragment={id} title={title} locale={locale} /></Heading>;
}
