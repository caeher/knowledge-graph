import type {
  GraphStorageProvider,
  ProviderContext,
} from '@knowledge-graph/contracts';

const disposeContext: ProviderContext = {
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
  events: { emit() {} },
  providers: {
    resolve() {
      throw new Error('unused');
    },
  },
};

export async function disposeSqliteStorage(
  provider: GraphStorageProvider,
): Promise<void> {
  await provider.dispose?.(disposeContext);
}
