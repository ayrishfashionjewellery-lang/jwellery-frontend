import { deleteApp, getApps, initializeApp } from '@firebase/app';
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
} from '@firebase/auth';

import { firebaseWebConfig, googleEnabled } from './googleConfig.js';

const appName = 'ayra-google-popup';
let auth;
let active = false;

function firebaseAuth() {
  const config = firebaseWebConfig();
  if (!googleEnabled(config)) throw new Error('Google sign-in unavailable');
  if (!auth) {
    const app = getApps().find(({ name }) => name === appName) ?? initializeApp(config, appName);
    auth = initializeAuth(app, { persistence: inMemoryPersistence });
  }
  return auth;
}

export async function withGoogleToken(exchange, signal) {
  signal?.throwIfAborted();
  if (active) {
    throw Object.assign(new Error('Google authentication is in progress'), { code: 'GOOGLE_BUSY' });
  }
  const client = firebaseAuth();
  active = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(client, provider, browserPopupRedirectResolver);
    const token = await credential.user.getIdToken();
    signal?.throwIfAborted();
    return await exchange(token);
  } finally {
    try {
      await signOut(client).catch(async () => {
        auth = undefined;
        await deleteApp(client.app).catch(() => undefined);
      });
    } finally {
      active = false;
    }
  }
}
