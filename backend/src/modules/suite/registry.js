'use strict';
// Cellivo's core is ESM; the dashboard code in this folder is CommonJS. suite.routes.js fills these in
// before anything else here is loaded, so the CommonJS side never has to require() an ES module.
module.exports = {
  tenantPlugin: null,
  protect: null,
  subscriptionGuard: null,
  currentTenantId: null,
};
