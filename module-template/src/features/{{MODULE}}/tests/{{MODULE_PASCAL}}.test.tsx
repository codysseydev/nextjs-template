import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vite-plus/test';

import { {{MODULE_PASCAL}} } from '../{{MODULE_PASCAL}}';

const NAME = '{{MODULE_PASCAL}}';

describe(NAME, () => {
  it('renders a named section with its heading', () => {
    render(<{{MODULE_PASCAL}} />);

    expect(screen.getByRole('region', { name: NAME }).textContent).toContain(NAME);
    expect(screen.getByRole('heading', { level: 2, name: NAME }).textContent).toBe(NAME);
  });
});
