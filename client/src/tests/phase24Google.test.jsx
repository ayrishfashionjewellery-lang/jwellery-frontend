import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GoogleLink } from '../components/account/GoogleAuthentication.jsx';
import { RegisterPage, SignInPage } from '../pages/account/AuthPages.jsx';
import { authApi } from '../services/account/authService.js';
import { AuthProvider } from '../state/AuthContext.jsx';
import { useAuth } from '../state/authStore.js';
import { BagProvider } from '../state/BagContext.jsx';
import { BAG_STORAGE_KEY, serializeBag } from '../state/bagStore.js';
import { WishlistProvider } from '../state/WishlistContext.jsx';
import { serializeWishlist, WISHLIST_STORAGE_KEY } from '../state/wishlistStore.js';

const { withGoogleToken, postLink } = vi.hoisted(() => ({
  withGoogleToken: vi.fn(),
  postLink: vi.fn(),
}));
vi.mock('../services/account/googleFirebase.js', () => ({ withGoogleToken }));
vi.mock('../services/account/authService.js', () => ({ authApi: { linkGoogle: postLink } }));

const fixture = {
  id: 'customer-1',
  fullName: 'Fixture',
  email: 'test@example.test',
};

function Destination() {
  const { signInSerial, customer } = useAuth();
  return (
    <output>
      {customer?.id ?? 'guest'} / {signInSerial}
    </output>
  );
}

function openPage(path, api, commerceApi) {
  const tree = (
    <Routes>
      <Route path="/account/sign-in" element={<SignInPage />} />
      <Route path="/account/register" element={<RegisterPage />} />
      <Route path="/account/profile" element={<GoogleLink />} />
      <Route
        path="/account"
        element={
          <>
            <h1>Account</h1>
            <Destination />
          </>
        }
      />
      <Route
        path="/wishlist"
        element={
          <>
            <h1>Wishlist</h1>
            <Destination />
          </>
        }
      />
    </Routes>
  );

  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider api={api}>
        {commerceApi ? (
          <BagProvider commerceApi={commerceApi}>
            <WishlistProvider commerceApi={commerceApi}>{tree}</WishlistProvider>
          </BagProvider>
        ) : (
          tree
        )}
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'fixture-public-key');
  vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'test-project.firebaseapp.com');
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test-project');
  vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', 'test-project.example');
  vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', '1234');
  vi.stubEnv('VITE_FIREBASE_APP_ID', 'fixture-app-id');
  withGoogleToken.mockReset().mockImplementation(async (work) => work('fixture-token'));
  postLink.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

const sessionApi = (customer = null) => ({
  session: vi.fn().mockResolvedValue({ customer }),
  signInGoogle: vi.fn().mockResolvedValue({ customer: fixture }),
});

