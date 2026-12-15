import { BRAND_COLORS } from '@jewellery/shared/constants';

import { EditorialGrid, Grid, Stack } from '../../../components/layout';
import { formatPrice } from '../../../utils/formatPrice.js';
import { blend, contrastRatio } from '../contrast.js';
import { Code, Demo, DsSection } from '../ds.jsx';
import styles from '../ds.module.css';

const IVORY = '#faf8f3';
const SAND = '#e9dfd0';
const WHITE = '#ffffff';
const CHARCOAL = '#302a24';

const BRAND = [
  { name: 'Ivory', token: '--color-ivory', hex: '#FAF8F3', role: 'Primary background' },
  { name: 'Sand', token: '--color-sand', hex: '#E9DFD0', role: 'Secondary background' },
  {
    name: 'Champagne',
    token: '--color-champagne',
    hex: '#B69B69',
    role: 'Accent (decorative only)',
  },
  { name: 'Deep Charcoal', token: '--color-charcoal', hex: '#302A24', role: 'Primary text' },
  { name: 'White', token: '--color-white', hex: '#FFFFFF', role: 'Surface' },
];

const SEMANTIC = [
  { name: 'Success', token: '--color-success', hex: '#2F6B3F' },
  { name: 'Error', token: '--color-error', hex: '#9B2C2C' },
  { name: 'Warning', token: '--color-warning', hex: '#7A5200' },
  { name: 'Information', token: '--color-info', hex: '#2C5577' },
];

function ratios(hex) {
  return [IVORY, SAND, WHITE].map((bg) => contrastRatio(hex, bg).toFixed(2)).join(' / ');
}

const FUNCTIONAL = [
  {
    name: 'Text inverse',
    token: '--color-text-inverse',
    value: 'Ivory',
    chip: IVORY,
    note: `${contrastRatio(IVORY, CHARCOAL).toFixed(2)}:1 on charcoal`,
  },
  {
    name: 'Champagne text',
    token: '--color-champagne-text',
    value: '#74603D',
    chip: '#74603d',
    note: `${ratios('#74603d')} (ivory/sand/white)`,
  },
  {
    name: 'Control border',
    token: '--color-border-control',
    value: 'Charcoal 55%',
    chip: blend(CHARCOAL, 0.55, IVORY),
    note: `${[IVORY, SAND, WHITE].map((bg) => contrastRatio(blend(CHARCOAL, 0.55, bg), bg).toFixed(2)).join(' / ')} — meets 3:1 non-text`,
  },
  {
    name: 'Subtle border',
    token: '--color-border-subtle',
    value: 'Charcoal 14%',
    chip: blend(CHARCOAL, 0.14, IVORY),
    note: `${contrastRatio(blend(CHARCOAL, 0.14, IVORY), IVORY).toFixed(2)}:1 — decorative dividers only`,
  },
  {
    name: 'Focus ring',
    token: '--color-focus-ring',
    value: 'Charcoal, 2px, 3px offset',
    chip: CHARCOAL,
    note: `${ratios(CHARCOAL)}`,
  },
];

export function BrandFoundation() {
  return (
    <DsSection
      id="brand"
      number={1}
      title="Brand foundation"
      intro="Quiet, editorial luxury: generous space, hairline structure, restrained motion and a warm, limited palette. The product is always the hero; the interface recedes."
      usage={[
        'Lead with whitespace and imagery; one focal point per view.',
        'Marcellus for display, headings and product names. Inter for everything functional.',
        'Square corners on controls; radius only for circular affordances.',
        'Champagne is an accent for rules and details, never for text on light backgrounds.',
      ]}
      a11y={[
        'WCAG 2.2 AA is the baseline for every component.',
        'Meaning is never carried by colour alone: icon, text or shape always accompanies it.',
        'All motion is optional and respects prefers-reduced-motion.',
      ]}
    >
      <EditorialGrid layout="feature-start" align="center">
        <div>
          <p className="text-eyebrow" style={{ margin: '0 0 var(--space-4)' }}>
            Design principles
          </p>
          <p className="text-display" style={{ margin: 0 }}>
            Crafted to be kept.
          </p>
        </div>
        <Stack gap={3}>
          {[
            'Restraint over decoration',
            'Precision in every detail',
            'Calm, purposeful motion',
            'Clarity before ornament',
          ].map((item, i) => (
            <p
              key={item}
              className="text-body-lg"
              style={{ margin: 0, display: 'flex', gap: 'var(--space-4)' }}
            >
              <span className="text-secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>
                0{i + 1}
              </span>
              {item}
            </p>
          ))}
        </Stack>
      </EditorialGrid>
    </DsSection>
  );
}

