import { spawn } from 'node:child_process';

import type {
  AnalyticsAlgorithm,
  AnalyticsAlgorithmOptions,
  AnalyticsGraphEdge,
  AnalyticsGraphNode,
} from '@caeher/knowledge-graph-contracts';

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
    kwargs["cost"] = 1 / edge["weight"] if edge.get("weight") else 1
    G.add_edge(edge["source"], edge["target"], **kwargs)

algorithm = payload["algorithm"]
options = payload.get("options", {})
cost = "cost" if options.get("useWeight", True) else None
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
    result = nx.closeness_centrality(G, distance=cost)
elif algorithm == "betweenness":
    result = nx.betweenness_centrality(G, weight=cost, normalized=True)
elif algorithm == "betweenness-sampling":
    result = nx.betweenness_centrality(
        G,
        k=options.get("sampleSize"),
        weight=cost,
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
): Promise<{
  readonly values: Record<string, number>;
  converged: boolean | null;
}> {
  return new Promise((resolve, reject) => {
    const child = spawn('python', ['-c', SCRIPT], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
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
        reject(
          new Error(stderr || `networkx helper exited with ${String(code)}`),
        );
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
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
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

const STRUCTURAL_SCRIPT = `
import json, sys, math
from itertools import islice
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

kind = payload["kind"]
options = payload.get("options", {})
use_weight = bool(options.get("useWeight", True))

def undirected():
    return G.to_undirected() if directed else G

def apply_cost(graph, mode):
    H = graph.copy()
    for u, v, data in H.edges(data=True):
        w = data.get("weight", 1)
        if mode == "reciprocal":
            data["cost"] = (1 / w) if w else float("inf")
        elif mode == "one-minus":
            data["cost"] = 1 - w
        else:
            data["cost"] = w
    inf_edges = [(u, v) for u, v, d in H.edges(data=True) if not math.isfinite(d["cost"]) or d["cost"] < 0]
    H.remove_edges_from(inf_edges)
    return H

if kind == "structure":
    UG = undirected()
    clustering_weight = "weight" if use_weight else None
    clustering = nx.clustering(UG, weight=clustering_weight)
    if directed:
        weak = [sorted(c) for c in nx.weakly_connected_components(G)]
        strong = [sorted(c) for c in nx.strongly_connected_components(G)]
    else:
        weak = [sorted(c) for c in nx.connected_components(G)]
        strong = list(weak)
    weak.sort(key=lambda c: c[0] if c else "")
    strong.sort(key=lambda c: c[0] if c else "")
    result = {
        "density": nx.density(G),
        "clustering": clustering,
        "averageClustering": nx.average_clustering(UG, weight=clustering_weight),
        "weaklyConnectedComponents": weak,
        "stronglyConnectedComponents": strong,
    }
elif kind == "paths":
    source = payload["source"]
    target = payload["target"]
    k = int(payload.get("k", 1))
    mode = payload.get("cost", "identity")
    H = apply_cost(G, mode)
    try:
        paths = list(islice(nx.shortest_simple_paths(H, source, target, weight="cost"), k))
        result = {
            "paths": [
                {"nodeIds": path, "cost": nx.path_weight(H, path, "cost")}
                for path in paths
            ]
        }
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        result = {"paths": []}
elif kind == "links":
    UG = undirected()
    hops = int(options.get("hops", 2))
    method = payload["method"]
    pairs = []
    for u in UG.nodes:
        dist = nx.single_source_shortest_path_length(UG, u, cutoff=hops)
        for v, d in dist.items():
            if u < v and d >= 2 and not UG.has_edge(u, v):
                pairs.append((u, v))
    scores = {}
    if method == "common-neighbors":
        scores = {f"{u}|{v}": len(list(nx.common_neighbors(UG, u, v))) for u, v in pairs}
    elif method == "jaccard":
        scores = {f"{u}|{v}": s for u, v, s in nx.jaccard_coefficient(UG, pairs)}
    elif method == "adamic-adar":
        scores = {f"{u}|{v}": s for u, v, s in nx.adamic_adar_index(UG, pairs)}
    elif method == "resource-allocation":
        scores = {f"{u}|{v}": s for u, v, s in nx.resource_allocation_index(UG, pairs)}
    else:
        raise ValueError(f"unsupported method {method}")
    result = {"scores": scores}
else:
    raise ValueError(f"unsupported kind {kind}")

print(json.dumps(result))
`;

function spawnNetworkx<T>(payload: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = spawn('python', ['-c', STRUCTURAL_SCRIPT], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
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
        reject(
          new Error(stderr || `networkx helper exited with ${String(code)}`),
        );
        return;
      }
      resolve(JSON.parse(stdout) as T);
    });
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

export interface NetworkxStructureReference {
  readonly density: number;
  readonly clustering: Record<string, number>;
  readonly averageClustering: number;
  readonly weaklyConnectedComponents: string[][];
  readonly stronglyConnectedComponents: string[][];
}

export async function referenceNetworkxStructure(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  options: AnalyticsAlgorithmOptions = {},
): Promise<NetworkxStructureReference> {
  return spawnNetworkx({
    kind: 'structure',
    nodes,
    edges,
    directed: options.directed ?? true,
    options,
  });
}

export async function referenceNetworkxPaths(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  source: string,
  target: string,
  k: number,
  cost: 'identity' | 'reciprocal' | 'one-minus',
  options: AnalyticsAlgorithmOptions = {},
): Promise<{
  readonly paths: { readonly nodeIds: string[]; readonly cost: number }[];
}> {
  return spawnNetworkx({
    kind: 'paths',
    nodes,
    edges,
    source,
    target,
    k,
    cost,
    directed: options.directed ?? true,
    options,
  });
}

export async function referenceNetworkxLinks(
  nodes: readonly AnalyticsGraphNode[],
  edges: readonly AnalyticsGraphEdge[],
  method:
    'common-neighbors' | 'jaccard' | 'adamic-adar' | 'resource-allocation',
  options: AnalyticsAlgorithmOptions & { hops?: number } = {},
): Promise<{ readonly scores: Record<string, number> }> {
  return spawnNetworkx({
    kind: 'links',
    nodes,
    edges,
    method,
    directed: options.directed ?? false,
    options,
  });
}

export const STRUCTURE_GRAPH: {
  readonly nodes: AnalyticsGraphNode[];
  readonly edges: AnalyticsGraphEdge[];
} = {
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
  edges: [
    { source: 'a', target: 'b', weight: 1 },
    { source: 'b', target: 'c', weight: 1 },
    { source: 'c', target: 'a', weight: 2 },
    { source: 'c', target: 'd', weight: 1 },
    { source: 'd', target: 'e', weight: 1 },
  ],
};

export const DIRECTED_COMPONENTS_GRAPH = {
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
  edges: [
    { source: 'a', target: 'b', weight: 1 },
    { source: 'b', target: 'c', weight: 1 },
    { source: 'c', target: 'a', weight: 1 },
    { source: 'c', target: 'd', weight: 1 },
  ],
};

export const PATH_GRAPH = {
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
  edges: [
    { source: 'a', target: 'b', weight: 1 },
    { source: 'b', target: 'c', weight: 1 },
    { source: 'a', target: 'c', weight: 3 },
    { source: 'a', target: 'd', weight: 0.1 },
    { source: 'c', target: 'd', weight: 1 },
  ],
};

export const LINK_GRAPH = {
  nodes: [
    { id: 'a' },
    { id: 'b' },
    { id: 'c' },
    { id: 'd' },
    { id: 'e' },
    { id: 'f' },
  ],
  edges: [
    { source: 'a', target: 'b', weight: 1 },
    { source: 'b', target: 'c', weight: 1 },
    { source: 'c', target: 'a', weight: 1 },
    { source: 'c', target: 'd', weight: 1 },
    { source: 'd', target: 'e', weight: 1 },
    { source: 'e', target: 'f', weight: 1 },
    { source: 'f', target: 'd', weight: 1 },
  ],
};
