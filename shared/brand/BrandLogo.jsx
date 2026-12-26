import logo220 from './assets/logo-220.webp';
import logo330 from './assets/logo-330.webp';
import logo660 from './assets/logo-660.webp';
import logoFull from './assets/logo-full.webp';
import symbol72 from './assets/symbol-72.webp';
import symbol144 from './assets/symbol-144.webp';
import symbol288 from './assets/symbol-288.webp';
import symbolFull from './assets/symbol-full.webp';
import styles from './BrandLogo.module.css';

const LOGO = {
  src: logoFull,
  srcSet: `${logo220} 220w, ${logo330} 330w, ${logo660} 660w, ${logoFull} 1068w`,
  width: 1068,
  height: 696,
};

const SYMBOL = {
  src: symbolFull,
  srcSet: `${symbol72} 72w, ${symbol144} 144w, ${symbol288} 288w, ${symbolFull} 462w`,
  width: 462,
  height: 357,
};

/** `sizes` mirrors the rendered width of each variant in BrandLogo.module.css. */
const VARIANTS = {
  header: { art: LOGO, sizes: '100px' },
  checkout: { art: LOGO, sizes: '90px' },
  drawer: { art: LOGO, sizes: '100px' },
  footer: { art: LOGO, sizes: '(min-width: 768px) 320px, 220px' },
  auth: { art: LOGO, sizes: '150px' },
  intro: { art: LOGO, sizes: '(min-width: 768px) 38vw, 62vw' },
  message: { art: LOGO, sizes: '150px' },
  adminSidebar: { art: LOGO, sizes: '110px' },
  symbol: { art: SYMBOL, sizes: '72px' },
};

/**
 * The official AYRISH JEWELS logo: the supplied artwork, never live text and never recoloured.
 *
 * - `variant`: the placement; it fixes the artwork (full logo or lotus symbol) and its size.
 * - The full logo needs a light surface (its lettering is dark brown). On charcoal use `symbol`,
 *   or give the full logo an ivory surface.
 * - `decorative`: empty alternative text, when adjacent text or a link label already names it.
 */
export default function BrandLogo({ variant = 'header', decorative = false, className, ...rest }) {
  const { art, sizes } = VARIANTS[variant];
  return (
    <img
      {...rest}
      src={art.src}
      srcSet={art.srcSet}
      sizes={sizes}
      width={art.width}
      height={art.height}
      alt={decorative ? '' : 'AYRISH JEWELS'}
      decoding="async"
      draggable="false"
      data-brand-logo={variant}
      className={className ? `${styles.logo} ${className}` : styles.logo}
    />
  );
}
