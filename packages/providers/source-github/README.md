# @caeher/knowledge-graph-provider-source-github

Provider `source` para archivos, issues y discusiones de un repositorio de GitHub.

## Uso

```ts
import { createSecretRef } from '@caeher/knowledge-graph-contracts';
import { createGithubSourceProvider } from '@caeher/knowledge-graph-provider-source-github';

const github = createGithubSourceProvider({
  owner: 'caeher',
  repo: 'knowledge-graph',
  ref: 'main',
  paths: ['**/*.md'],
  includeIssues: true,
  token: createSecretRef('github-pat', () => process.env.GITHUB_TOKEN ?? ''),
});
```

Los tokens se resuelven en runtime vía `createSecretRef` y no se exponen en metadatos ni mensajes
de error serializados.

## Entorno

Node.js (`execution: 'remote'`). Inyecta `apiBaseUrl` y `fetch` para pruebas con un servidor local.
