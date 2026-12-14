'use strict';
const mongoose = require('mongoose');
const registry = require('./registry');

// Dashboard models live next to Cellivo's own: a prefix on the model name and on the collection keeps
// "User", "Invoice", "Product" ... from clashing with the existing models and their data.
const PREFIX = 'Suite';
const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

// A SKU, IMEI or invoice number only has to be unique inside one shop, so every unique index gets tenantId in front.
function scopeUniqueIndexesToTenant(schema) {
  const original = schema.indexes.bind(schema);
  schema.indexes = () =>
    original().map(([fields, options]) => {
      if (!options || !options.unique || 'tenantId' in fields) return [fields, options];
      var opts = { ...options };
      if (opts.sparse) {
        // tenantId is always present, so "sparse" would no longer skip documents without the field
        delete opts.sparse;
        opts.partialFilterExpression = {
          ...opts.partialFilterExpression,
          ...Object.fromEntries(Object.keys(fields).map((k) => [k, { $exists: true }])),
        };
      }
      return [{ tenantId: 1, ...fields }, opts];
    });
}

module.exports = function suiteModel(name, schema) {
  const modelName = PREFIX + name;
  if (mongoose.models[modelName]) return mongoose.models[modelName];
  schema.plugin(registry.tenantPlugin);
  scopeUniqueIndexesToTenant(schema);
  return mongoose.model(modelName, schema, 'suite_' + snake(name));
};
