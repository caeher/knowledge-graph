import '@angular/compiler';
import { mergeApplicationConfig } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  provideServerRendering,
  renderApplication,
} from '@angular/platform-server';
import { runServerScenario } from '@caeher/knowledge-graph-integration-scenarios';
import { it } from 'vitest';

import { createProbe } from './probe.js';

it('renders on the server without subscribing or changing state', () =>
  runServerScenario((setup) => {
    const { component, config } = createProbe(setup);
    const serverConfig = mergeApplicationConfig(config, {
      providers: [provideServerRendering()],
    });
    return renderApplication(
      (context) => bootstrapApplication(component, serverConfig, context),
      { document: '<html><body><app-root></app-root></body></html>' },
    );
  }));
