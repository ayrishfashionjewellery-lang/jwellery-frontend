const trim = (value) => (typeof value === 'string' ? value.trim() : '');

export function firebaseWebConfig() {
  return {
    apiKey: trim(import.meta.env.VITE_FIREBASE_API_KEY),
    authDomain: trim(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: trim(import.meta.env.VITE_FIREBASE_PROJECT_ID),
    storageBucket: trim(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: trim(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: trim(import.meta.env.VITE_FIREBASE_APP_ID),
  };
}

export function googleEnabled(config = firebaseWebConfig()) {
  return (
    Object.values(config).every((value) => typeof value === 'string' && value.trim().length > 0) &&
    (config.authDomain === config.projectId + '.firebaseapp.com' ||
      config.authDomain === config.projectId + '.web.app')
  );
}
