/**
 * Phase 13 supporting pages: content for the canonical client-care, brand and policy routes.
 *
 * Rules for this file (see docs/SUPPORTING_PAGES_ARCHITECTURE.md):
 * - No invented business facts: no founding history, artisans, materials, sustainability claims,
 *   contact details, delivery times, charges, return windows or legal terms. Where the owner has
 *   not confirmed something, the page says it is pending.
 * - Statements about what this website does (what it stores on the device, what is connected)
 *   describe the current code and are kept in step with it.
 * - Policy pages are foundations marked "Awaiting approval"; they are not legal advice and are
 *   not in force.
 *
 * kind: 'editorial' (brand pages), 'support' (client care, shares the care navigation) or
 * 'policy' (legal foundations). `body` names a special renderer in pages/content.
 */

export const CLIENT_CARE_LINKS = Object.freeze([
  { to: '/assistance', label: 'Personal Assistance' },
  { to: '/faq', label: 'Frequently Asked Questions' },
  { to: '/shipping-info', label: 'Delivery & Packaging' },
  { to: '/returns', label: 'Returns & Exchanges' },
  { to: '/payment-info', label: 'Shopping & Payments' },
  { to: '/care', label: 'Quality, Materials & Care' },
  { to: '/size-guide', label: 'Size Guide' },
]);

export const POLICY_LINKS = Object.freeze([
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms of Use' },
  { to: '/cookies', label: 'Cookie Preferences' },
  { to: '/accessibility', label: 'Accessibility Statement' },
]);

const PENDING = 'This information has not been confirmed yet and will be published here.';

/** What this storefront keeps on the visitor's device today (kept in step with the code). */
export const DEVICE_STORAGE = Object.freeze([
  [
    'Shopping bag',
    'Local storage',
    'The pieces, finishes, sizes and quantities you add. No prices or personal details.',
  ],
  ['Wishlist', 'Local storage', 'The pieces you save.'],
  [
    'Recently viewed',
    'Session storage',
    'Up to the last few product pages you opened in this tab.',
  ],
  [
    'Opening animation',
    'Session storage',
    'Whether the opening animation has already played in this tab.',
  ],
]);

