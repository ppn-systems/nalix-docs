import { visit } from 'unist-util-visit';
import { DEFAULT_LOCALE, resolveLocaleCode, useTranslations, type LocaleCode } from '../i18n';
import { resolveMarkdownHref } from '../utils/docs';
import { splitCodeForWrapping } from '../utils/code-wrap';
import { parseLayers, parseLinearFlow, prepareDiagram, type FlowStep, type Layer } from './diagrams';

const CALLOUT_DEFAULT_TITLES: Record<string, Record<LocaleCode, string>> = {
  note: { 'en-us': 'Note', 'vi-vn': 'Ghi chú' },
  tip: { 'en-us': 'Tip', 'vi-vn': 'Mẹo' },
  warning: { 'en-us': 'Warning', 'vi-vn': 'Cảnh báo' },
  danger: { 'en-us': 'Caution', 'vi-vn': 'Nguy hiểm' },
  important: { 'en-us': 'Important', 'vi-vn': 'Quan trọng' },
};

const CALLOUT_ICONS: Record<string, string> = {
  note: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 9v5M10 6.5h.01" stroke-linecap="round"/></svg>`,
  tip: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M10 2.5a5.5 5.5 0 0 1 3.5 9.75c-.55.45-.9 1.1-.98 1.8L12.4 15H7.6l-.12-.95c-.08-.7-.43-1.35-.98-1.8A5.5 5.5 0 0 1 10 2.5Z" stroke-linejoin="round"/><path d="M8 17.5h4" stroke-linecap="round"/></svg>`,
  warning: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M10 3.25 17.5 16.5H2.5L10 3.25Z" stroke-linejoin="round"/><path d="M10 8.5v3.75M10 14.5h.01" stroke-linecap="round"/></svg>`,
  danger: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="m7.5 7.5 5 5M12.5 7.5l-5 5" stroke-linecap="round"/></svg>`,
  important: `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 6v4.5M10 13.75h.01" stroke-linecap="round"/></svg>`,
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractFileInfo(filePath: string | undefined): { locale: LocaleCode; relFile: string } {
  if (!filePath) {
    return { locale: DEFAULT_LOCALE, relFile: 'index.md' };
  }
  const normalized = filePath.replace(/\\/g, '/');
  const marker = '/src/content/docs/';
  const idx = normalized.indexOf(marker);
  if (idx === -1) {
    return { locale: DEFAULT_LOCALE, relFile: 'index.md' };
  }
  const after = normalized.slice(idx + marker.length);
  const parts = after.split('/');
  const maybeLocale = resolveLocaleCode(parts[0]);
  if (maybeLocale) {
    return {
      locale: maybeLocale,
      relFile: parts.slice(1).join('/') || 'index.md',
    };
  }
  return {
    locale: DEFAULT_LOCALE,
    relFile: after || 'index.md',
  };
}

function plainText(node: any): string {
  return typeof node.value === 'string' ? node.value : (node.children ?? []).map(plainText).join('');
}

const wrappable = (text: string) => splitCodeForWrapping(text).map(escapeHtml).join('<wbr>');

/** An unbranched chain of steps: numbered cards that wrap with the page width, under the title of their group. */
function renderFlow(steps: FlowStep[]): string {
  const sections: { title?: string; steps: FlowStep[] }[] = [];
  for (const step of steps) {
    if (sections.length === 0 || sections.at(-1)!.title !== step.group) sections.push({ title: step.group, steps: [] });
    sections.at(-1)!.steps.push(step);
  }
  let start = 1;
  const html = sections.map((section) => {
    const items = section.steps
      .map(({ text, via }) => {
        const label = via ? `<span class="nlx-flow__via">${escapeHtml(via)}</span>` : '';
        return `<li>${label}<span class="nlx-flow__text">${wrappable(text)}</span></li>`;
      })
      .join('');
    const title = section.title ? `<p class="nlx-flow__title">${escapeHtml(section.title)}</p>` : '';
    const list = `${title}<ol class="nlx-flow__steps" start="${start}" style="counter-set:flow ${start - 1}">${items}</ol>`;
    start += section.steps.length;
    return title ? `<div class="nlx-flow__group">${list}</div>` : list;
  });
  return `<div class="nlx-flow">${html.join('')}</div>`;
}

/** Layers of an architecture: one row per layer, each box naming the boxes it points to. */
function renderLayers(layers: Layer[]): string {
  const rows = layers
    .map(({ title, nodes, leadsDown }) => {
      const boxes = nodes
        .map(({ text, uses }) => {
          const targets = uses.length ? `<span class="nlx-layers__uses">→ ${uses.map(wrappable).join(', ')}</span>` : '';
          return `<li><span class="nlx-layers__name">${wrappable(text)}</span>${targets}</li>`;
        })
        .join('');
      return `<div class="nlx-layers__row"><p class="nlx-layers__title">${escapeHtml(title)}</p><ul>${boxes}</ul></div>${leadsDown ? '<div class="nlx-layers__down" aria-hidden="true">↓</div>' : ''}`;
    })
    .join('');
  return `<div class="nlx-layers">${rows}</div>`;
}

function renderDiagram(source: string, locale: LocaleCode): string {
  const steps = parseLinearFlow(source);
  if (steps) return renderFlow(steps);
  const layers = parseLayers(source);
  if (layers) return renderLayers(layers);
  const t = useTranslations(locale);
  return `<div class="nlx-mermaid-card"><button type="button" class="nlx-diagram-zoom" aria-label="${t('diagram.enlarge')}" title="${t('diagram.enlarge')}" data-close="${t('diagram.close')}" hidden><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button><pre class="nlx-diagram">${escapeHtml(prepareDiagram(source))}</pre></div>`;
}

/**
 * `::bar-chart{column="3" better="lower" highlight="nalix"}` draws one column (counted from 1) of the table
 * that follows it, best value first. The table stays the only place where the numbers are written.
 */
function renderBarChart(attributes: Record<string, string>, table: any, locale: LocaleCode): string {
  const column = Number(attributes.column) - 1;
  const lower = attributes.better === 'lower';
  const [header, ...body] = table.children;
  const rows = body
    .map((row: any) => {
      const text = plainText(row.children[column]).replace(/\s*\(.*\)$/, '').trim();
      return { label: plainText(row.children[0]).trim(), text, value: Number(text.replace(/,/g, '')) };
    })
    .sort((a: any, b: any) => (lower ? a.value - b.value : b.value - a.value));
  const bad = rows.find((row: any) => !Number.isFinite(row.value));
  if (bad) throw new Error(`bar-chart: "${bad.text}" (${bad.label}) is not a number`);

  const max = Math.max(...rows.map((row: any) => row.value));
  const title = `${plainText(header.children[column]).trim()}, ${useTranslations(locale)(lower ? 'chart.lowerIsBetter' : 'chart.higherIsBetter')}`;
  const bars = rows
    .map((row: any) => {
      const own = attributes.highlight && row.label.startsWith(attributes.highlight);
      const width = ((row.value / max) * 100).toFixed(1);
      return `<div class="nlx-bars__row${own ? ' is-highlight' : ''}"><span class="nlx-bars__label">${escapeHtml(row.label)}</span><span class="nlx-bars__track"><span class="nlx-bars__bar" style="width:${width}%"></span></span><span class="nlx-bars__value">${escapeHtml(row.text)}</span></div>`;
    })
    .join('');
  // The table right below holds the same numbers for assistive technology.
  return `<figure class="nlx-bars" aria-hidden="true"><figcaption>${escapeHtml(title)}</figcaption>${bars}</figure>`;
}

export function remarkNalixDocs() {
  return (tree: any, file: any) => {
    const { locale, relFile } = extractFileInfo(file?.path || file?.history?.[0]);

    visit(tree, (node: any, index: number | undefined, parent: any) => {
      // 1. Resolve Markdown links and images
      if ((node.type === 'link' || node.type === 'image') && typeof node.url === 'string') {
        node.url = resolveMarkdownHref(node.url, relFile, locale);
        return;
      }

      // 2. Resolve raw HTML <img src="assets/..."> tags
      if (node.type === 'html' && typeof node.value === 'string') {
        node.value = node.value.replace(
          /(<img\b[^>]*?\bsrc=["'])([^"']+)(["'][^>]*>)/gi,
          (_match: string, prefix: string, src: string, suffix: string) => {
            const resolved = resolveMarkdownHref(src, relFile, locale);
            return `${prefix}${resolved}${suffix}`;
          }
        );
        return;
      }

      // 3. Transform ```mermaid fenced blocks into step cards, layers or a client-rendered diagram
      if (node.type === 'code' && node.lang === 'mermaid' && parent && typeof index === 'number') {
        parent.children[index] = { type: 'html', value: renderDiagram(node.value || '', locale) };
        return;
      }

      // 4. Break points for long code in table cells
      if (node.type === 'tableCell') {
        visit(node, 'inlineCode', (code: any) => {
          const chunks = splitCodeForWrapping(code.value);
          if (chunks.length < 2) return;
          code.data = {
            ...code.data,
            hChildren: chunks.flatMap((value, i) => [
              ...(i ? [{ type: 'element', tagName: 'wbr', properties: {}, children: [] }] : []),
              { type: 'text', value },
            ]),
          };
        });
        return;
      }

      // 5. Draw ::bar-chart{...} from the table that follows it
      if (node.type === 'leafDirective' && node.name === 'bar-chart' && parent && typeof index === 'number') {
        const table = parent.children[index + 1];
        if (table?.type !== 'table') throw new Error(`bar-chart in ${relFile} must be directly above a table`);
        parent.children[index] = { type: 'html', value: renderBarChart(node.attributes ?? {}, table, locale) };
        return;
      }

      // 6. Transform :::note[Title] ... ::: container directives into admonition callouts
      if (node.type === 'containerDirective') {
        const rawKind = (node.name || 'note').toLowerCase();
        const kind = CALLOUT_DEFAULT_TITLES[rawKind] ? rawKind : 'note';
        const defaultTitle =
          CALLOUT_DEFAULT_TITLES[kind]?.[locale] ?? CALLOUT_DEFAULT_TITLES[kind]?.['en-us'] ?? 'Note';

        let customLabel = '';
        if (Array.isArray(node.children) && node.children.length > 0) {
          const firstChild = node.children[0];
          if (firstChild?.data?.directiveLabel) {
            customLabel = firstChild.children
              ?.map((c: any) => c.value || '')
              .join('')
              .trim();
            node.children.shift();
          }
        }

        const titleText = customLabel || defaultTitle;
        const iconSvg = CALLOUT_ICONS[kind] || CALLOUT_ICONS.note;

        const data = node.data || (node.data = {});
        data.hName = 'aside';
        data.hProperties = {
          className: [`nlx-callout`, `nlx-callout--${kind}`],
          role: 'note',
          'data-callout': kind,
        };

        node.children.unshift({
          type: 'html',
          value: `<div class="nlx-callout__header"><span class="nlx-callout__icon">${iconSvg}</span><span class="nlx-callout__title">${escapeHtml(titleText)}</span></div>`,
        });
      }
    });
  };
}
