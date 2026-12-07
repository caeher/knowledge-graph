import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';

import type {
  CommunityDetectInput,
  CommunityDetectionResult,
} from './community-types.js';

export interface CommunityProvider extends Provider<'community'> {
  detect(
    input: CommunityDetectInput,
    ctx: ProcessingContext,
  ): Promise<CommunityDetectionResult>;
}
