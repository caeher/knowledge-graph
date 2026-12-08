import { GenericContainer, Wait } from 'testcontainers';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Vacía si no hay servidor disponible. */
    readonly redisUrl: string;
  }
}

export default async function setup(
  project: TestProject,
): Promise<(() => Promise<void>) | undefined> {
  const existing = process.env['REDIS_URL'];
  if (existing !== undefined && existing.length > 0) {
    project.provide('redisUrl', existing);
    return undefined;
  }
  try {
    const container = await new GenericContainer('redis:7.2-alpine')
      .withExposedPorts(6379)
      .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
      .start();
    project.provide(
      'redisUrl',
      `redis://${container.getHost()}:${String(container.getMappedPort(6379))}`,
    );
    return async () => {
      await container.stop();
    };
  } catch (error) {
    console.warn('redis no está disponible; se omiten sus pruebas.', error);
    project.provide('redisUrl', '');
    return undefined;
  }
}
