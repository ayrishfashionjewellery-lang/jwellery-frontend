const reloadKey = 'ayra:asset-load-recovery';
const assetLoadError =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i;

export function recoverFromAssetLoadFailure(event, browser) {
  if (!event.cancelable || !assetLoadError.test(event.payload?.message ?? '')) return;

  const page = browser.location.pathname + browser.location.search;
  // Keep the guard across navigation so a persistent failure still reaches the error boundary.
  try {
    if (browser.sessionStorage.getItem(reloadKey) === page) return;
    browser.sessionStorage.setItem(reloadKey, page);
  } catch {
    return;
  }

  event.preventDefault();
  browser.location.reload();
}
