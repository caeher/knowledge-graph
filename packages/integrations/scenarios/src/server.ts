import assert from 'node:assert/strict';

import { createScenarioController } from './fixtures.js';
import type { ProbeSetup } from './probe.js';

/** El servidor muestra el estado sin suscribirse, consultar ni modificarlo. */
export async function runServerScenario(
  render: (setup: ProbeSetup) => string | Promise<string>,
): Promise<void> {
  const { controller, live } = createScenarioController();
  controller.dispatch({ type: 'select', nodeIds: ['n-b'] });
  const before = controller.getSnapshot();
  let queries = 0;
  const html = await render({
    controller,
    inputs: { key: 'one', term: 'ada' },
    query: () => {
      queries += 1;
      return Promise.resolve('ok');
    },
    onRender: () => undefined,
  });
  // Se ignoran los comentarios de hidratación de cada framework.
  const text = html.replace(/<!--[^]*?-->/g, '');
  assert.match(text, /data-part="selection"[^>]*>n-b</);
  assert.match(text, /data-part="nodes"[^>]*>3</);
  assert.equal(live(), 0);
  assert.equal(queries, 0);
  assert.equal(controller.getSnapshot(), before);
}
