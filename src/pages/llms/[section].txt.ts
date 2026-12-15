import type { APIRoute } from 'astro';
import { getLlmsPages, groupBySection, renderBundle, sectionSlug } from '../../utils/llms-build';
import { TEXT_HEADERS, siteBase } from '../../utils/llms';

export async function getStaticPaths() {
  const groups = groupBySection(await getLlmsPages());
  return [...groups].map(([section, pages]) => ({
    params: { section: sectionSlug(section) },
    props: { section, pages },
  }));
}

export const GET: APIRoute = ({ props, site }) => {
  const { section, pages } = props as { section: string; pages: Awaited<ReturnType<typeof getLlmsPages>> };
  const text = renderBundle(
    pages,
    siteBase(site),
    `Nalix Documentation: ${section}`,
    `The ${section} pages in navigation order. Each page starts with its title and source URL.`
  );
  return new Response(text, { headers: TEXT_HEADERS });
};
