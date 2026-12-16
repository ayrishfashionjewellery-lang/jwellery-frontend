import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import OrderDetailView from '../pages/account/OrderDetailView.jsx';
import {
  cancelledOrder,
  cancellableOrder,
  processingOrder,
  shippedOrder,
} from '../pages/account/orderDetailFixtures.js';

function mount(order, canCancel = false) {
  return render(
    <MemoryRouter>
      <OrderDetailView
        order={order}
        canCancel={canCancel}
        onCancel={async () => {}}
        cancelling={false}
        cancelError={null}
      />
    </MemoryRouter>,
  );
}

describe('OrderDetailView hierarchy', () => {
  it('places products above tracking and uses a compact order header', () => {
    mount(processingOrder);
    const detail = screen.getByTestId('order-detail');
    const heading = within(detail).getByRole('heading', { name: 'Order details' });
    const products = within(detail).getByRole('heading', { name: 'Ordered products' });
    const track = within(detail).getByTestId('order-tracking-timeline');
    const productSection = products.closest('section');
    const orderRef = within(detail).getByTestId('order-number');

    expect(heading.compareDocumentPosition(products) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(productSection.compareDocumentPosition(track) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(orderRef).toHaveTextContent('AJ-20261216-0001');
    expect(orderRef.tagName).not.toBe('H1');
    expect(within(detail).getByText('Finish: Yellow gold · Size: 12')).toBeInTheDocument();
    expect(within(detail).getByRole('link', { name: 'View Product' })).toHaveAttribute(
      'href',
      '/products/aurum-ring',
    );
    expect(within(track).getByTestId('order-status-message')).toHaveTextContent(/preparing your order/i);
    expect(within(detail).queryByTestId('order-cancel-open')).not.toBeInTheDocument();
  });

  it('shows continuous five-stage tracking and delivery summary for shipped orders', () => {
    mount(shippedOrder);
    const track = screen.getByTestId('order-tracking-timeline');
    expect(track).not.toHaveAttribute('data-cancelled');
    expect(within(track).getByTestId('tracking-stage-shipped')).toHaveAttribute('data-state', 'current');
    expect(within(track).getByTestId('tracking-stage-delivered')).toHaveAttribute('data-state', 'upcoming');
    expect(screen.getByText('BlueDart')).toBeInTheDocument();
    expect(screen.getByText('BD123456789IN')).toBeInTheDocument();
    expect(screen.queryByText('To be confirmed')).not.toBeInTheDocument();
  });

  it('terminates cancelled orders and keeps cancel actions eligibility-gated', () => {
    const { unmount } = mount(cancelledOrder);
    const track = screen.getByTestId('order-tracking-timeline');
    expect(track).toHaveAttribute('data-cancelled', 'true');
    expect(within(track).getByTestId('tracking-stage-cancelled')).toBeInTheDocument();
    expect(within(track).queryByTestId('tracking-stage-shipped')).not.toBeInTheDocument();
    expect(screen.getByTestId('cancellation-reason')).toHaveTextContent(
      'We cannot deliver to this location.',
    );
    unmount();

    mount(cancellableOrder, true);
    expect(screen.getByTestId('order-cancel-open')).toBeInTheDocument();
  });
});

