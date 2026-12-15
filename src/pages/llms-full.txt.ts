import type { APIRoute } from 'astro';
import { getLlmsPages, renderBundle } from '../utils/llms-build';
import { TEXT_HEADERS, siteBase } from '../utils/llms';

export const GET: APIRoute = async ({ site }) => {
  const base = siteBase(site);
  const pages = await getLlmsPages();
  const text = renderBundle(
    pages,
    base,
    'Nalix Documentation (full)',
    'All English pages in navigation order. Each page starts with its title and source URL.'
  );
  return new Response(text, { headers: TEXT_HEADERS });
};
