/** Renders the Mermaid diagrams of a page in the colors of the site and at a readable size. */
import type { MermaidConfig } from 'mermaid';

/** Diagrams are never drawn smaller than this; wider ones scroll sideways. */
const MIN_SCALE = 0.7;

const FONT = '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

// The first rule keeps article text styles out of the boxes, which are measured outside the article.
// Site tokens instead of Mermaid colors, so a theme switch needs no new rendering.
const THEME_CSS = `
  foreignObject div, foreignObject span, foreignObject p { margin: 0 !important; font-size: 14px !important; line-height: 1.45 !important; letter-spacing: normal !important; }
  .node rect, .node circle, .node ellipse, .node polygon, .node path, rect.basic, .outer-path path {
    fill: var(--diagram-node) !important; stroke: var(--diagram-node-border) !important; stroke-width: 1px !important; filter: none !important;
  }
  .node.decision polygon, .node.decision path { fill: var(--diagram-decision) !important; stroke: var(--diagram-decision-border) !important; }
  .cluster rect, .statediagram-cluster rect { fill: var(--diagram-group) !important; stroke: var(--border-divider) !important; filter: none !important; }
  .statediagram-cluster rect.inner { fill: transparent !important; }
  .node .label, .node .nodeLabel, .nodeLabel p, .label text, .label tspan, .stateGroup text, .state-title { color: var(--text-primary) !important; fill: var(--text-primary) !important; }
  .cluster-label, .cluster-label .nodeLabel, .cluster-label p, .cluster-label text { color: var(--text-secondary) !important; fill: var(--text-secondary) !important; font-weight: 600; }
  .edgePath .path, .flowchart-link, .transition, .relation, path.edge-thickness-normal, .divider { stroke: var(--diagram-line) !important; filter: none !important; }
  .divider path { stroke: var(--border-divider) !important; }
  .marker, .marker path, .arrowheadPath, #arrowhead path, defs marker path { fill: var(--diagram-line) !important; stroke: var(--diagram-line) !important; }
  .edgeLabel, .edgeLabel p, .edgeLabel .label, .edgeLabel span, .labelBkg { background-color: var(--bg-paper) !important; color: var(--text-secondary) !important; fill: var(--text-secondary) !important; }
  .edgeLabel rect, .edgeLabel .label rect { fill: var(--bg-paper) !important; stroke: none !important; opacity: 1 !important; }
  .node circle.state-start, .state-start, circle.state-end { fill: var(--diagram-line) !important; stroke: var(--diagram-line) !important; }
  rect.actor { fill: var(--diagram-decision) !important; stroke: var(--diagram-decision-border) !important; stroke-width: 1px !important; filter: none !important; }
  text.actor, text.actor > tspan { fill: var(--text-primary) !important; font-weight: 600; }
  .actor-line { stroke: var(--diagram-line) !important; stroke-dasharray: 3 4; opacity: 0.6; }
  .messageLine0, .messageLine1 { stroke: var(--diagram-line) !important; }
  .messageText { fill: var(--text-body) !important; stroke: none !important; }
  .note { fill: var(--diagram-note) !important; stroke: var(--diagram-note-border) !important; filter: none !important; }
  .noteText, .noteText > tspan { fill: var(--text-primary) !important; stroke: none !important; }
  .labelBox { fill: var(--diagram-group) !important; stroke: var(--diagram-line) !important; filter: none !important; }
  .labelText, .labelText > tspan, .loopText, .loopText > tspan, .sectionTitle, .sectionTitle > tspan { fill: var(--text-secondary) !important; stroke: none !important; }
  .loopLine { stroke: var(--diagram-line) !important; }
  .packetBlock { fill: var(--diagram-node) !important; stroke: var(--diagram-node-border) !important; }
  .packetLabel { fill: var(--text-primary) !important; font-size: 10.5px !important; } .packetByte { fill: var(--text-secondary) !important; }
`;

const CONFIG: MermaidConfig = {
  startOnLoad: false,
  securityLevel: 'strict',
  look: 'classic',
  theme: 'base',
  fontFamily: FONT,
  fontSize: 14,
  themeVariables: { fontFamily: FONT, fontSize: '14px' },
  themeCSS: THEME_CSS,
  flowchart: { useMaxWidth: false, nodeSpacing: 28, rankSpacing: 34, padding: 10, wrappingWidth: 230, diagramPadding: 4 },
  state: { useMaxWidth: false, nodeSpacing: 36, rankSpacing: 36 },
  class: { useMaxWidth: false },
  packet: { useMaxWidth: false, bitWidth: 24 },
};

const LEFT_TO_RIGHT = /^(\s*(?:flowchart|graph)\s+)LR\b/;

