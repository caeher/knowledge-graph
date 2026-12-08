import { createD3ForceLayout } from '@knowledge-graph/layout-d3-force';
import { createForceAtlas2Layout } from '@knowledge-graph/layout-force-atlas2';
import { createAnalyticsProvider } from '@knowledge-graph/provider-analytics';
import { createCommunityProvider } from '@knowledge-graph/provider-communities';

export const analytics = createAnalyticsProvider();
export const communities = createCommunityProvider();
export const d3Force = createD3ForceLayout();
export const forceAtlas2 = createForceAtlas2Layout();
