import { describe, expect, it } from 'vitest';
import { parseLayers, parseLinearFlow, prepareDiagram } from '../src/plugins/diagrams';
import { remarkNalixDocs } from '../src/plugins/remark-nalix-docs';
import { splitCodeForWrapping } from '../src/utils/code-wrap';

describe('remarkNalixDocs AST Transformations', () => {
  const plugin = remarkNalixDocs();

  it('rewrites relative markdown links and asset URLs for English (en-us) and Vietnamese (vi-vn)', () => {
    const treeEn = {
      type: 'root',
      children: [
        { type: 'link', url: './quickstart.md#run-it', children: [] },
        { type: 'image', url: 'assets/nalix.png', alt: 'Logo' },
      ],
    };

    plugin(treeEn, { path: '/workspace/src/content/docs/en-us/index.md' });
    expect(treeEn.children[0].url).toBe('/en-us/quickstart#run-it');
    expect(treeEn.children[1].url).toBe('/assets/nalix.png');

    const treeVi = {
      type: 'root',
      children: [
        { type: 'link', url: '../network/tcp-listener.md', children: [] },
      ],
    };

    plugin(treeVi, { path: '/workspace/src/content/docs/vi-vn/api/hosting/network-application.md' });
    expect(treeVi.children[0].url).toBe('/vi-vn/api/network/tcp-listener');
  });

  it('transforms mermaid code blocks into .nlx-mermaid-card HTML containers', () => {
    const tree: any = {
      type: 'root',
      children: [
        {
          type: 'code',
          lang: 'mermaid',
          value: 'flowchart LR\n  A --> B',
        },
      ],
    };

    plugin(tree, { path: '/workspace/src/content/docs/en-us/api/network/tcp-listener.md' });
    expect(tree.children[0].type).toBe('html');
    expect(tree.children[0].value).toContain('nlx-mermaid-card');
    expect(tree.children[0].value).toContain('flowchart LR');
  });

  it('transforms :::note[Title] container directives into Admonition Callout asides', () => {
    const tree: any = {
      type: 'root',
      children: [
        {
          type: 'containerDirective',
          name: 'warning',
          children: [
            {
              type: 'paragraph',
              data: { directiveLabel: true },
              children: [{ type: 'text', value: 'Thread Safety' }],
            },
            {
              type: 'paragraph',
              children: [{ type: 'text', value: 'External synchronization required.' }],
            },
          ],
        },
      ],
    };

    plugin(tree, { path: '/workspace/src/content/docs/en-us/api/index.md' });
    const node = tree.children[0];
    expect(node.data.hName).toBe('aside');
    expect(node.data.hProperties.className).toContain('nlx-callout--warning');
    expect(node.children[0].type).toBe('html');
    expect(node.children[0].value).toContain('Thread Safety');
  });

  it('gives long code in tables break points and leaves short names whole', () => {
    expect(splitCodeForWrapping('TimeoutMs')).toEqual(['TimeoutMs']);
    expect(splitCodeForWrapping('CurrentDifficulty')).toEqual(['CurrentDifficulty']);
    expect(splitCodeForWrapping('ArgumentOutOfRangeException')).toEqual(['Argument', 'OutOfRange', 'Exception']);
    const long = 'BanEndpoint(IPAddress, TimeSpan)';
    expect(splitCodeForWrapping(long).join('')).toBe(long);
  });

  const cell = (value: string) => ({ type: 'tableCell', children: [{ type: 'text', value }] });
  const chartTree = (value: string): any => ({
    type: 'root',
    children: [
      { type: 'leafDirective', name: 'bar-chart', attributes: { column: '2', better: 'higher', highlight: 'nalix' }, children: [] },
      {
        type: 'table',
        children: [['Library', 'ops/s'], ['grpc', '500'], ['nalix-tcp', value]].map((row) => ({
          type: 'tableRow',
          children: row.map(cell),
        })),
      },
    ],
  });

  it('draws a bar chart from the table that follows, best value first', () => {
    const tree = chartTree('1,000 (±2%)');
    plugin(tree, { path: '/workspace/src/content/docs/en-us/index.md' });
    const html = tree.children[0].value;
    expect(html).toContain('ops/s, higher is better');
    expect(html.indexOf('nalix-tcp')).toBeLessThan(html.indexOf('grpc'));
    expect(html).toContain('is-highlight');
    expect(html).toContain('width:50.0%');
    expect(tree.children[1].type).toBe('table');
  });

  it('refuses a chart column that is not numeric', () => {
    expect(() => plugin(chartTree('fast'), { path: '/workspace/src/content/docs/en-us/index.md' })).toThrow('not a number');
  });
});

describe('Diagram preparation', () => {
  it('reads an unbranched flowchart as steps with their groups and arrow texts', () => {
    const source = 'flowchart LR\n subgraph P["Phase 1"]\n  A["Start"] --> B["Run<T>()"]\n end\n B -->|"wakes"| C(["Loop"]) --> D --> E[End]';
    expect(parseLinearFlow(source)).toEqual([
      { text: 'Start', via: undefined, group: 'Phase 1' },
      { text: 'Run<T>()', via: undefined, group: 'Phase 1' },
      { text: 'Loop', via: 'wakes', group: undefined },
      { text: 'D', via: undefined, group: undefined },
      { text: 'End', via: undefined, group: undefined },
    ]);
  });

  it('leaves branches, loops, decisions and short chains to Mermaid', () => {
    for (const body of ['A --> B\n B --> C\n B --> D\n D --> E', 'A --> B --> C --> D --> E --> A', 'A --> B{ok?} --> C --> D --> E', 'A --> B --> C']) {
      expect(parseLinearFlow(`flowchart LR\n ${body}`)).toBeNull();
    }
  });

  it('reads layers only when every node is in a subgraph and edges go down', () => {
    const groups = 'subgraph Top ["Top"]\n A["App"]\n end\n subgraph Low ["Low"]\n B["Base"]\n end\n';
    expect(parseLayers(`flowchart TD\n ${groups} A --> B`)).toEqual([
      { title: 'Top', leadsDown: false, nodes: [{ text: 'App', uses: ['Base'] }] },
      { title: 'Low', leadsDown: false, nodes: [{ text: 'Base', uses: [] }] },
    ]);
    expect(parseLayers(`flowchart TD\n ${groups} Top --> Low`)?.[0].leadsDown).toBe(true);
    expect(parseLayers(`flowchart TD\n ${groups} B --> A`)).toBeNull();
    expect(parseLayers(`flowchart TD\n ${groups} A --> X`)).toBeNull();
    expect(parseLayers(`flowchart TD\n ${groups} A -->|uses| B`)).toBeNull();
  });

  it('keeps type arguments, line breaks and arrows, and compacts decisions', () => {
    const out = prepareDiagram('flowchart TD\n A["Get<Pool<T>>()<br/>x"] --> B{"ok?"}\n B -->|yes| C');
    expect(out).toContain('Get#lt;Pool#lt;T#gt;#gt;()<br/>x');
    expect(out).toContain('--> B{{"ok?"}}:::decision');
    expect(out).toContain('B -->|yes| C');
    expect(prepareDiagram('classDiagram\n A <|-- B\n class A { <<interface>> }')).toContain('<<interface>>');
  });
});
