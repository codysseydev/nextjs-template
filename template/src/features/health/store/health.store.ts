import { createStore } from '@xstate/store';

import { HealthStoreEvent } from '../types/health.enums';

// Client-only UI state of the health view. It holds no server data (DATA-021).
export const healthStore = createStore({
  context: { isDetailsOpen: false },
  on: {
    [HealthStoreEvent.DetailsToggled]: (context) => ({
      ...context,
      isDetailsOpen: !context.isDetailsOpen,
    }),
    [HealthStoreEvent.ViewLeft]: (context) => ({ ...context, isDetailsOpen: false }),
  },
});

// The store's whole public surface. Only this file sends events to the store (DATA-028).
export const healthActions = {
  detailsToggled: () => healthStore.send({ type: HealthStoreEvent.DetailsToggled }),
  viewLeft: () => healthStore.send({ type: HealthStoreEvent.ViewLeft }),
};

export const selectIsDetailsOpen = (snapshot: ReturnType<typeof healthStore.getSnapshot>) =>
  snapshot.context.isDetailsOpen;