export function ColourPalette() {
  return (
    <DsSection
      id="colour"
      number={2}
      title="Colour palette"
      intro="The approved brand palette. Values are fixed and verified by an automated test against tokens.css."
      usage={[
        'Ivory is the default page background; Sand separates bands and fills media placeholders.',
        'White is for raised surfaces such as form fields, cards on Sand and popovers.',
        'Use tokens (var(--color-…)), never raw hex values in components.',
      ]}
      a11y={[
        'Charcoal text: 13.35:1 on Ivory, 10.75:1 on Sand, 14.17:1 on White (AAA).',
        'Champagne #B69B69 is 2.5:1 on Ivory: decorative only, never text or a sole indicator.',
      ]}
    >
      <div className={styles.swatches}>
        {BRAND.map((colour) => (
          <div key={colour.token} className={styles.swatch} data-testid="brand-swatch">
            <span className={styles.swatchChip} style={{ '--chip': `var(${colour.token})` }} />
            <div className={styles.swatchBody}>
              <span className={styles.swatchName}>{colour.name}</span>
              <span>
                <Code>{colour.hex}</Code>
              </span>
              <span className={styles.swatchMeta}>{colour.role}</span>
              <span className={styles.swatchMeta}>
                Charcoal on it:{' '}
                {colour.name === 'Deep Charcoal'
                  ? '—'
                  : `${contrastRatio(CHARCOAL, colour.hex).toFixed(2)}:1`}
              </span>
            </div>
          </div>
        ))}
      </div>
      <p className="text-caption text-secondary" style={{ margin: 0 }}>
        Source of truth: <Code>frontend/shared/styles/tokens.css</Code> · mirrored in{' '}
        <Code>BRAND_COLORS</Code> ({Object.keys(BRAND_COLORS).length} entries).
      </p>
    </DsSection>
  );
}

