import { DEFAULT_LOCALE, localizePath, type LocaleCode } from '../i18n';
import { resolveMarkdownHref } from './docs';

const SITE_FALLBACK = 'https://docs.ppnsys.com';

export function siteBase(site: URL | undefined): string {
  return (site?.toString() || SITE_FALLBACK).replace(/\/+$/, '');
}

/** Site-relative URL of the raw Markdown twin of a page (the landing page becomes `/<locale>/index.md`). */
export function markdownPath(slug: string, locale: LocaleCode = DEFAULT_LOCALE): string {
  const html = localizePath(slug, locale);
  return slug === '' ? `${html}/index.md` : `${html}.md`;
}

/** Turns relative `.md` links and asset paths into absolute URLs; links to pages point at their `.md` twin. */
export function absolutizeLinks(body: string, relFile: string, locale: LocaleCode, base: string): string {
  const rewrite = (_m: string, bang: string, label: string, rawHref: string): string => {
    const href = rawHref.trim();
    const [pathPart] = href.split(/[?#]/);
    if (/^(https?:|mailto:|tel:|data:|#)/i.test(href) || !pathPart) {
      return `${bang}[${label}](${rawHref})`;
    }
    const resolved = resolveMarkdownHref(href, relFile, locale);
    if (!/\.md$/i.test(pathPart)) {
      return `${bang}[${label}](${base}${resolved})`;
    }
    const m = /^([^?#]*)(.*)$/.exec(resolved)!;
    const slug = m[1].replace(new RegExp(`^/${locale}/?`), '');
    return `${bang}[${label}](${base}${markdownPath(slug, locale)}${m[2]})`;
  };

  // Leave fenced code blocks untouched.
  return body
    .split(/(^```[\s\S]*?^```)/m)
    .map((chunk, i) => (i % 2 === 1 ? chunk : chunk.replace(/(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(([^)\s]+)\)/g, rewrite)))
    .join('');
}

/** One page as standalone Markdown: title, description and source URL, then the body with absolute links. */
export function renderPageMarkdown(opts: {
  title: string;
  description: string;
  body: string;
  relFile: string;
  slug: string;
  locale: LocaleCode;
  base: string;
}): string {
  const { title, description, body, relFile, slug, locale, base } = opts;
  const lines = [`# ${title}`, ''];
  if (description) lines.push(`> ${description}`, '');
  lines.push(`Source: ${base}${localizePath(slug, locale)}`, '');
  lines.push(absolutizeLinks(body.trim(), relFile, locale, base));
  return lines.join('\n') + '\n';
}

export function sectionSlug(section: string): string {
  return section.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export const MARKDOWN_HEADERS = { 'Content-Type': 'text/markdown; charset=utf-8' } as const;
export const TEXT_HEADERS = { 'Content-Type': 'text/plain; charset=utf-8' } as const;

