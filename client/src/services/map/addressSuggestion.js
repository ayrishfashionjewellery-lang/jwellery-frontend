const FIELDS = ['house', 'street', 'area', 'landmark', 'city', 'district', 'state', 'pinCode'];

export function isIncomplete(suggestion) {
  return !suggestion?.city || !suggestion?.pinCode;
}

/** Fill only blank parts. A search result keeps its own street when reverse geocoding differs. */
export function mergeSuggestions(primary, extra) {
  if (!primary) return extra ? { ...extra, resolved: true } : null;
  if (!extra) return { ...primary, resolved: primary.resolved !== false };
  const next = { ...primary, resolved: true };
  for (const key of FIELDS) {
    if (!String(next[key] ?? '').trim() && String(extra[key] ?? '').trim()) next[key] = extra[key];
  }
  next.latitude = Number.isFinite(Number(primary.latitude)) ? primary.latitude : extra.latitude;
  next.longitude = Number.isFinite(Number(primary.longitude)) ? primary.longitude : extra.longitude;
  if (!next.formattedAddress) next.formattedAddress = extra.formattedAddress || '';
  return next;
}

export function previewOf(suggestion) {
  if (!suggestion) return null;
  const district =
    suggestion.district && suggestion.district !== suggestion.city ? suggestion.district : '';
  return {
    line1: suggestion.street || suggestion.landmark || suggestion.formattedAddress || '',
    line2: [suggestion.area, suggestion.city, suggestion.state].filter(Boolean).join(', '),
    pinCode: suggestion.pinCode || '',
    district,
  };
}
