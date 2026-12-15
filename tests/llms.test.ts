import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { describe, expect, it } from 'vitest';
import { absolutizeLinks, markdownPath, renderPageMarkdown, sectionSlug } from '../src/utils/llms';

const DOCS_DIR = path.resolve(__dirname, '../src/content/docs');
const BASE = 'https://docs.ppnsys.com';

function mdFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? mdFiles(p) : p.endsWith('.md') ? [p] : [];
  });
}

describe('llms: Markdown endpoints', () => {
  it('maps slugs to .md URLs, with the landing page at index.md', () => {
    expect(markdownPath('guides/blazor-wasm', 'en-us')).toBe('/en-us/guides/blazor-wasm.md');
    expect(markdownPath('', 'vi-vn')).toBe('/vi-vn/index.md');
    expect(markdownPath('guides', 'en-us')).toBe('/en-us/guides.md');
  });

  it('turns relative links into absolute .md URLs and leaves code fences alone', () => {
    const body = [
      'See [Handlers](./application/packet-handlers.md#routing) and [`[Injectable]` attrs](../abstractions/injection.md).',
      '[External](https://example.com/a.md) and [anchor](#local).',
      '```md',
      '[kept](./x.md)',
      '```',
    ].join('\n');
    const out = absolutizeLinks(body, 'guides/index.md', 'en-us', BASE);
    expect(out).toContain(`](${BASE}/en-us/guides/application/packet-handlers.md#routing)`);
    expect(out).toContain(`](${BASE}/en-us/abstractions/injection.md)`);
    expect(out).toContain('](https://example.com/a.md)');
    expect(out).toContain('](#local)');
    expect(out).toContain('[kept](./x.md)');
  });

  it('renders a page with title, description and source URL', () => {
    const md = renderPageMarkdown({
      title: 'T',
      description: 'D.',
      body: 'Body',
      relFile: 'quickstart.md',
      slug: 'quickstart',
      locale: 'en-us',
      base: BASE,
    });
    expect(md.startsWith('# T\n\n> D.\n\nSource: https://docs.ppnsys.com/en-us/quickstart\n\nBody')).toBe(true);
  });

  it('builds URL-safe section slugs', () => {
    expect(sectionSlug('Start Here')).toBe('start-here');
  });
});

describe('llms: descriptions', () => {
  it('no page description is cut off with an ellipsis', () => {
    const cut: string[] = [];
    for (const file of mdFiles(DOCS_DIR)) {
      const desc = matter(fs.readFileSync(file, 'utf8')).data.description;
      if (typeof desc === 'string' && /(\.\.\.|…)\s*$/.test(desc.trim())) {
        cut.push(path.relative(DOCS_DIR, file));
      }
    }
    expect(cut).toEqual([]);
  });
});
