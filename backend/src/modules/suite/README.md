# Admin dashboard API (`/api/suite`)

The shop owner's dashboard (HR, sales, trade-in, marketing, barcodes, suppliers, finance, analytics, settings)
is served from this folder. The code is CommonJS (see `package.json`) and sits beside Cellivo's ES-module core.

- `suite.routes.mjs` hands Cellivo's `tenantPlugin`, `protect`, `subscriptionGuard` and `currentTenantId` to
  `registry.js`, then loads `index.js`. It is loaded with `require()` so both sides share one registry.
- `suiteModel.js` prefixes models (`Suite*`) and collections (`suite_*`), applies `tenantPlugin` and scopes every
  unique index to the shop, so a SKU, IMEI or invoice number only has to be unique inside one shop.
- `middleware/authMiddleware.js` maps the Cellivo owner to the dashboard's admin user; other roles get 403.
- `POST /auth/verify-password` (and `/auth/verify-admin-password`) re-checks the owner's login password.

Tests: `backend/test/suite.test.js`.