import { useMemo, useState } from 'react';

import PageMeta from '../../components/seo/PageMeta.jsx';
import { ROBOTS_PRIVATE } from '../../config/site.js';
import { Container } from '../../components/layout';

import OrderDetailView from './OrderDetailView.jsx';
import {
  cancelledOrder,
  cancellableOrder,
  processingOrder,
  shippedOrder,
} from './orderDetailFixtures.js';

const FIXTURES = {
  processing: processingOrder,
  shipped: shippedOrder,
  cancelled: cancelledOrder,
  cancellable: cancellableOrder,
};

/**
 * Dev-only visual harness for Order Details layout refinement.
 * Gated by the same DESIGN_SYSTEM_ENABLED route registration.
 */
export default function OrderDetailPreviewPage() {
  const [key, setKey] = useState('processing');
  const order = useMemo(() => FIXTURES[key] ?? processingOrder, [key]);

  return (
    <>
      <PageMeta title="Order details preview" robots={ROBOTS_PRIVATE} />
      <Container>
        <div style={{ paddingBlock: '1.5rem', display: 'grid', gap: '1rem' }}>
          <label style={{ display: 'inline-flex', gap: '0.75rem', alignItems: 'center' }}>
            Fixture
            <select value={key} onChange={(event) => setKey(event.target.value)}>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="cancelled">Cancelled</option>
              <option value="cancellable">Cancellable</option>
            </select>
          </label>
          <OrderDetailView
            order={order}
            canCancel={Boolean(order.canCancel)}
            onCancel={async () => {}}
            cancelling={false}
            cancelError={null}
          />
        </div>
      </Container>
    </>
  );
}
