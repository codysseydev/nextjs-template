import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vite-plus/test';

import { ErrorState } from '../ErrorState';

describe('ErrorState', () => {
  it('is an alert with the default message', () => {
    render(<ErrorState />);

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
  });

  it('shows the message and the action it is given', () => {
    render(
      <ErrorState message="The server had a problem.">
        <button type="button">Retry</button>
      </ErrorState>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('The server had a problem.');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