export const supportingPages = Object.freeze({
  '/story': {
    kind: 'editorial',
    eyebrow: 'Our Brand Story',
    breadcrumb: 'Our Brand Story',
    title: 'Beauty in Every Detail.',
    intro: 'An appreciation for the little things that make jewellery extraordinary.',
    body: 'story',
    sections: [
      {
        heading: 'Our story is being written',
        paragraphs: [
          'Who we are, how our pieces are designed and finished, and what they are made from will be told here once each detail has been confirmed. We would rather tell it accurately than quickly.',
          'Until then, the collection itself is the best introduction: pieces chosen for proportion, comfort and a finish you will want to wear every day.',
        ],
      },
    ],
    links: [
      { to: '/new-arrivals', label: 'Explore New Arrivals' },
      { to: '/collections', label: 'Browse the Collections' },
    ],
  },
  '/lookbook': {
    kind: 'editorial',
    eyebrow: 'Style Edit',
    title: 'Style Edit & Lookbook',
    intro: 'Ideas for wearing and layering, drawn from our campaign photography.',
    body: 'lookbook',
    sections: [],
  },
  '/assistance': {
    kind: 'support',
    eyebrow: 'Client care',
    title: 'Personal Assistance',
    intro: 'Help with choosing a piece, sizing, your bag and checkout.',
    body: 'contact',
    sections: [
      {
        heading: 'How to reach us',
        paragraphs: [
          'Our contact details and hours have not been published yet. They will appear here, and on every client-care page, as soon as they are confirmed.',
        ],
      },
    ],
  },
  '/faq': {
    kind: 'support',
    eyebrow: 'Client care',
    title: 'Frequently Asked Questions',
    intro:
      'Answers about shopping on this preview storefront. Where a policy is not yet confirmed, we say so.',
    body: 'faq',
    sections: [],
  },
  '/shipping-info': {
    kind: 'support',
    eyebrow: 'Client care',
    title: 'Delivery & Packaging',
    intro: 'How delivery and packaging will work.',
    sections: [
      {
        heading: 'Where we deliver',
        paragraphs: [
          'Checkout accepts delivery addresses in India. Whether a particular PIN code can be served will be confirmed once delivery is connected.',
        ],
      },
      {
        heading: 'Delivery charges and times',
        paragraphs: [
          PENDING,
          'No delivery charge is added to your bag or checkout in this preview.',
        ],
      },
      { heading: 'Packaging', paragraphs: [PENDING] },
      { heading: 'Order tracking', paragraphs: [PENDING] },
    ],
  },
  '/returns': {
    kind: 'support',
    eyebrow: 'Client care',
    title: 'Returns & Exchanges',
    intro: 'Our returns and exchanges policy.',
    sections: [
      { heading: 'Returns', paragraphs: [PENDING] },
      { heading: 'Exchanges and resizing', paragraphs: [PENDING] },
      { heading: 'Damaged or incorrect pieces', paragraphs: [PENDING] },
    ],
  },
  '/payment-info': {
    kind: 'support',
    eyebrow: 'Client care',
    title: 'Shopping & Payments',
    intro: 'How shopping and payment work on this storefront.',
    sections: [
      {
        heading: 'Prices',
        paragraphs: [
          'Prices are shown in Indian rupees. The prices on this preview storefront are illustrative; the final payable amount will be confirmed before payment.',
        ],
      },
      {
        heading: 'Payment',
        paragraphs: [
          'Online card, UPI and net-banking payment are not connected yet. When Pay Later ordering is enabled, you can place an order with payment pending and our team will contact you about payment and delivery. This website never asks for card numbers, CVV, UPI PIN, banking passwords or one-time passwords.',
          'Additional online payment methods will be listed here once a payment gateway is connected.',
        ],
      },
      { heading: 'Invoices and taxes', paragraphs: [PENDING] },
    ],
  },
  '/care': {
    kind: 'support',
    eyebrow: 'Client care',
    title: 'Quality, Materials & Care',
    intro: 'Simple habits that help fashion jewellery keep its finish for longer.',
    body: 'care',
    sections: [
      {
        heading: 'Materials',
        paragraphs: [
          'Material details for each piece are being verified. Until they are confirmed, product pages mark their material lines as illustrative.',
        ],
      },
      {
        heading: 'Everyday care',
        list: [
          'Put jewellery on last, after perfume, lotion, hairspray and make-up have dried.',
          'Take it off before swimming, bathing, exercise, cleaning or sleeping.',
          'Keep it away from water, sweat and household chemicals where you can.',
          'After wearing, wipe each piece gently with a soft, dry, lint-free cloth.',
        ],
      },
      {
        heading: 'Storing your pieces',
        list: [
          'Store each piece separately in a soft pouch or a lined box so pieces do not scratch or tangle.',
          'Keep them somewhere cool and dry, away from direct sunlight and humidity.',
          'Fasten chains before storing them to prevent knots.',
        ],
      },
      {
        heading: 'Cleaning',
        list: [
          'Avoid abrasive cloths, polishes, harsh chemicals and ultrasonic cleaners, which can wear away plated or coated finishes.',
          'If a piece needs more than a dry wipe, ask us first: guidance for specific finishes will be added once materials are confirmed.',
        ],
      },
    ],
  },
  '/size-guide': {
    kind: 'support',
    eyebrow: 'Client care',
    title: 'Size Guide',
    intro: 'How to measure for rings, necklaces, bracelets, bangles and hoops.',
    body: 'size-guide',
    sections: [],
  },
  '/privacy': {
    kind: 'policy',
    eyebrow: 'Legal',
    title: 'Privacy Policy',
    intro: 'How this website handles information about you.',
    body: 'privacy',
    sections: [
      {
        heading: 'What we collect',
        paragraphs: [
          'When you create an account or place an order, we store the contact details, delivery address and order information needed to fulfil your purchase. Online card payment is not collected on this website yet. Pay Later orders record payment as pending until our team confirms collection.',
          'This website does not use analytics, advertising or tracking services.',
        ],
      },
      {
        heading: 'Information kept on your device',
        paragraphs: [
          'To remember your bag and wishlist, the website keeps a small amount of information in your browser. You can clear it at any time through your browser settings.',
        ],
      },
      {
        heading: 'Further detail',
        paragraphs: [
          'A fuller privacy notice — who is responsible for your data, retention periods, processors and your rights — will be expanded here as additional payment and notification services are connected.',
        ],
      },
    ],
  },
  '/terms': {
    kind: 'policy',
    eyebrow: 'Legal',
    title: 'Terms of Use',
    intro: 'The terms that will apply to using this website and buying from it.',
    sections: [
      {
        heading: 'This is a preview',
        paragraphs: [
          'This storefront may operate in preview or limited-commerce mode. Product details should be treated as current catalogue information. Orders placed with Pay Later are confirmed with payment pending until our team arranges collection.',
        ],
      },
      { heading: 'Terms of sale', paragraphs: [PENDING] },
      { heading: 'Use of this website', paragraphs: [PENDING] },
    ],
  },
  '/cookies': {
    kind: 'policy',
    eyebrow: 'Legal',
    title: 'Cookie Preferences',
    intro: 'Cookies and similar storage used by this website.',
    body: 'privacy',
    sections: [
      {
        heading: 'Cookies',
        paragraphs: [
          'This preview storefront does not set cookies and does not use analytics, advertising or tracking technologies, so there are no cookie preferences to choose.',
          'It uses your browser’s local and session storage only for the features listed below.',
        ],
      },
      {
        heading: 'If this changes',
        paragraphs: [
          'If cookies or similar technologies that need your consent are introduced, this page will explain them and let you choose before they are used.',
        ],
      },
    ],
  },
  '/accessibility': {
    kind: 'policy',
    eyebrow: 'Legal',
    title: 'Accessibility Statement',
    intro: 'Our approach to making this website usable for everyone.',
    sections: [
      {
        heading: 'Our target',
        paragraphs: [
          'We are designing this website to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA.',
        ],
      },
      {
        heading: 'How we check',
        paragraphs: [
          'Pages are tested with automated accessibility checks and by hand with a keyboard, at screen sizes from 320 pixels wide. Automated checks find only some problems, so passing them is not a claim of full conformance.',
          'The website respects your device’s reduced-motion setting.',
        ],
      },
      {
        heading: 'Known limitations',
        paragraphs: [
          'Testing with screen readers and by people with disabilities has not been completed yet. A formal conformance statement will follow that review.',
        ],
      },
      {
        heading: 'Feedback',
        paragraphs: [
          'A way to report accessibility problems will be published here with our contact details.',
        ],
      },
    ],
  },
});

