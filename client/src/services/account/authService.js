import { http as defaultHttp } from '../http';

/**
 * Customer authentication API (Phase 19A), bound to the implemented Phase 15 backend
 * (`backend/src/routes/v1/auth.routes.js`). Paths are relative to `/api/v1`. Only the
 * endpoints that exist are wrapped: no address, merge, refresh or order endpoints.
 *
 * Every function resolves with the response `data` or throws an `HttpError`. Request bodies are
 * built from explicit fields (no spreading of form state), so the client never mass-assigns.
 * Passwords and tokens are passed through untouched and never logged or stored.
 */
export function createAuthApi(http = defaultHttp) {
  const data = async (promise) => (await promise).data;
  return Object.freeze({
    /** 200 `{ customer }` | `{ administrator }` | `{ customer: null }`. */
    session: (options) => data(http.get('/auth/session', options)),
    /** 202 `{ accepted: true }` for new and existing emails alike. */
    register: ({ fullName, email, password }) =>
      data(http.post('/auth/register', { fullName, email, password })),
    /** 200 `{ customer }` + HttpOnly session cookie. */
    signIn: ({ email, password }) => data(http.post('/auth/login', { email, password })),
    /** 200 `{ customer }` + HttpOnly session cookie via verified Firebase Google token. */
    signInGoogle: ({ idToken }, options) => data(http.post('/auth/google', { idToken }, options)),
    /** 200 `{ linked: true }` after password verification + verified Firebase Google token. */
    linkGoogle: ({ idToken, password }, options) =>
      data(http.post('/auth/google/link', { idToken, password }, options)),
    /** 200 `{ signedOut: true }`; succeeds when already signed out. */
    signOut: () => data(http.post('/auth/logout')),
    /** 200 `{ customer }`; 401 when the session has ended. */
    me: (options) => data(http.get('/me', options)),
    /** Only the two editable fields; `mobile: null` clears the optional number. */
    updateProfile: ({ fullName, mobile }) => {
      const body = {};
      if (fullName !== undefined) body.fullName = fullName;
      if (mobile !== undefined) body.mobile = mobile;
      return data(http.patch('/me', body));
    },
    requestPasswordReset: ({ email }) => data(http.post('/auth/password-reset', { email })),
    resetPassword: ({ token, password }) =>
      data(http.post('/auth/password-reset/confirm', { token, password })),
    requestVerification: ({ email }) => data(http.post('/auth/email-verification', { email })),
    confirmVerification: ({ token, password }) =>
      data(http.post('/auth/email-verification/confirm', { token, password })),
  });
}

export const authApi = createAuthApi();
