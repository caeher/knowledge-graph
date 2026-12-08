import { createBasicLayoutProvider } from '@knowledge-graph/layout-basic';
import { createD3ForceLayout } from '@knowledge-graph/layout-d3-force';
import { createForceAtlas2Layout } from '@knowledge-graph/layout-force-atlas2';
import { createFruchtermanReingoldLayout } from '@knowledge-graph/layout-fruchterman-reingold';

/** Los mismos providers en la página y en el worker. */
export const basicLayout = createBasicLayoutProvider();
export const d3ForceLayout = createD3ForceLayout();
export const forceAtlas2Layout = createForceAtlas2Layout();
export const fruchtermanReingoldLayout = createFruchtermanReingoldLayout();
