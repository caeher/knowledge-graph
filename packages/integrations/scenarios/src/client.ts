import assert from 'node:assert/strict';

import { createScenarioController } from './fixtures.js';
import type {
  MountedProbe,
  MountProbe,
  ProbePart,
  ProbeSetup,
} from './probe.js';

export interface ClientScenario {
  readonly name: string;
  readonly run: (mount: MountProbe) => Promise<void>;
}

const INPUTS = { key: 'one', term: '' };

/** Cada framework actualiza el DOM a su ritmo: se reintenta hasta que cumpla. */
async function eventually(check: () => void): Promise<void> {
  const deadline = Date.now() + 5_000;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() > deadline) {
        throw error;
      }
    }
  }
}

function shows(
  probe: MountedProbe,
  expected: Partial<Record<ProbePart, string>>,
): Promise<void> {
  return eventually(() => {
    for (const [part, text] of Object.entries(expected)) {
      const element = probe.element.querySelector(`[data-part="${part}"]`);
      assert.equal(element?.textContent, text, part);
    }
  });
}

async function withProbe(
  mount: MountProbe,
  setup: ProbeSetup,
  run: (probe: MountedProbe) => Promise<void>,
): Promise<void> {
  const probe = await mount(setup);
  try {
    await run(probe);
  } finally {
    probe.destroy();
  }
}

/** Consultas que se responden a mano. */
function manualQueries() {
  const calls: {
    readonly key: string;
    readonly signal: AbortSignal;
    readonly answer: (value: string) => void;
  }[] = [];
  const query: ProbeSetup['query'] = (_controller, signal, key) =>
    new Promise((answer) => calls.push({ key, signal, answer }));
  return { calls, query };
}

const ignoreRender = (): void => undefined;

export const CLIENT_SCENARIOS: readonly ClientScenario[] = [
  {
    name: 'updates only the parts whose value changes',
    run(mount) {
      const { controller } = createScenarioController();
      const renders = { selection: 0, zoom: 0, nodes: 0 };
      const setup: ProbeSetup = {
        controller,
        inputs: INPUTS,
        query: () => Promise.resolve('ok'),
        onRender(part) {
          renders[part] += 1;
        },
      };
      return withProbe(mount, setup, async (probe) => {
        await shows(probe, {
          selection: '',
          zoom: '1',
          nodes: '3',
          query: 'success:ok',
        });
        const before = { ...renders };
        controller.dispatch({ type: 'set-viewport', viewport: { zoom: 4 } });
        await shows(probe, { selection: '', zoom: '4', nodes: '3' });
        assert.deepEqual(renders, { ...before, zoom: before.zoom + 1 });
        controller.batch([
          { type: 'select', nodeIds: ['n-a'] },
          { type: 'hide', nodeIds: ['n-b'] },
        ]);
        await shows(probe, { selection: 'n-a', zoom: '4', nodes: '2' });
      });
    },
  },
  {
    name: 'cancels a query when its parameters change',
    run(mount) {
      const { controller } = createScenarioController();
      const { calls, query } = manualQueries();
      const setup = {
        controller,
        inputs: INPUTS,
        query,
        onRender: ignoreRender,
      };
      return withProbe(mount, setup, async (probe) => {
        await shows(probe, { query: 'loading:' });
        // Un cambio ajeno a la consulta no la repite.
        probe.update({ key: 'one', term: 'bob' });
        await shows(probe, { results: 'n-b' });
        assert.deepEqual(
          calls.map((call) => call.key),
          ['one'],
        );
        probe.update({ key: 'two', term: 'bob' });
        await eventually(() => {
          assert.deepEqual(
            calls.map((call) => [call.key, call.signal.aborted]),
            [
              ['one', true],
              ['two', false],
            ],
          );
        });
        calls[1]?.answer('fresh');
        calls[0]?.answer('stale');
        await shows(probe, { query: 'success:fresh' });
      });
    },
  },
  {
    name: 'releases subscriptions and queries when destroyed',
    async run(mount) {
      const { controller, live } = createScenarioController();
      const { calls, query } = manualQueries();
      const setup = {
        controller,
        inputs: INPUTS,
        query,
        onRender: ignoreRender,
      };
      await withProbe(mount, setup, async (probe) => {
        await shows(probe, { query: 'loading:' });
        assert.ok(live() > 0, 'the probe must subscribe');
        assert.equal(calls[0]?.signal.aborted, false);
      });
      await eventually(() => {
        assert.equal(live(), 0);
        assert.equal(calls.length, 1);
        assert.equal(calls[0]?.signal.aborted, true);
      });
    },
  },
  {
    name: 'reports synchronous failures as query errors',
    run(mount) {
      const { controller } = createScenarioController();
      const setup: ProbeSetup = {
        controller,
        inputs: INPUTS,
        query: () => {
          throw new Error('sync');
        },
        onRender: ignoreRender,
      };
      return withProbe(mount, setup, (probe) =>
        shows(probe, { query: 'error:Error: sync' }),
      );
    },
  },
  {
    name: 'searches again when the text changes',
    run(mount) {
      const { controller } = createScenarioController();
      const setup: ProbeSetup = {
        controller,
        inputs: { key: 'one', term: 'love' },
        query: () => Promise.resolve('ok'),
        onRender: ignoreRender,
      };
      return withProbe(mount, setup, async (probe) => {
        await shows(probe, { results: 'n-a' });
        probe.update({ key: 'one', term: 'bob' });
        await shows(probe, { results: 'n-b' });
      });
    },
  },
];
