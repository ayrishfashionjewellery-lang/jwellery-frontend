/**
 * Ayrish Jewels admin identity. Colours and font stacks align with
 * `@jewellery/shared/styles/tokens.css`.
 */
export const adminBrand = Object.freeze({
  id: 'ayrishjewels',
  wordmark: 'AYRISH JEWELS',
  descriptor: 'Admin',
  storeName: 'Ayrish Jewels',
  portalTitle: 'Ayrish Jewels Admin',
  fullName: 'Ayrish Jewels Admin',
  name: 'Ayrish Jewels Admin',
  titleSeparator: ' · ',
  approvedMarket: 'India',
  approvedCurrency: 'INR',
  guestCheckoutEnabled: true,
});

/** Formats a page `<title>` string for the admin application. */
export function adminPageTitle(sectionTitle) {
  return sectionTitle
    ? `${sectionTitle}${adminBrand.titleSeparator}${adminBrand.fullName}`
    : adminBrand.fullName;
}
