import { expect, it } from 'vitest';

import { renderCapabilityTable } from '../src/capability-table.js';

it('mantiene al día la tabla de capacidades de la documentación', async () => {
  await expect(renderCapabilityTable()).toMatchFileSnapshot(
    '../../../docs/storage-capabilities.md',
  );
});