/** Few participants get wide columns, so that names and messages wrap less. */
function sequenceConfig(source: string, room: number): MermaidConfig['sequence'] {
  const actors = new Set(source.match(/^\s*(?:participant|actor)\s+\w+/gm)).size || 2;
  const actorMargin = actors <= 3 ? 60 : 14;
  const width = Math.min(210, Math.max(136, Math.floor((room - actorMargin * (actors - 1)) / actors)));
  return {
    useMaxWidth: false,
    wrap: true,
    width,
    height: 40,
    actorMargin,
    messageMargin: 28,
    boxMargin: 8,
    noteMargin: 8,
    diagramMarginX: 4,
    diagramMarginY: 4,
    mirrorActors: false,
    messageFontSize: 13,
    noteFontSize: 13,
    actorFontSize: 12,
  };
}

const naturalWidth = (svg: string) => Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)?.[1] ?? 0);

export async function renderDiagrams(): Promise<void> {
  const nodes = document.querySelectorAll<HTMLElement>('pre.nlx-diagram');
  if (nodes.length === 0) return;

  const [{ default: mermaid }] = await Promise.all([
    import('mermaid'),
    // Boxes are sized from the text, so the real font must be there first.
    document.fonts.load(`14px ${FONT}`, 'aạ').catch(() => undefined),
    document.fonts.load(`600 14px ${FONT}`, 'aạ').catch(() => undefined),
  ]);

  let id = 0;
  const draw = async (source: string, room: number, wrappingWidth: number) => {
    mermaid.initialize({
      ...CONFIG,
      flowchart: { ...CONFIG.flowchart, wrappingWidth },
      sequence: sequenceConfig(source, room),
    });
    const { svg } = await mermaid.render(`nlx-diagram-${id++}`, source);
    return { svg, width: naturalWidth(svg) };
  };

  for (const node of nodes) {
    const source = node.textContent ?? '';
    const style = getComputedStyle(node);
    const room = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    try {
      let best = await draw(source, room, 230);
      if (/^\s*(?:flowchart|graph)\b/.test(source)) {
        // Too wide: turn it top-down, then use narrower boxes.
        const down = source.replace(LEFT_TO_RIGHT, '$1TB');
        const attempts: [string, number][] = [[down, 230], [down, 150], [source, 150]];
        for (const [text, wrappingWidth] of attempts) {
          if (best.width * 0.9 <= room) break;
          const other = await draw(text, room, wrappingWidth);
          if (other.width < best.width) best = other;
        }
      }
      node.innerHTML = best.svg;
      const image = node.querySelector('svg')!;
      moveGroupTitles(image);
      image.style.width = `${best.width}px`;
      image.style.minWidth = `${best.width * MIN_SCALE}px`;
      image.style.maxWidth = '100%';
      image.style.height = 'auto';
      node.dataset.rendered = '';
      addZoom(node.closest<HTMLElement>('.nlx-mermaid-card'), image, best.width);
    } catch (error) {
      node.dataset.rendered = 'failed';
      console.warn('Diagram render warning:', error);
    }
  }
}

/** Arrows enter a group at its middle, so its title goes to the left corner. */
function moveGroupTitles(image: SVGElement): void {
  image.querySelectorAll('g.cluster').forEach((group) => {
    const box = group.querySelector('rect');
    const title = group.querySelector('.cluster-label');
    const y = /translate\([-\d.]+[ ,]+([-\d.]+)/.exec(title?.getAttribute('transform') ?? '')?.[1];
    if (box && title && y) title.setAttribute('transform', `translate(${Number(box.getAttribute('x')) + 10}, ${y})`);
  });
}

/** The corner button opens the diagram at full size in a dialog. */
function addZoom(card: HTMLElement | null, image: SVGElement, width: number): void {
  const button = card?.querySelector<HTMLButtonElement>('.nlx-diagram-zoom');
  if (!button) return;
  button.hidden = false;
  button.addEventListener('click', () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'nlx-diagram-dialog';
    dialog.setAttribute('aria-label', button.getAttribute('aria-label') ?? '');
    const copy = image.cloneNode(true) as SVGElement;
    copy.style.width = `${Math.round(width * 1.25)}px`;
    copy.style.minWidth = '0';
    copy.style.maxWidth = 'none';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'nlx-diagram-close';
    close.setAttribute('aria-label', button.dataset.close ?? '');
    close.textContent = '×';
    close.addEventListener('click', () => dialog.close());
    const body = document.createElement('div');
    body.className = 'nlx-diagram-dialog__body';
    body.append(copy);
    dialog.append(close, body);
    dialog.addEventListener('click', (event) => event.target === dialog && dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  });
}
