import { DEFAULT_LOCALE, localizePath } from '../i18n';
import { getFlatNavigation } from '../config/navigation';
import { getAllResolvedDocsForLocale, type ResolvedDoc } from './content-loader';
import { absolutizeLinks, markdownPath, sectionSlug } from './llms';

export interface LlmsPage {
  title: string;
  description: string;
  section: string;
  slug: string;
  doc: ResolvedDoc;
}

/** Canonical (English) pages in navigation order. */
export async function getLlmsPages(): Promise<LlmsPage[]> {
  const docs = await getAllResolvedDocsForLocale(DEFAULT_LOCALE);
  const bySlug = new Map(docs.map((d) => [d.slug, d]));
  const pages: LlmsPage[] = [];
  for (const item of getFlatNavigation()) {
    const doc = bySlug.get(item.slug);
    if (!doc) continue;
    pages.push({
      title: doc.entry.data.title?.trim() || item.title,
      description: (doc.entry.data.description ?? '').trim(),
      section: item.section,
      slug: item.slug,
      doc,
    });
  }
  return pages;
}

export function groupBySection(pages: LlmsPage[]): Map<string, LlmsPage[]> {
  const groups = new Map<string, LlmsPage[]>();
  for (const p of pages) {
    if (!groups.has(p.section)) groups.set(p.section, []);
    groups.get(p.section)!.push(p);
  }
  return groups;
}

/** The pages of `pages` as one Markdown bundle: each page under its own heading with its source URL. */
export function renderBundle(pages: LlmsPage[], base: string, heading: string, intro: string): string {
  const out = [`# ${heading}`, '', `> ${intro}`, ''];
  for (const p of pages) {
    out.push('---', '', `# ${p.title}`, '');
    if (p.description) out.push(`> ${p.description}`, '');
    out.push(`Source: ${base}${localizePath(p.slug, DEFAULT_LOCALE)}`, '');
    out.push(absolutizeLinks((p.doc.entry.body ?? '').trim(), p.doc.relFile, DEFAULT_LOCALE, base), '');
  }
  return out.join('\n');
}

export function pageLine(p: LlmsPage, base: string): string {
  return `- [${p.title}](${base}${markdownPath(p.slug, DEFAULT_LOCALE)})${p.description ? `: ${p.description}` : ''}`;
}

export { sectionSlug };
