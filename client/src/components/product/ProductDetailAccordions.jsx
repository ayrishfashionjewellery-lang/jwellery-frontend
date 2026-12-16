import { Link } from 'react-router';

import { Accordion, AccordionItem } from '../overlays';

import styles from './product.module.css';

/**
 * Structured details on the shared WAI-ARIA accordion. Real catalogue information only: no
 * purity, carat, grading, hallmarking, warranty, delivery times or return periods are stated.
 * Where the business has not supplied information yet, the section says so and points to the
 * existing honest preview page for that topic.
 */
export default function ProductDetailAccordions({ detail, variant, selectionSummary }) {
  const { product, sizeSystem, materials } = detail;
  const live = detail.source === 'live';
  const hasSizes = detail.options.some((option) => option.kind === 'size');
  const verifiedRows = materials?.verified
    ? [
        ['Base material', materials.baseMaterial],
        ['Plating', materials.plating],
        ['Finish', materials.finish],
        ['Decorative stones', materials.decorativeStones],
      ].filter(([, value]) => value)
    : [];
  return (
    <Accordion className={styles.accordions}>
      <AccordionItem title="Product Details" headingLevel="h2" defaultOpen>
        <dl className={styles.specs}>
          <div>
            <dt>Category</dt>
            <dd>
              {product.category}
              {product.subcategory ? ` · ${product.subcategory}` : ''}
            </dd>
          </div>
          {product.material && (
            <div>
              <dt>As listed</dt>
              <dd>{product.material}</dd>
            </div>
          )}
          {verifiedRows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          {selectionSummary && (
            <div>
              <dt>Your selection</dt>
              <dd>{selectionSummary}</dd>
            </div>
          )}
          {variant?.sku && (
            <div>
              <dt>Reference</dt>
              <dd data-testid="variant-sku">{variant.sku}</dd>
            </div>
          )}
        </dl>
        {!live && (
          <p className={styles.accordionNote}>
            This is a demonstration catalogue. Materials, stones and measurements shown are
            illustrative and will be confirmed before launch.
          </p>
        )}
      </AccordionItem>
      <AccordionItem title="Materials & Craftsmanship" headingLevel="h2">
        {product.material ? (
          <p>
            Listed as: {product.material}. Verified material, plating and stone details for each
            finish will be published with the final catalogue.
          </p>
        ) : verifiedRows.length > 0 ? (
          <p>Material details for this piece are listed under Product Details.</p>
        ) : (
          <p>Verified material, plating and stone details for this piece will be published soon.</p>
        )}
        <Link className={styles.inlineLink} to="/care">
          Quality, Materials &amp; Care
        </Link>
      </AccordionItem>
      <AccordionItem title="Size & Fit" headingLevel="h2">
        {sizeSystem ? (
          <p>
            Sized in {sizeSystem.systemName.toLowerCase()}. Use the size guide beside the size
            options for how to measure; a verified measurement chart is in preparation.
          </p>
        ) : hasSizes ? (
          <p>
            Choose your size from the options above. A verified measurement chart is in preparation.
          </p>
        ) : (
          <p>This piece is offered without size options.</p>
        )}
      </AccordionItem>
      <AccordionItem title="Delivery & Returns" headingLevel="h2">
        <p>
          Delivery and packaging details are confirmed by our team after you place a Pay Later
          order.
        </p>
        <Link className={styles.inlineLink} to="/shipping-info">
          Delivery &amp; Packaging
        </Link>
      </AccordionItem>
      <AccordionItem title="Jewellery Care" headingLevel="h2">
        <p>Care guidance for each finish is being prepared.</p>
        <Link className={styles.inlineLink} to="/care">
          Quality, Materials &amp; Care
        </Link>
      </AccordionItem>
    </Accordion>
  );
}
