import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Vacía si no hay servidor disponible. */
    readonly qdrantUrl: string;
  }
}

export default async function setup(
  project: TestProject,
): Promise<(() => Promise<void>) | undefined> {
  const existing = process.env['QDRANT_URL'];
  if (existing !== undefined && existing.length > 0) {
    project.provide('qdrantUrl', existing);
    return undefined;
  }
  try {
    const container = await new GenericContainer('qdrant/qdrant:v1.15.4')
      .withExposedPorts(6333)
      .withWaitStrategy(Wait.forHttp('/readyz', 6333))
      .start();
    project.provide(
      'qdrantUrl',
      `http://${container.getHost()}:${String(container.getMappedPort(6333))}`,
    );
    return async () => {
      await container.stop();
    };
  } catch (error) {
    console.warn('qdrant no está disponible; se omiten sus pruebas.', error);
    project.provide('qdrantUrl', '');
    return undefined;
  }
}
