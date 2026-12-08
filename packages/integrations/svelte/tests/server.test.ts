import { runServerScenario } from '@caeher/knowledge-graph-integration-scenarios';
import { render } from 'svelte/server';
import { it } from 'vitest';

import Probe from './Probe.svelte';

it('renders on the server without subscribing or changing state', () =>
  runServerScenario((setup) => render(Probe, { props: { setup } }).body));
