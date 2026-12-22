/** Build-time preparation of ```mermaid blocks. The browser side is `src/scripts/diagrams.ts`. */
import { splitCodeForWrapping } from '../utils/code-wrap';

export interface FlowStep {
  text: string;
  /** Text on the arrow that leads to this step. */
  via?: string;
  /** Title of the subgraph that holds the step. */
  group?: string;
}

export interface Layer {
  title: string;
  /** `uses` holds the texts of the nodes that this node points to. */
  nodes: { text: string; uses: string[] }[];
  /** The layer as a whole points to the next one. */
  leadsDown: boolean;
}

interface Graph {
  direction: string;
  /** In order of first mention; `group` is the innermost subgraph of that mention. */
  nodes: Map<string, { text: string; group?: string; decision: boolean }>;
  edges: { from: string; to: string; label?: string }[];
  groups: Map<string, string>;
  /** Edges with a subgraph at one end or both. */
  groupEdges: { from: string; to: string; label?: string }[];
}

/** Shorter chains read well as a normal diagram. */
const MIN_STEPS = 5;
const MIN_LAYERS = 2;

const HEADER = /^\s*(?:flowchart|graph)\s+(LR|RL|TD|TB|BT)\s*$/;
const NODE = /^(\w+)(?:\(\[(.*?)\]\)|\{\{(.*?)\}\}|\[("[^"]*"|[^\]]*)\]|\{("[^"]*"|[^}]*)\}|\(("[^"]*"|[^)]*)\))?/;

const clean = (text: string) => text.replace(/^"|"$/g, '').replace(/<br\s*\/?>/g, ' ').trim();

const headerOf = (source: string) => HEADER.exec(source.split('\n').find((line) => line.trim() !== '') ?? '');

/** Reads a flowchart made of plain `-->` edges and flat subgraphs; null when it uses anything else. */
function parseGraph(source: string): Graph | null {
  const header = headerOf(source);
  if (!header) return null;
  const graph: Graph = { direction: header[1], nodes: new Map(), edges: [], groups: new Map(), groupEdges: [] };
  let group: string | undefined;

  const readNode = (text: string): { id: string; rest: string } | null => {
    const match = NODE.exec(text);
    if (!match) return null;
    const [whole, id, stadium, hexagon, box, diamond, round] = match;
    const label = stadium ?? hexagon ?? box ?? diamond ?? round;
    if (graph.groups.has(id) && label === undefined) return { id, rest: text.slice(whole.length).trim() };
    const known = graph.nodes.get(id);
    if (!known) graph.nodes.set(id, { text: label === undefined ? id : clean(label), group, decision: (hexagon ?? diamond) !== undefined });
    else if (label !== undefined) known.text = clean(label);
    return { id, rest: text.slice(whole.length).trim() };
  };

  for (const raw of source.trim().split('\n').slice(1)) {
    const line = raw.trim();
    if (line === '' || /^direction \w+$/.test(line)) continue;
    const subgraph = /^subgraph\s+(\w+)\s*(?:\[(.*)\])?$/.exec(line);
    if (subgraph) {
      if (group || graph.nodes.has(subgraph[1])) return null;
      group = subgraph[1];
      graph.groups.set(group, clean(subgraph[2] ?? group));
      continue;
    }
    if (line === 'end') {
      group = undefined;
      continue;
    }
    let node = readNode(line);
    if (!node) return null;
    while (node.rest !== '') {
      const arrow: RegExpExecArray | null = /^-->\s*(?:\|([^|]*)\|\s*)?/.exec(node.rest);
      if (!arrow) return null;
      const next = readNode(node.rest.slice(arrow[0].length));
      if (!next) return null;
      const edges = graph.groups.has(next.id) || graph.groups.has(node.id) ? graph.groupEdges : graph.edges;
      edges.push({ from: node.id, to: next.id, label: arrow[1] === undefined ? undefined : clean(arrow[1]) });
      node = next;
    }
  }
  return graph;
}

/** Steps of a flowchart that is one unbranched line (`A --> B --> C …`), or null for any other diagram. */
export function parseLinearFlow(source: string): FlowStep[] | null {
  const graph = parseGraph(source);
  if (!graph || graph.groupEdges.length > 0 || graph.nodes.size < MIN_STEPS || graph.edges.length !== graph.nodes.size - 1) return null;
  if ([...graph.nodes.values()].some((node) => node.decision)) return null;

  const next = new Map(graph.edges.map((edge) => [edge.from, edge]));
  const targets = new Set(graph.edges.map((edge) => edge.to));
  let id = [...graph.nodes.keys()].find((key) => !targets.has(key));
  let via: string | undefined;
  const steps: FlowStep[] = [];
  while (id !== undefined) {
    const node = graph.nodes.get(id)!;
    steps.push({ text: node.text, via, group: node.group && graph.groups.get(node.group) });
    const edge = next.get(id);
    id = edge?.to;
    via = edge?.label;
  }
  return steps.length === graph.nodes.size ? steps : null;
}

/** Rows of a top-down flowchart where every node is in a subgraph and no edge has a label, or null. */
export function parseLayers(source: string): Layer[] | null {
  const graph = parseGraph(source);
  if (!graph || !/^T[DB]$/.test(graph.direction) || graph.groups.size < MIN_LAYERS) return null;
  const nodes = [...graph.nodes];
  const edges = [...graph.edges, ...graph.groupEdges];
  if (edges.length === 0 || edges.some((edge) => edge.label) || nodes.some(([, node]) => !node.group || node.decision)) return null;
  // Edges that go up would contradict the order of the rows.
  const order = [...graph.groups.keys()];
  const level = (id: string) => order.indexOf(graph.groups.has(id) ? id : graph.nodes.get(id)!.group!);
  if (graph.edges.some((edge) => level(edge.from) > level(edge.to))) return null;
  // An edge of a whole layer is drawn as an arrow to the next row.
  if (graph.groupEdges.some((edge) => level(edge.to) !== level(edge.from) + 1)) return null;

  return [...graph.groups].map(([id, title]) => ({
    title,
    leadsDown: graph.groupEdges.some((edge) => level(edge.from) === order.indexOf(id)),
    nodes: nodes
      .filter(([, node]) => node.group === id)
      .map(([key, node]) => ({
        text: node.text,
        uses: graph.edges.filter((edge) => edge.from === key).map((edge) => graph.nodes.get(edge.to)!.text),
      })),
  }));
}

const MAX_NOTE_LINE = 44;
/** From this many participants on, their columns are too narrow for long names. */
const MANY_PARTICIPANTS = 4;
const MAX_PARTICIPANT_LINE = 17;

function wrapWords(line: string, max: number): string {
  let length = 0;
  return line
    .trim()
    .split(/\s+/)
    .map((word, i) => {
      const breaks = i > 0 && length + word.length + 1 > max;
      length = breaks ? word.length : length + word.length + 1;
      return i === 0 ? word : (breaks ? '<br/>' : ' ') + word;
    })
    .join('');
}

/** Breaks a participant name into short lines, inside a long identifier only at a word part. */
function wrapName(name: string): string {
  const lines: string[] = [];
  let line = '';
  for (const word of name.trim().split(/\s+/)) {
    const parts = word.length > MAX_PARTICIPANT_LINE && !word.includes('#') ? splitCodeForWrapping(word, MAX_PARTICIPANT_LINE) : [word];
    parts.forEach((part, i) => {
      const joined = line + (i === 0 && line ? ' ' : '') + part;
      if (line && joined.length > MAX_PARTICIPANT_LINE) {
        lines.push(line);
        line = part;
      } else line = joined;
    });
  }
  return [...lines, line].join('<br/>');
}

/**
 * Small source changes that make a diagram correct and easier to read: type arguments (`Get<T>`) are escaped,
 * because Mermaid drops them as HTML tags; decisions become hexagons (a diamond grows with the square of its text), and sequence notes with
 * manual line breaks get a box as wide as their text (Mermaid does not wrap those).
 */
export function prepareDiagram(source: string): string {
  if (/^\s*classDiagram/.test(source)) return source;
  source = source.replace(/<(?!br\b)[A-Za-z][\w\s,.?[\]<>]*>/g, (tag) => tag.replace(/</g, '#lt;').replace(/>/g, '#gt;'));
  if (/^\s*sequenceDiagram/.test(source)) {
    const many = (source.match(/^\s*participant /gm) ?? []).length >= MANY_PARTICIPANTS;
    if (many) {
      source = source.replace(/^(\s*participant \w+ as )(.+)$/gm, (_match, start: string, name: string) => start + wrapName(name));
    }
    return source.replace(
      /^(\s*Note [^:\n]+:)\s*(.*<br\s*\/?>.*)$/gm,
      (_match, start: string, text: string) => `${start}nowrap:${text.split(/<br\s*\/?>/).map((line) => wrapWords(line, MAX_NOTE_LINE)).join('<br/>')}`
    );
  }
  if (!headerOf(source)) return source;
  return source.replace(
    /(^|[\s>|])(\w+)\{(?!\{)(?:"([^"]*)"|([^{}"]*))\}(?!\})/gm,
    (_match, before: string, id: string, quoted?: string, plain?: string) =>
      `${before}${id}{{"${quoted ?? plain}"}}:::decision`
  );
}
