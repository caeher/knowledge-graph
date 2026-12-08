import { spawnSync } from 'node:child_process';

import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

export const hasNetworkx =
  spawnSync('python', ['-c', 'import networkx'], { windowsHide: true })
    .status === 0;

export function python(code: string, input: string): unknown {
  const result = spawnSync('python', ['-c', code], {
    input,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr);
  }
  return JSON.parse(result.stdout);
}

export function hostileSnapshot(): GraphSnapshot {
  const text = ' \t<b> & "q" \'s\'\r\n]]> entity \u{1f600}\n ';
  return normalizeGraphSnapshotInput({
    nodes: [
      { id: 'a"<&', type: 't>', label: text, content: text },
      { id: 'b', type: 't', label: 'b', content: '' },
    ],
    edges: [
      { id: '1', source: 'a"<&', target: 'b', type: 'x&y', directed: true },
      { id: '2', source: 'b', target: 'a"<&', type: 'x', directed: true },
    ],
    communities: [{ id: 'c', label: text, memberNodeIds: ['b'] }],
  });
}
