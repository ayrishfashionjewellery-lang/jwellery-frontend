import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.jsx';
import './styles/index.css';
import { site } from './config/site.js';
import { recoverFromAssetLoadFailure } from './utils/recoverFromAssetLoadFailure.js';

window.addEventListener('vite:preloadError', (event) => recoverFromAssetLoadFailure(event, window));

// Crawler-readable head tags written at build time; React renders each page's own metadata.
// A build not approved for indexing keeps its static `noindex, nofollow` for the whole visit, so
// loading and error states (which render no metadata of their own) are never indexable.
for (const node of document.head.querySelectorAll('[data-static-seo]')) {
  if (!site.indexable && node.getAttribute('name') === 'robots') continue;
  node.remove();
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
