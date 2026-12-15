import type { APIRoute } from 'astro';
import { ENABLED_LOCALES } from '../../i18n';
import { getStaticPathsForAllEnabledLocales, type ResolvedDoc } from '../../utils/content-loader';
import { MARKDOWN_HEADERS, renderPageMarkdown, siteBase } from '../../utils/llms';

export async function getStaticPaths() {
  const paths = await getStaticPathsForAllEnabledLocales();
  return paths.filter((p) => p.params.slug === undefined && ENABLED_LOCALES.includes(p.params.locale as never));
}

export const GET: APIRoute<ResolvedDoc> = ({ props, site }) => {
  const { entry, locale, slug, relFile } = props;
  const body = renderPageMarkdown({
    title: entry.data.title,
    description: entry.data.description ?? '',
    body: entry.body ?? '',
    relFile,
    slug,
    locale,
    base: siteBase(site),
  });
  return new Response(body, { headers: MARKDOWN_HEADERS });
};