export function SemanticColours() {
  return (
    <DsSection
      id="semantic"
      number={3}
      title="Semantic colours"
      intro="Approved functional colours for feedback states and supporting text only. They never replace or extend the brand palette."
      usage={[
        'Use only for status: validation, alerts, toasts, stock and order states.',
        'Secondary text (Charcoal 78%) for supporting copy, metadata and helper text.',
        'Functional tokens (inverse text, champagne text, borders, focus ring) are approved for their stated roles only.',
      ]}
      a11y={[
        'Every semantic colour meets 4.5:1 on Ivory, Sand and White (shown as ivory / sand / white).',
        'Always paired with an icon and text label.',
      ]}
    >
      <div className={styles.swatches}>
        {SEMANTIC.map((colour) => (
          <div key={colour.token} className={styles.swatch}>
            <span className={styles.swatchChip} style={{ '--chip': `var(${colour.token})` }} />
            <div className={styles.swatchBody}>
              <span className={styles.swatchName}>{colour.name}</span>
              <Code>{colour.hex}</Code>
              <span className={styles.swatchMeta}>{ratios(colour.hex)}</span>
            </div>
          </div>
        ))}
        <div className={styles.swatch}>
          <span className={styles.swatchChip} style={{ '--chip': 'var(--color-text-secondary)' }} />
          <div className={styles.swatchBody}>
            <span className={styles.swatchName}>Secondary text</span>
            <Code>Charcoal 78%</Code>
            <span className={styles.swatchMeta}>
              {[IVORY, SAND, WHITE]
                .map((bg) => contrastRatio(blend(CHARCOAL, 0.78, bg), bg).toFixed(2))
                .join(' / ')}
            </span>
          </div>
        </div>
      </div>
      <h3 className="text-h4" style={{ margin: 0 }}>
        Functional tokens
      </h3>
      <div className={styles.swatches}>
        {FUNCTIONAL.map((colour) => (
          <div key={colour.token} className={styles.swatch}>
            <span
              className={styles.swatchChip}
              style={{
                '--chip': colour.chip,
                outline: '1px solid var(--color-border-subtle)',
                outlineOffset: '-1px',
              }}
            />
            <div className={styles.swatchBody}>
              <span className={styles.badgeApproved}>Approved</span>
              <span className={styles.swatchName}>{colour.name}</span>
              <Code>{colour.token}</Code>
              <span className={styles.swatchMeta}>{colour.value}</span>
              <span className={styles.swatchMeta}>{colour.note}</span>
            </div>
          </div>
        ))}
      </div>
    </DsSection>
  );
}

const TYPE_SCALE = [
  {
    cls: 'text-display-xl',
    token: '--font-size-display-xl',
    range: '48 → 88px',
    sample: 'Heirloom',
  },
  {
    cls: 'text-display',
    token: '--font-size-display',
    range: '44 → 72px',
    sample: 'The Bridal Edit',
  },
  { cls: 'text-h1', token: '--font-size-h1', range: '40 → 64px', sample: 'Fine Jewellery' },
  { cls: 'text-h2', token: '--font-size-h2', range: '32 → 48px', sample: 'New Arrivals' },
  { cls: 'text-h3', token: '--font-size-h3', range: '24 → 32px', sample: 'Crafted in 18k gold' },
  { cls: 'text-h4', token: '--font-size-h4', range: '20 → 24px', sample: 'Care and repair' },
  {
    cls: 'text-product-title',
    token: '--font-size-product-title',
    range: '18 → 22px',
    sample: 'Aurelia Solitaire Ring',
  },
];

