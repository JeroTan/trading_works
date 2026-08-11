// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StatusToast } from './StatusToast';

afterEach(cleanup);

describe('StatusToast', () => {
  it('shows nonblocking status with retry and dismiss controls', () => {
    const onRetry = vi.fn();
    const onDismiss = vi.fn();

    render(
      <StatusToast
        message="Setting could not be saved."
        onRetry={onRetry}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole('status').textContent).toContain('Setting could not be saved.');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss status' }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
