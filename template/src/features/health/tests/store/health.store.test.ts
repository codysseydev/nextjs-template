// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { healthActions, healthStore, selectIsDetailsOpen } from '../../store/health.store';

beforeEach(() => {
  healthActions.viewLeft();
});

describe('health store', () => {
  it('starts with the details closed', () => {
    expect(selectIsDetailsOpen(healthStore.getSnapshot())).toBe(false);
  });

  it('opens and closes the details when toggled', () => {
    healthActions.detailsToggled();
    expect(selectIsDetailsOpen(healthStore.getSnapshot())).toBe(true);

    healthActions.detailsToggled();
    expect(selectIsDetailsOpen(healthStore.getSnapshot())).toBe(false);
  });

  it('closes the details when the view is left', () => {
    healthActions.detailsToggled();

    healthActions.viewLeft();

    expect(selectIsDetailsOpen(healthStore.getSnapshot())).toBe(false);
  });
});
