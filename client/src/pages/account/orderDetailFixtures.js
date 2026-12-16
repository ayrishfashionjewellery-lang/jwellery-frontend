/** Shared fixtures for Order Details UI tests and local visual preview. */

const image = {
  url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
  alt: 'Aurum Ring',
};

export const processingOrder = {
  id: '11111111-1111-4111-8111-111111111111',
  orderNumber: 'AJ-20261216-0001',
  placedAt: '2026-12-16T10:00:00.000Z',
  orderState: 'confirmed',
  paymentState: 'pending',
  fulfilmentState: 'processing',
  refundState: 'none',
  paymentMethod: 'pay_later',
  amountPaidPaise: 0,
  sandbox: false,
  shippingConfirmation: 'pending_team',
  taxConfirmation: 'pending_team',
  chargeConfirmation: { chargesDetermined: false },
  canCancel: false,
  contact: { fullName: 'Aanya Sharma', mobile: '+91 98765 43210' },
  deliveryAddress: {
    line1: '12 Lakeview Road',
    area: 'Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    pinCode: '560038',
    country: 'IN',
  },
  totals: {
    merchandiseSubtotalPaise: 250000,
    shippingPaise: 0,
    taxPaise: 0,
    discountPaise: 0,
    payablePaise: 250000,
    currency: 'INR',
  },
  lines: [
    {
      variantId: 'v1',
      productName: 'Aurum Ring',
      slug: 'aurum-ring',
      categoryName: 'Rings',
      quantity: 1,
      unitPricePaise: 250000,
      lineSubtotalPaise: 250000,
      options: { finish: 'Yellow gold', size: '12' },
      image,
    },
  ],
  tracking: {
    stages: [
      { id: 'confirmed', label: 'Order Confirmed', state: 'completed', at: '2026-12-16T10:00:00.000Z' },
      { id: 'processing', label: 'Processing', state: 'current', at: '2026-12-16T11:30:00.000Z' },
      { id: 'packed', label: 'Packed', state: 'upcoming', at: null },
      { id: 'shipped', label: 'Shipped', state: 'upcoming', at: null },
      { id: 'delivered', label: 'Delivered', state: 'upcoming', at: null },
    ],
    currentStageId: 'processing',
    statusMessage: "We're preparing your order with care.",
    cancelled: null,
  },
  activity: [
    { event: 'placed', label: 'Order placed', at: '2026-12-16T10:00:00.000Z', message: null },
    {
      event: 'fulfilment-processing',
      label: 'Processing started',
      at: '2026-12-16T11:30:00.000Z',
      message: null,
    },
  ],
  shipment: null,
};

export const shippedOrder = {
  ...processingOrder,
  id: '33333333-3333-4333-8333-333333333333',
  orderNumber: 'AJ-20261216-0003',
  fulfilmentState: 'shipped',
  canCancel: false,
  chargeConfirmation: {
    chargesDetermined: true,
    shippingPaise: 9900,
    taxPaise: 4500,
    payablePaise: 264400,
    outstandingPaise: 264400,
  },
  shippingConfirmation: 'confirmed',
  taxConfirmation: 'confirmed',
  shipment: {
    carrierReference: 'BlueDart',
    trackingReference: 'BD123456789IN',
    shippedAt: '2026-12-17T09:00:00.000Z',
  },
  tracking: {
    stages: [
      { id: 'confirmed', label: 'Order Confirmed', state: 'completed', at: '2026-12-16T10:00:00.000Z' },
      { id: 'processing', label: 'Processing', state: 'completed', at: '2026-12-16T11:30:00.000Z' },
      { id: 'packed', label: 'Packed', state: 'completed', at: '2026-12-16T16:00:00.000Z' },
      { id: 'shipped', label: 'Shipped', state: 'current', at: '2026-12-17T09:00:00.000Z' },
      { id: 'delivered', label: 'Delivered', state: 'upcoming', at: null },
    ],
    currentStageId: 'shipped',
    statusMessage: 'Your order is on its way.',
    cancelled: null,
  },
  activity: [
    { event: 'placed', label: 'Order placed', at: '2026-12-16T10:00:00.000Z', message: null },
    {
      event: 'fulfilment-shipped',
      label: 'Order shipped',
      at: '2026-12-17T09:00:00.000Z',
      message: 'Handed to BlueDart',
    },
  ],
};

export const cancelledOrder = {
  ...processingOrder,
  id: '22222222-2222-4222-8222-222222222222',
  orderNumber: 'AJ-20261216-0002',
  orderState: 'cancelled',
  fulfilmentState: 'unfulfilled',
  cancellationReason: 'We cannot deliver to this location.',
  cancelledBy: 'admin',
  cancelledAt: '2026-12-15T12:00:00.000Z',
  canCancel: false,
  tracking: {
    stages: [
      { id: 'confirmed', label: 'Order Confirmed', state: 'completed', at: '2026-12-15T10:00:00.000Z' },
    ],
    currentStageId: 'cancelled',
    statusMessage: 'Your order has been cancelled.',
    cancelled: {
      at: '2026-12-15T12:00:00.000Z',
      by: 'admin',
      reason: 'We cannot deliver to this location.',
      reasonCode: 'location_not_serviceable',
    },
  },
  activity: [
    { event: 'placed', label: 'Order placed', at: '2026-12-15T10:00:00.000Z', message: null },
    {
      event: 'cancelled',
      label: 'Order cancelled',
      at: '2026-12-15T12:00:00.000Z',
      message: 'We cannot deliver to this location.',
    },
  ],
};

export const cancellableOrder = {
  ...processingOrder,
  id: '44444444-4444-4444-8444-444444444444',
  orderNumber: 'AJ-20261216-0004',
  fulfilmentState: 'unfulfilled',
  canCancel: true,
  tracking: {
    stages: [
      { id: 'confirmed', label: 'Order Confirmed', state: 'current', at: '2026-12-16T10:00:00.000Z' },
      { id: 'processing', label: 'Processing', state: 'upcoming', at: null },
      { id: 'packed', label: 'Packed', state: 'upcoming', at: null },
      { id: 'shipped', label: 'Shipped', state: 'upcoming', at: null },
      { id: 'delivered', label: 'Delivered', state: 'upcoming', at: null },
    ],
    currentStageId: 'confirmed',
    statusMessage: 'Your order has been successfully placed.',
    cancelled: null,
  },
};
