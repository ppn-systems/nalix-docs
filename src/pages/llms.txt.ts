import type { APIRoute } from 'astro';
import { getLlmsPages, groupBySection, pageLine, sectionSlug } from '../utils/llms-build';
import { TEXT_HEADERS, siteBase } from '../utils/llms';

export const GET: APIRoute = async ({ site }) => {
  const base = siteBase(site);
  const pages = await getLlmsPages();
  const groups = groupBySection(pages);

  const lines: string[] = [
    '# Nalix Documentation',
    '',
    '> Enterprise-grade, low-latency binary real-time TCP, UDP, and WebSocket networking framework for .NET 10.',
    '',
    'Every page below links to its raw Markdown (`.md`); the same URL without `.md` is the HTML page. The English pages are canonical; Vietnamese translations live under `/vi-vn/`.',
    '',
    `Everything in one file: [llms-full.txt](${base}/llms-full.txt). Per-section bundles are listed under "Bundles" at the end.`,
    '',
  ];

  for (const [section, items] of groups) {
    lines.push(`## ${section}`, '');
    for (const p of items) lines.push(pageLine(p, base));
    lines.push('');
  }

  lines.push('## Bundles', '');
  lines.push(`- [Full documentation](${base}/llms-full.txt): every page in navigation order`);
  for (const [section, items] of groups) {
    lines.push(`- [${section}](${base}/llms/${sectionSlug(section)}.txt): ${items.length} pages`);
  }
  lines.push('');

  return new Response(lines.join('\n'), { headers: TEXT_HEADERS });
};
