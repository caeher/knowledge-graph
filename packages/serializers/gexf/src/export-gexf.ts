import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';

import { hexToRgb } from './color.js';
import {
  filterSnapshot,
  type GexfExportOptions,
  type SerializationReport,
} from './options.js';
import { escapeXml, replaceIllegalCharacters } from './xml.js';

export interface GexfExportResult {
  readonly xml: string;
  readonly report: SerializationReport;
}

function jsonAttr(value: unknown): string {
  return escapeXml(JSON.stringify(value));
}

function attvalue(id: string, value: string): string {
  return `<attvalue for="${escapeXml(id)}" value="${value}"/>`;
}

export function exportGexf(
  snapshot: GraphSnapshot,
  options: GexfExportOptions = {},
): GexfExportResult {
  const filtered = filterSnapshot(snapshot, options);
  const graph = filtered.snapshot;
  const includeMetrics = options.includeMetrics !== false;
  const visuals = options.visuals;
  const metricNames = new Set<string>();
  if (includeMetrics && options.metrics !== undefined) {
    for (const values of Object.values(options.metrics)) {
      for (const name of Object.keys(values)) {
        metricNames.add(name);
      }
    }
  }

  const metrics = [...metricNames].sort();
  let skippedVisuals = false;
  const nodeAttributes = [
    `<attribute id="type" title="type" type="string"/>`,
    `<attribute id="aliases" title="aliases" type="string"/>`,
    `<attribute id="content" title="content" type="string"/>`,
    `<attribute id="weight" title="weight" type="double"/>`,
    `<attribute id="properties" title="properties" type="string"/>`,
    `<attribute id="metadata" title="metadata" type="string"/>`,
    `<attribute id="provenance" title="provenance" type="string"/>`,
    `<attribute id="createdAt" title="createdAt" type="string"/>`,
    `<attribute id="updatedAt" title="updatedAt" type="string"/>`,
    ...metrics.map(
      (name, index) =>
        `<attribute id="metric_${String(index)}" title="metric:${escapeXml(name)}" type="double"/>`,
    ),
  ];
  const edgeAttributes = [
    `<attribute id="type" title="type" type="string"/>`,
    `<attribute id="confidence" title="confidence" type="double"/>`,
    `<attribute id="directed" title="directed" type="boolean"/>`,
    `<attribute id="properties" title="properties" type="string"/>`,
    `<attribute id="metadata" title="metadata" type="string"/>`,
    `<attribute id="provenance" title="provenance" type="string"/>`,
    `<attribute id="createdAt" title="createdAt" type="string"/>`,
    `<attribute id="updatedAt" title="updatedAt" type="string"/>`,
  ];

  const payload = jsonAttr({
    metadata: graph.metadata,
    communities: graph.communities,
  });

  const nodes = graph.nodes.map((node) => {
    const values = [
      attvalue('type', escapeXml(node.type)),
      attvalue('aliases', jsonAttr([...node.aliases])),
      attvalue('weight', String(node.weight)),
      attvalue('properties', jsonAttr(node.properties)),
      attvalue('metadata', jsonAttr(node.metadata)),
      attvalue('provenance', jsonAttr([...node.provenance])),
      attvalue('createdAt', escapeXml(node.createdAt)),
      attvalue('updatedAt', escapeXml(node.updatedAt)),
    ];
    if (node.content !== undefined) {
      values.push(attvalue('content', escapeXml(node.content)));
    }
    if (includeMetrics && options.metrics !== undefined) {
      const own = options.metrics[node.id];
      if (own !== undefined) {
        for (const [index, name] of metrics.entries()) {
          const metric = own[name];
          if (metric !== undefined && Number.isFinite(metric)) {
            values.push(attvalue(`metric_${String(index)}`, String(metric)));
          }
        }
      }
    }
    const viz: string[] = [];
    const position = visuals?.positions?.[node.id];
    const finite =
      position !== undefined &&
      [position.x, position.y, position.z ?? 0].every(Number.isFinite);
    skippedVisuals ||= position !== undefined && !finite;
    if (position !== undefined && finite) {
      const z = position.z === undefined ? '' : ` z="${String(position.z)}"`;
      viz.push(
        `<viz:position x="${String(position.x)}" y="${String(position.y)}"${z}/>`,
      );
    }
    const hex = visuals?.colors?.[node.id];
    if (hex !== undefined) {
      const rgb = hexToRgb(hex);
      skippedVisuals ||= rgb === undefined;
      if (rgb !== undefined) {
        viz.push(
          `<viz:color r="${String(rgb.r)}" g="${String(rgb.g)}" b="${String(rgb.b)}"/>`,
        );
      }
    }
    const size = visuals?.sizes?.[node.id];
    skippedVisuals ||= size !== undefined && !Number.isFinite(size);
    if (size !== undefined && Number.isFinite(size)) {
      viz.push(`<viz:size value="${String(size)}"/>`);
    }
    return `<node id="${escapeXml(node.id)}" label="${escapeXml(node.label)}"><attvalues>${values.join('')}</attvalues>${viz.join('')}</node>`;
  });

  const edges = graph.edges.map((edge) => {
    const values = [
      attvalue('type', escapeXml(edge.type)),
      attvalue('confidence', String(edge.confidence)),
      attvalue('directed', edge.directed ? 'true' : 'false'),
      attvalue('properties', jsonAttr(edge.properties)),
      attvalue('metadata', jsonAttr(edge.metadata)),
      attvalue('provenance', jsonAttr([...edge.provenance])),
      attvalue('createdAt', escapeXml(edge.createdAt)),
      attvalue('updatedAt', escapeXml(edge.updatedAt)),
    ];
    const kind = edge.directed ? 'directed' : 'undirected';
    return `<edge id="${escapeXml(edge.id)}" source="${escapeXml(edge.source)}" target="${escapeXml(edge.target)}" type="${kind}" weight="${String(edge.weight)}"><attvalues>${values.join('')}</attvalues></edge>`;
  });

  const raw = `<?xml version="1.0" encoding="UTF-8"?>\n<gexf xmlns="http://www.gexf.net/1.2draft" xmlns:viz="http://www.gexf.net/1.2draft/viz" xmlns:kg="https://knowledge-graph.dev/ns#" version="1.2"><meta><creator>knowledge-graph</creator><description>${escapeXml(graph.metadata.description ?? graph.metadata.title ?? '')}</description><kg:payload>${payload}</kg:payload></meta><graph defaultedgetype="directed" mode="static"><attributes class="node">${nodeAttributes.join('')}</attributes><attributes class="edge">${edgeAttributes.join('')}</attributes><nodes>${nodes.join('')}</nodes><edges>${edges.join('')}</edges></graph></gexf>`;
  const xml = replaceIllegalCharacters(raw);
  const losses = [...filtered.report.losses];
  if (xml !== raw) {
    losses.push({
      code: 'characters-replaced',
      message:
        'XML cannot store some control characters; U+FFFD replaces them.',
    });
  }
  if (skippedVisuals) {
    losses.push({
      code: 'visuals-omitted',
      message: 'Positions and sizes must be finite and colors hexadecimal.',
    });
  }
  return { xml, report: { losses } };
}
