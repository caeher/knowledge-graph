import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Vacía si no hay servidor disponible. */
    readonly chromaUrl: string;
  }
}

export default async function setup(
  project: TestProject,
): Promise<(() => Promise<void>) | undefined> {
  const existing = process.env['CHROMA_URL'];
  if (existing !== undefined && existing.length > 0) {
    project.provide('chromaUrl', existing);
    return undefined;
  }
  try {
    const container = await new GenericContainer('chromadb/chroma:1.0.20')
      .withExposedPorts(8000)
      .withWaitStrategy(Wait.forHttp('/api/v2/heartbeat', 8000))
      .start();
    project.provide(
      'chromaUrl',
      `http://${container.getHost()}:${String(container.getMappedPort(8000))}`,
    );
    return async () => {
      await container.stop();
    };
  } catch (error) {
    console.warn('chroma no está disponible; se omiten sus pruebas.', error);
    project.provide('chromaUrl', '');
    return undefined;
  }
}