export function Typography() {
  return (
    <DsSection
      id="typography"
      number={4}
      title="Typography"
      intro="Fluid sizes interpolate between 320px and 1440px viewports with clamp(), so headings scale smoothly without breakpoint jumps."
      usage={[
        'Marcellus has one weight (400). Never set bold or italic on it; font-synthesis is disabled.',
        'Inter 400 for body, 500 for labels and buttons, 600 sparingly for emphasis.',
        'Every price, currency symbol and figure uses Inter (Marcellus has no ₹ glyph).',
        'Eyebrows are the only uppercase text; keep them to a few words.',
        'Body copy is capped at 62ch (measure) for comfortable reading.',
      ]}
      a11y={[
        'Sizes are in rem, so text follows the browser font-size preference.',
        'Text reflows at 320px with no horizontal scrolling (WCAG 1.4.10).',
        'Heading levels follow document structure, not visual size: use the utility classes to decouple.',
      ]}
    >
      <div className={styles.specimen} data-testid="type-specimen">
        <p className={styles.specimenWordmark}>AYRISH JEWELS</p>
        <p className={`text-display ${styles.specimenHeadline}`}>Light, held in gold.</p>
        <h3 className="text-h2" style={{ margin: 0 }}>
          The Heirloom Collection
        </h3>
        <div className={styles.specimenProduct}>
          <p className="text-product-title" style={{ margin: 0 }}>
            Aurelia Solitaire Ring
          </p>
          <p className="text-small text-secondary" style={{ margin: 0 }}>
            18k yellow gold · 0.50 ct
          </p>
          <p className={styles.specimenPrice} data-testid="specimen-price">
            {formatPrice(18500000)}
          </p>
        </div>
        <p className="text-body-lg text-measure" style={{ margin: 0 }}>
          Each piece is cast, set and polished by hand in our atelier, then finished to be worn
          every day and passed on.
        </p>
        <p className="text-caption text-secondary" style={{ margin: 0 }}>
          Wordmark, headline, section heading and product name: Marcellus 400 · body and price:
          Inter
        </p>
      </div>
      <Stack gap={8}>
        {TYPE_SCALE.map((row) => (
          <div key={row.cls} style={{ display: 'grid', gap: 'var(--space-2)' }}>
            <p className="text-caption text-secondary" style={{ margin: 0 }}>
              <Code>.{row.cls}</Code> · {row.range} · Marcellus 400
            </p>
            <p className={row.cls} style={{ margin: 0, overflowWrap: 'anywhere' }}>
              {row.sample}
            </p>
          </div>
        ))}
      </Stack>
      <Grid columns={{ base: 1, md: 2 }}>
        <Demo label="Body and supporting styles · Inter">
          <Stack gap={4}>
            <p className="text-eyebrow" style={{ margin: 0 }}>
              Eyebrow · 11px · 0.16em
            </p>
            <p className="text-body-lg" style={{ margin: 0 }}>
              Body large · 18px. Each piece is cast, set and polished by hand in our atelier.
            </p>
            <p className="text-body" style={{ margin: 0 }}>
              Body · 16px / 1.65. Designed to be worn every day and passed on, our fine jewellery is
              crafted from recycled 18k gold and conflict-free diamonds.
            </p>
            <p className="text-small text-secondary" style={{ margin: 0 }}>
              Small · 14px · secondary text for metadata and helper copy.
            </p>
            <p className="text-caption text-secondary" style={{ margin: 0 }}>
              Caption · 12px · legal notes and image credits.
            </p>
          </Stack>
        </Demo>
        <Demo label="Prices and figures · always Inter">
          <Stack gap={4}>
            <p
              data-testid="price-specimen"
              style={{
                margin: 0,
                fontSize: 'var(--font-size-h3)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {formatPrice(18500000)}
            </p>
            <p style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>
              {formatPrice(9650000)} · {formatPrice(42000000)} · {formatPrice(125000)}
            </p>
            <p className="text-small text-secondary" style={{ margin: 0 }}>
              Indian digit grouping via <Code>Intl.NumberFormat(&apos;en-IN&apos;)</Code>. Amounts
              are integer paise.
            </p>
          </Stack>
        </Demo>
      </Grid>
      <Demo label="Long-form rhythm · .prose + .text-measure">
        <div className="prose text-measure">
          <h3 className="text-h3">The art of the solitaire</h3>
          <p>
            A single stone, set to catch the light from every angle. Our solitaires are designed
            around the diamond, with slender claws that let it sit low and close to the hand.
          </p>
          <p className="text-secondary">
            Paragraph spacing is 1em; headings get double space above and half space below, so they
            belong to the text that follows.
          </p>
        </div>
      </Demo>
    </DsSection>
  );
}

const SPACES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 30, 40];

export function Spacing() {
  return (
    <DsSection
      id="spacing"
      number={5}
      title="Spacing"
      intro="A 4px base scale. Tokens are named by multiples of 4px (--space-6 = 24px)."
      usage={[
        'Component internals: 1–6. Between related groups: 8–12. Section rhythm: --section-space (48 → 120px).',
        'Never use arbitrary pixel values; pick the nearest token.',
        'Container gutters step from 16px (mobile) to 64px (wide desktop).',
      ]}
      a11y={['Interactive targets are at least 44 × 44px on touch devices (--touch-target).']}
    >
      <Stack gap={2}>
        {SPACES.map((n) => (
          <div key={n} className={styles.spaceRow}>
            <Code>--space-{n}</Code>
            <span className="text-secondary">{n * 4}px</span>
            <span className={styles.spaceBar} style={{ '--size': `var(--space-${n})` }} />
          </div>
        ))}
      </Stack>
    </DsSection>
  );
}

export function ResponsiveGrids() {
  return (
    <DsSection
      id="grids"
      number={6}
      title="Responsive grids"
      intro="Grid gives equal columns per breakpoint or intrinsic auto-fill. EditorialGrid composes asymmetric layouts on a 12-column grid from 1024px and stacks below."
      usage={[
        'Product listings: 2 columns on mobile, 3 on tablet, 4 from 1280px.',
        'Editorial layouts: feature-start (7+4), feature-end (4+7), split (6/6), offset (5+6, lowered).',
        'Containers: narrow 720px (reading), default 1280px, wide 1440px.',
      ]}
      a11y={[
        'DOM order equals visual order in every layout, so keyboard and reading order stay logical.',
      ]}
    >
      <Demo label="Grid columns={{ base: 2, md: 3, lg: 4 }}">
        <Grid columns={{ base: 2, md: 3, lg: 4 }}>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className={styles.gridCell}>
              {i + 1}
            </div>
          ))}
        </Grid>
      </Demo>
      <Demo label='EditorialGrid layout="feature-start"'>
        <EditorialGrid layout="feature-start">
          <div className={`${styles.gridCell} ${styles.gridCellTall}`}>7 columns</div>
          <div className={styles.gridCell}>4 columns</div>
        </EditorialGrid>
      </Demo>
      <Demo label='EditorialGrid layout="offset"'>
        <EditorialGrid layout="offset">
          <div className={`${styles.gridCell} ${styles.gridCellTall}`}>5 columns</div>
          <div className={`${styles.gridCell} ${styles.gridCellTall}`}>6 columns, lowered</div>
        </EditorialGrid>
      </Demo>
    </DsSection>
  );
}

