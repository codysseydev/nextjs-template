import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vite-plus/test';

import { FetchingIndicator } from '../FetchingIndicator';

describe('FetchingIndicator', () => {
  it('keeps its live region and leaves it empty when idle', () => {
    render(<FetchingIndicator isFetching={false} />);

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('fills the same live region while fetching', () => {
    const { rerender } = render(<FetchingIndicator isFetching={false} label="Checking" />);
    const region = screen.getByRole('status');

    rerender(<FetchingIndicator isFetching label="Checking" />);

    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('Checking...');
  });
});
