/** Shared formatting, validation, and Phase 14/15 domain helpers for the Admin workspace. */

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STABLE_ID_RE = /^[a-z0-9]+(?:-+[a-z0-9]+)*$/;
const RESERVED_OPTION_RE = /^(?:finish|size|length)(?:$|-)/;
const VALID_SKU_RE = /^[A-Z0-9][A-Z0-9._-]{0,79}$/;

/**
 * Formats an integer INR paise amount cleanly with Indian grouping.
 * Non-finite inputs return `'—'`.
 */
export function formatInrFromPaise(paise) {
  if (!Number.isSafeInteger(paise) || paise < 0) return '—';
  const rupees = Math.round(paise / 100);
  return `₹${rupees.toLocaleString('en-IN')}`;
}

/** Formats INR paise without discarding fractional rupees. */
export function formatExactInrFromPaise(paise) {
  if (!Number.isSafeInteger(paise) || paise < 0) return '—';
  const whole = Math.floor(paise / 100).toLocaleString('en-IN');
  const fraction = paise % 100;
  return '₹' + whole + (fraction ? '.' + String(fraction).padStart(2, '0') : '');
}

/**
 * Formats a product variant range (`₹X` or `₹Min – ₹Max`) from integer paise bounds.
 */
export function formatInrRangeFromPaise(minPaise, maxPaise) {
  if (!Number.isSafeInteger(minPaise) || minPaise < 0) return 'Unpriced';
  if (!Number.isSafeInteger(maxPaise) || maxPaise <= minPaise) {
    return formatInrFromPaise(minPaise);
  }
  return `${formatInrFromPaise(minPaise)} – ${formatInrFromPaise(maxPaise)}`;
}

/**
 * Converts a rupee input string or number into non-negative safe-integer paise.
 * Rejects decimals below paise precision, negatives, NaN, or overflow.
 */
export function rupeesToPaise(rupeesInput) {
  const raw = String(rupeesInput ?? '').trim();
  if (!raw || !/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  const paise = Math.round(parsed * 100);
  return Number.isSafeInteger(paise) && paise >= 0 ? paise : null;
}

/** Formats integer paise to plain decimal rupee string for form inputs. */
export function paiseToRupeesInput(paise) {
  if (!Number.isSafeInteger(paise) || paise < 0) return '';
  const exact = paise / 100;
  return Number.isInteger(exact) ? String(exact) : exact.toFixed(2);
}

/** Derives a lowercase kebab-case slug from human display text. */
export function toKebabSlug(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

export function isValidSlug(value) {
  return typeof value === 'string' && value.length <= 160 && SLUG_RE.test(value);
}

export function isValidStableId(value) {
  return typeof value === 'string' && value.length <= 160 && STABLE_ID_RE.test(value);
}

export function isValidSku(value) {
  if (!value) return true;
  return typeof value === 'string' && VALID_SKU_RE.test(value);
}

export function isReservedAdditionalOptionName(name) {
  return RESERVED_OPTION_RE.test(
    String(name ?? '')
      .trim()
      .toLowerCase(),
  );
}

/** Counts Unicode code points cleanly for Phase 15 password policy (15–128 code points). */
export function countCodePoints(text) {
  return Array.from(String(text ?? '')).length;
}

/** Validates HTTPS-only image URLs with no embedded userinfo, query strings, or hashes (`shared.js`). */
export function isValidHttpsImageUrl(value) {
  try {
    const raw = String(value ?? '').trim();
    const url = new URL(raw);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      raw.length <= 2048
    );
  } catch {
    return false;
  }
}

/**
 * Guards `<img src>` values rendered in the admin UI to HTTPS origins (without credentials) or
 * safe single-slash local asset paths, blocking `javascript:`, `data:`, `blob:`, and `http:`.
 */
export function isSafeRenderableImageUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 2048) return false;
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/\\')) {
    return true;
  }
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Maps Phase 16 backend `VALIDATION_ERROR.details` (`[{ path, message }]`) to field-keyed
 * inline error messages by stripping `body.` / `params.` / `query.` prefixes.
 */
export function mapValidationDetails(details) {
  if (!Array.isArray(details) || !details.length) return {};
  const mapped = {};
  for (const issue of details) {
    const rawPath = Array.isArray(issue?.path)
      ? issue.path.join('.')
      : String(issue?.path ?? issue?.field ?? '');
    const cleanKey = rawPath.replace(/^(?:body|params|query)\./, '').trim();
    if (cleanKey && issue?.message && !mapped[cleanKey]) {
      mapped[cleanKey] = issue.message;
    }
  }
  return mapped;
}

/**
 * Computes Phase 14 `ProductVariant.optionKey` deterministically from normalized options.
 * Returns empty-array tuple `[undefined, undefined, undefined, []]` when no options are set.
 */
export function deriveVariantOptionKey(options = {}) {
  const norm = (val) => {
    const trimmed = String(val ?? '')
      .trim()
      .toLowerCase();
    return trimmed || undefined;
  };

  const finish = norm(options.finish);
  const size = norm(options.size);
  const lengthMm =
    options.lengthMm !== undefined && options.lengthMm !== '' && options.lengthMm !== null
      ? Number(options.lengthMm)
      : undefined;

  const otherList = Array.isArray(options.other)
    ? options.other
        .filter((o) => norm(o?.name) && norm(o?.value))
        .map((o) => [norm(o.name), norm(o.value)])
        .sort(([a], [b]) => a.localeCompare(b, 'en'))
    : [];

  return JSON.stringify([finish, size, lengthMm, otherList]);
}

/** Derives Phase 14 Inventory `stockStatus` virtual honestly (`in_stock | out_of_stock`). */
export function deriveStockStatus(inventoryRecord) {
  if (!inventoryRecord || !Number.isSafeInteger(inventoryRecord.availableStock)) {
    return 'missing';
  }
  return inventoryRecord.availableStock > 0 ? 'in_stock' : 'out_of_stock';
}