export function BordersSurfaces() {
  return (
    <DsSection
      id="surfaces"
      number={7}
      title="Borders and surfaces"
      intro="Structure comes from hairlines and tonal surfaces, not heavy shadows."
      usage={[
        'Subtle border (14%) for dividers and card outlines; control border (55%) for inputs.',
        'Radius: 0 for controls and media; full only for circular icon buttons and swatches.',
        'One elevation (--shadow-overlay) reserved for modals, drawers, popovers and toasts.',
      ]}
      a11y={['Input borders meet 3:1 non-text contrast; decorative hairlines are exempt.']}
    >
      <div className={styles.demoGrid}>
        {[
          [
            'Ivory · page',
            { background: 'var(--color-ivory)', border: '1px solid var(--color-border-subtle)' },
          ],
          ['Sand · band', { background: 'var(--color-sand)' }],
          [
            'White · surface',
            { background: 'var(--color-white)', border: '1px solid var(--color-border-subtle)' },
          ],
          [
            'Control border',
            { background: 'var(--color-white)', border: '1px solid var(--color-border-control)' },
          ],
          [
            'Strong border',
            { background: 'var(--color-white)', border: '1px solid var(--color-border-strong)' },
          ],
          [
            'Overlay elevation',
            { background: 'var(--color-white)', boxShadow: 'var(--shadow-overlay)' },
          ],
        ].map(([label, style]) => (
          <div key={label} className={styles.surfaceSample} style={style}>
            {label}
          </div>
        ))}
      </div>
      <div className={styles.demoGrid}>
        {['none', 'sm', 'md', 'lg', 'full'].map((r) => (
          <div
            key={r}
            className={styles.surfaceSample}
            style={{
              background: 'var(--color-sand)',
              borderRadius: `var(--radius-${r})`,
              minBlockSize: '5rem',
            }}
          >
            <Code>--radius-{r}</Code>
          </div>
        ))}
      </div>
    </DsSection>
  );
}
