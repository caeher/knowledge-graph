import { useEffect } from 'react';

import { useInteractionController } from './use-controller.js';
import { useInteractionSelector } from './use-selector.js';

export function useInteractionSearch(query: string): readonly string[] {
  const controller = useInteractionController();
  useEffect(() => {
    controller.search(query);
  }, [controller, query]);
  return useInteractionSelector((state) => state.searchResults);
}
