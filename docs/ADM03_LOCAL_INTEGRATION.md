# ADM-03 local integration preview

The integration branch replays Antigravity's `a9f7d04` on verified production `adb697c` without rewriting the original worktree. Customers, Discounts and Staff & Access keep their approved components and fixture data. The Media Library source and its ADM-02 integration regression are byte-for-byte equal to `adb697c`. The existing Cloudinary capability restrictions remain in effect.

## Start the authenticated preview

Use Node 24, npm 11 and a local MongoDB binary. Run `npm ci` in the frontend and backend checkouts if their dependencies are missing. From the root of the frontend integration checkout, run:

```sh
node scripts/preview-adm03.mjs \
  /Users/venkatesh/.codex/worktrees/ayra-adm03-backend/backend \
  /Users/venkatesh/.cache/mongodb-binaries/mongod-arm64-darwin-8.2.6
```

Use ADM-03 backend checkpoint `19a82d0` or a descendant that retains the query fix. The launcher starts Vite, Express and a fresh single-node MongoDB replica set on loopback. It creates authentication, catalogue and business indexes in a new test namespace and provisions a temporary local administrator. It prints the login URL and a private temporary JSON file containing the generated username and password. Stop it with Ctrl+C to close the local processes and remove the disposable data and credentials. The launcher has no production host, credentials or database inputs.

Sign in using the generated local account and open Customers, Discounts or Staff & Access through the sidebar. Sign-in and ADM-02 data use the isolated backend. The ADM-03 interfaces use explicitly enabled development fixtures. UI fixture operations do not persist to the local backend. The standalone ADM-03 backend GETs use the disposable MongoDB database and return only records that actually exist there.

## Wire Antigravity to the backend contract next

Use `docs/ADM03_API_CONTRACT.md` in the backend checkout as the source for DTO field names, IDs, pagination, permissions, revision conflicts, and unavailable capabilities. The frontend API adapter still fails closed. Switch each workspace to the documented live API only after its mapping and behavior have been verified against real synthetic database records in the isolated environment. Retain null for unavailable spend, order aggregates and addresses. Keep invitations, role assignment, checkout discounts and other unavailable actions disabled. Leave fixture mode explicit and development-only. Navigation is hard-gated out of production even if preview flags are mistakenly set.

## Verification

- All 80 administrator tests passed with zero automatic retries, including the ADM-02 Media regressions and navigation checks.
- Lint and the unified production build passed. The build was exercised with preview flags set and excluded the ADM-03 fixture payload. Vite retained the existing large-chunk advisory.
- Chromium verified that unauthenticated access redirects to login, the real local login succeeds, and Customers, Discounts, Staff & Access and Media Library render without page errors. Separate authenticated read-only requests to Customers, Discounts, Access, Settings and Media returned success. The disposable customer and discount lists were empty, independently of the UI fixtures.
- The local preview exposed a backend query-casting regression under the standard Mongoose sanitizer. Backend checkpoint `19a82d0` marks only validated, server-built operators as trusted while keeping global sanitization enabled. All 200 backend regressions and 115 disposable MongoDB tests passed with zero automatic retries.
