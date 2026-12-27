import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { Badge, Button, Card } from '../../src/components/ui';

describe('Design System UI primitives', () => {
  it('renders Button variants and handles click/disabled states', () => {
    const onClick = jest.fn();
    const { rerender } = render(
      <Button variant="secondary" onClick={onClick}>
        Cancel
      </Button>
    );

    const btn = screen.getByRole('button', { name: 'Cancel' });
    expect(btn).toHaveAttribute('type', 'button');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button variant="danger" disabled onClick={onClick}>
        Delete
      </Button>
    );
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
  });

  it('renders Badge and Card primitives', () => {
    render(
      <Card data-testid="card">
        <Badge tone="success">Ready</Badge>
      </Card>
    );

    expect(screen.getByTestId('card')).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });
});