describe('Google account entry points', () => {
  it.each(['/account/sign-in', '/account/register'])(
    'shows Continue with Google, divider, and completes customer transition on %s',
    async (route) => {
      const api = sessionApi();
      openPage(route + '?returnTo=%2Fwishlist', api);
      expect(screen.getByText('or')).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
      expect(await screen.findByRole('heading', { name: 'Wishlist' })).toBeVisible();
      expect(screen.getByText('customer-1 / 1')).toBeVisible();
      expect(api.signInGoogle).toHaveBeenCalledExactlyOnceWith(
        { idToken: 'fixture-token' },
        { signal: expect.any(AbortSignal) },
      );
    },
  );

  it.each(['//outside.example', '/admin/products', '/%61dmin'])(
    'ignores unsafe or administrator return path %s',
    async (path) => {
      openPage('/account/sign-in?returnTo=' + encodeURIComponent(path), sessionApi());
      fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
      expect(await screen.findByRole('heading', { name: 'Account' })).toBeVisible();
    },
  );

  it('shows loading state and prevents duplicate popup requests while pending', async () => {
    let complete;
    withGoogleToken.mockImplementation(() => new Promise((resolve) => (complete = resolve)));
    openPage('/account/sign-in', sessionApi());
    const button = screen.getByRole('button', { name: 'Continue with Google' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(withGoogleToken).toHaveBeenCalledTimes(1));
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await act(async () => complete({ customer: fixture }));
    expect(await screen.findByRole('heading', { name: 'Account' })).toBeVisible();
  });

  it.each([
    ['auth/popup-closed-by-user', /was cancelled/],
    ['auth/cancelled-popup-request', /was cancelled/],
    ['auth/popup-blocked', /blocked the Google sign-in window/],
    ['auth/network-request-failed', /check your connection/i],
    ['auth/user-disabled', /cannot sign in/i],
  ])('shows safe UI for Firebase error %s', async (code, expected) => {
    const api = sessionApi();
    withGoogleToken.mockRejectedValueOnce({ code, message: 'raw provider information' });
    openPage('/account/sign-in', api);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(screen.queryByText('raw provider information')).not.toBeInTheDocument();
    expect(api.signInGoogle).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: 'GOOGLE_LINK_REQUIRED' }, /link Google from your profile/],
    [{ code: 'GOOGLE_TOKEN_INVALID' }, /expired or could not be verified/],
    [{ code: 'GOOGLE_ACCOUNT_DISABLED' }, /cannot sign in/],
    [{ code: 'GOOGLE_UNAVAILABLE', status: 503 }, /temporarily unavailable/],
    [{ code: 'RATE_LIMITED', status: 429 }, /Too many attempts/],
    [{ code: 'INTERNAL_ERROR', status: 500 }, /could not complete Google sign-in/],
  ])('shows safe UI for backend error %j without granting a session', async (err, expected) => {
    const api = sessionApi();
    api.signInGoogle.mockRejectedValueOnce(err);
    openPage('/account/sign-in', api);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(screen.queryByRole('heading', { name: 'Account' })).not.toBeInTheDocument();
  });

  it('links once from a restored customer session with password confirmation', async () => {
    expect(authApi.linkGoogle).toBe(postLink);
    postLink.mockResolvedValue({ linked: true });
    openPage('/account/profile', sessionApi(fixture));
    fireEvent.change(screen.getByLabelText(/current Ayrish Jewels password/i), {
      target: { value: 'fixture password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Link Google' }));
    expect(await screen.findByTestId('google-link-success')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('google-link-success')).toHaveTextContent(
      'Google has been linked to your Ayrish Jewels account.',
    );
    expect(postLink).toHaveBeenCalledExactlyOnceWith(
      { idToken: 'fixture-token', password: 'fixture password' },
      { signal: expect.any(AbortSignal) },
    );
    expect(screen.getByLabelText(/current Ayrish Jewels password/i)).toHaveValue('');
  });

  it('restores a Google session without triggering guest merge (signInSerial stays 0)', async () => {
    localStorage.setItem(
      BAG_STORAGE_KEY,
      serializeBag([{ productId: 'prod-1', variantId: 'var-1', options: {}, quantity: 2 }]),
    );
    const commerceApi = {
      getCart: vi.fn().mockResolvedValue({ cart: { revision: 1, lines: [] } }),
      getWishlist: vi.fn().mockResolvedValue({ wishlist: { revision: 1, items: [] } }),
      mergeCart: vi.fn(),
      mergeWishlist: vi.fn(),
    };
    openPage('/account', sessionApi(fixture), commerceApi);
    expect(await screen.findByText('customer-1 / 0')).toBeVisible();
    expect(commerceApi.mergeCart).not.toHaveBeenCalled();
    expect(commerceApi.mergeWishlist).not.toHaveBeenCalled();
  });

  it('merges guest bag and wishlist after Google sign-in', async () => {
    localStorage.setItem(
      BAG_STORAGE_KEY,
      serializeBag([{ productId: 'prod-1', variantId: 'var-1', options: {}, quantity: 2 }]),
    );
    localStorage.setItem(WISHLIST_STORAGE_KEY, serializeWishlist(['prod-1']));

    const commerceApi = {
      getCart: vi.fn().mockResolvedValue({ cart: { revision: 0, lines: [] } }),
      getWishlist: vi.fn().mockResolvedValue({ wishlist: { revision: 0, items: [] } }),
      mergeCart: vi.fn().mockResolvedValue({
        cart: {
          revision: 1,
          lines: [{ productId: 'prod-1', variantId: 'var-1', quantity: 2 }],
          acknowledgements: [{ variantId: 'var-1', acceptedQuantity: 2, status: 'accepted' }],
        },
      }),
      mergeWishlist: vi.fn().mockResolvedValue({
        wishlist: {
          revision: 1,
          items: [{ productId: 'prod-1' }],
          acknowledgements: [{ productId: 'prod-1', status: 'accepted' }],
        },
      }),
    };

    openPage('/account/sign-in', sessionApi(), commerceApi);
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByText('customer-1 / 1')).toBeVisible();
    await waitFor(() => {
      expect(commerceApi.mergeCart).toHaveBeenCalledTimes(1);
      expect(commerceApi.mergeWishlist).toHaveBeenCalledTimes(1);
    });
    expect(commerceApi.mergeCart.mock.calls[0][0]).toEqual([
      { productId: 'prod-1', variantId: 'var-1', quantity: 2 },
    ]);
    expect(commerceApi.mergeWishlist.mock.calls[0][0]).toEqual(['prod-1']);
  });

  it('keeps email sign-in available with no Firebase environment', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    openPage('/account/sign-in', sessionApi());
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeVisible();
  });
});
