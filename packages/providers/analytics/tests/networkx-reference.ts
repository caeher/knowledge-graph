import { spawn } from 'node:child_process';

import type {
  AnalyticsAlgorithm,
  AnalyticsAlgorithmOptions,
  AnalyticsGraphEdge,
  AnalyticsGraphNode,
} from '@knowledge-graph/contracts';

const SCRIPT = `
import json, sys
import networkx as nx

payload = json.load(sys.stdin)
directed = bool(payload.get("directed", True))
G = nx.DiGraph() if directed else nx.Graph()
for node in payload["nodes"]:
    G.add_node(node["id"])
for edge in payload["edges"]:
    kwargs = {}
    if "weight" in edge:
        kwargs["weight"] = edge["weight"]
    G.add_edge(edge["source"], edge["target"], **kwargs)

algorithm = payload["algorithm"]
options = payload.get("options", {})
result = {}
converged = None

if algorithm == "degree":
    result = nx.degree_centrality(G)
elif algorithm == "pagerank":
    result = nx.pagerank(
        G,
        alpha=options.get("damping", 0.85),
        max_iter=options.get("maxIterations", 100),
        tol=options.get("tolerance", 1e-6),
        weight="weight",
    )
    converged = True
elif algorithm == "closeness":
    result = nx.closeness_centrality(G, distance="weight")
elif algorithm == "betweenness":
    result = nx.betweenness_centrality(G, weight="weight", normalized=True)
elif algorithm == "betweenness-sampling":
    result = nx.betweenness_centrality(
        G,
        k=options.get("sampleSize"),
        weight="weight",
        normalized=True,
        seed=options.get("seed", 1),
    )
elif algorithm == "eigenvector":
    try:
        result = nx.eigenvector_centrality(
            G,
            max_iter=options.get("maxIterations", 100),
            tol=options.get("tolerance", 1e-6),
            weight="weight",
        )
        converged = True
    except nx.PowerIterationFailedConvergence:
        result = {node: 0.0 for node in G.nodes}
        converged = False
else:
    raise ValueError(f"unsupported algorithm {algorithm}")

print(json.dumps({"values": result, "converged": converged}))
`;

export async function referenceNetworkxMetric(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  algorithm: AnalyticsAlgorithm,
  options: AnalyticsAlgorithmOptions = {},
): Promise<{ readonly values: Record<string, number>; converged: boolean | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn('python', ['-c', SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `networkx helper exited with ${String(code)}`));
        return;
      }
      const parsed = JSON.parse(stdout) as {
        values: Record<string, number>;
        converged: boolean | null;
      };
      resolve(parsed);
    });
    child.stdin.write(
      JSON.stringify({
        nodes,
        edges,
        directed: options.directed ?? true,
        algorithm,
        options,
      }),
    );
    child.stdin.end();
  });
}

export const REFERENCE_GRAPH: {
  readonly nodes: AnalyticsGraphNode[];
  readonly edges: AnalyticsGraphEdge[];
} = {
  nodes: [
    { id: 'a' },
    { id: 'b' },
    { id: 'c' },
    { id: 'd' },
    { id: 'e' },
  ],
  edges: [
    { source: 'a', target: 'b', weight: 1 },
    { source: 'b', target: 'c', weight: 1 },
    { source: 'c', target: 'd', weight: 2 },
    { source: 'd', target: 'e', weight: 1 },
    { source: 'a', target: 'e', weight: 1 },
    { source: 'e', target: 'c', weight: 1 },
  ],
};

export const DISCONNECTED_GRAPH = {
  nodes: [{ id: 'solo' }, { id: 'pair-a' }, { id: 'pair-b' }],
  edges: [{ source: 'pair-a', target: 'pair-b', weight: 1 }],
};
