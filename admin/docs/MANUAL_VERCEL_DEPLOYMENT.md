# AYRA unified frontend & admin Vercel deployment

The storefront and AYRA Operations Console share the existing frontend Vercel project (`kammari-venkatesh/jwellery-frontend`), serving customer routes at `/` and the lazy-loaded operations console under `/admin` on the same origin (`https://jwellery-frontend-azure.vercel.app`). Do not create a separate admin Vercel project or backend.

## Frontend Vercel project settings

If Vercel Root Directory is set to `client` (with "Include source files outside of the Root Directory" enabled):

| Setting                                         | Value                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| Git repository                                  | `kammari-venkatesh/jwellery-frontend`                                           |
| Production branch                               | `main`                                                                          |
| Root Directory                                  | `client`                                                                        |
| Framework Preset                                | Vite                                                                            |
| Node.js                                         | 24.x                                                                            |
| Install Command                                 | `npm ci --prefix .. --include=dev`                                              |
| Build Command                                   | `npm --prefix .. run build:unified`                                             |
| Output Directory                                | `dist`                                                                          |
| Include source files outside the Root Directory | Enabled for the workspace lockfile, `@jewellery/shared`, and `@jewellery/admin` |

If building from the repository root instead, use `npm ci --include=dev`, `npm run build:unified`, and output directory `client/dist`. Both `vercel.json` and `client/vercel.json` proxy `/api/*` to the single Express backend before the SPA fallback and apply `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store` to `/admin` and `/admin/*`.

Keep `VITE_API_BASE_URL` unset or `/api/v1` and set `VITE_SITE_ORIGIN=https://jwellery-frontend-azure.vercel.app`. Admin always forces API mode in production and attaches `X-Ayra-Session: admin`. Keep database credentials in the backend Vercel project. The current administrator sign-in uses a private passphrase and does not depend on a TOTP key.

## Backend Vercel project environment variables

Configure both origins to the unified storefront domain in the backend Vercel project (`jwellery-backend-theta.vercel.app`), then redeploy both projects:

- `CLIENT_ORIGIN=https://jwellery-frontend-azure.vercel.app`
- `ADMIN_ORIGIN=https://jwellery-frontend-azure.vercel.app`

Both customer (`__Host-ayra_session`, 24-hour TTL) and administrator (`__Host-ayra_admin_session`, 4-hour TTL) cookies remain host-locked, `Secure`, `HttpOnly`, and `SameSite=Lax` with strict server-side role verification. Use the backend provisioning script to create the username, then verify `/admin/login`, `/api/v1/health`, `/api/v1/ready`, and `/api/v1/ready/writes` after redeploying.