/** FAQ groups. Answers state only what is true of this website today, or that it is pending. */
export const FAQ_GROUPS = Object.freeze([
  {
    id: 'shopping',
    title: 'Shopping',
    items: [
      [
        'Can I place an order?',
        'Not yet. You can add pieces to your bag and go through checkout, but ordering and payment are not connected, so no order is placed and nothing is charged.',
      ],
      [
        'Will my bag be saved?',
        'Yes, on this device and browser. Your bag is kept in your browser until you remove the pieces or clear your browser data.',
      ],
      [
        'Why can’t I check out with some pieces in my bag?',
        'A piece that is no longer available is kept in your bag with a note. Remove it to continue to checkout.',
      ],
    ],
  },
  {
    id: 'product',
    title: 'Product information',
    items: [
      [
        'What are the pieces made of?',
        'Material details are being verified. Until they are confirmed, product pages mark material lines as illustrative.',
      ],
      [
        'Are the prices and photographs final?',
        'Catalogue prices shown at checkout are validated by the server when you place an order. Delivery and tax may still be confirmed by the team for Pay Later orders before final collection.',
      ],
    ],
  },
  {
    id: 'sizing',
    title: 'Sizing',
    items: [
      [
        'How do I find my ring size?',
        'Our size guide explains how to measure. Verified size charts have not been published yet, so the guide does not convert between sizing systems.',
      ],
      [
        'Does my wishlist remember the size I chose?',
        'No. The wishlist saves the piece itself; you choose the finish and size when you add it to your bag.',
      ],
    ],
  },
  {
    id: 'delivery',
    title: 'Delivery',
    items: [
      [
        'Where do you deliver?',
        'Checkout accepts addresses in India. Serviceable PIN codes will be confirmed once delivery is connected.',
      ],
      [
        'How much does delivery cost and how long does it take?',
        'Delivery charges and times have not been confirmed yet.',
      ],
    ],
  },
  {
    id: 'returns',
    title: 'Returns',
    items: [
      [
        'Can I return or exchange a piece?',
        'Our returns and exchanges policy has not been confirmed yet.',
      ],
    ],
  },
  {
    id: 'payments',
    title: 'Payments',
    items: [
      [
        'Which payment methods do you accept?',
        'Payment is not connected yet. Accepted methods will be listed once it is.',
      ],
      [
        'Will you ever ask for my card PIN or a one-time password?',
        'This website never asks for card numbers, CVV, UPI PIN, banking passwords or one-time passwords. Payment, once connected, will be completed with the payment provider.',
      ],
    ],
  },
  {
    id: 'account',
    title: 'Account',
    items: [
      [
        'Can I create an account?',
        'Not yet. Account screens are available to preview, but sign-in and registration are not connected.',
      ],
    ],
  },
]);

export const CONTACT_TOPICS = Object.freeze([
  { value: 'choosing', label: 'Choosing a piece' },
  { value: 'sizing', label: 'Sizing' },
  { value: 'order', label: 'Bag and checkout' },
  { value: 'care', label: 'Care' },
  { value: 'other', label: 'Something else' },
]);
