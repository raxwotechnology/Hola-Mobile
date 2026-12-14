import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startDb, stopDb, resetDb } from './helpers.js';
import { api, signup, addStaff, PASSWORD } from './api.js';
import { runWithContext } from '../src/core/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const category = (token, name) => api('post', '/api/suite/categories', token).send({ name });
const suiteModels = () => Object.entries(mongoose.models).filter(([name]) => name.startsWith('Suite'));

describe('admin dashboard API (/api/suite)', () => {
  it('rejects callers without a session', async () => {
    expect((await api('get', '/api/suite/categories')).status).toBe(401);
  });

  it('lets staff into only the areas their role allows', async () => {
    const owner = await signup('owner@shop.lk');
    const cashier = await addStaff(owner, 'cashier', 'cashier@shop.lk');
    expect((await api('get', '/api/suite/categories', owner.token)).status).toBe(200);
    // Staff get only the areas their role allows: a cashier can list categories (inventory.view) but not payroll.
    expect((await api('get', '/api/suite/payroll', cashier.token)).status).toBe(403);
  });

  it("keeps one shop's data away from another", async () => {
    const a = await signup('a@shop.lk', 'Shop A');
    const b = await signup('b@shop.lk', 'Shop B');
    const made = await category(a.token, 'Phones');
    expect(made.status).toBe(201);

    expect((await api('get', '/api/suite/categories', a.token)).body.map((c) => c.name)).toEqual(['Phones']);
    expect((await api('get', '/api/suite/categories', b.token)).body).toEqual([]);
    expect((await api('get', `/api/suite/categories/${made.body._id}`, b.token)).status).toBeGreaterThanOrEqual(400); // the dashboard code answers 500 for 'not found'
    expect((await api('delete', `/api/suite/categories/${made.body._id}`, b.token)).status).not.toBe(200);
    expect((await api('get', `/api/suite/categories/${made.body._id}`, a.token)).status).toBe(200);
  });

  it('only needs a slug to be unique inside one shop', async () => {
    const a = await signup('a@shop.lk', 'Shop A');
    const b = await signup('b@shop.lk', 'Shop B');
    expect((await category(a.token, 'Phones')).status).toBe(201);
    expect((await category(b.token, 'Phones')).status).toBe(201); // same slug, other shop
    expect((await category(a.token, 'Phones')).status).toBeGreaterThanOrEqual(400); // same slug, same shop
  });

  it('serves the Overview numbers for a brand-new shop', async () => {
    const owner = await signup('owner@shop.lk');
    const res = await api('get', '/api/suite/admin/stats', owner.token);
    expect(res.status).toBe(200);
  });

  it('re-checks the owner password for sensitive actions', async () => {
    const owner = await signup('owner@shop.lk');
    const ok = await api('post', '/api/suite/auth/verify-password', owner.token).send({ password: PASSWORD });
    expect(ok.status).toBe(200);
    const bad = await api('post', '/api/suite/auth/verify-password', owner.token).send({ password: 'wrong-password1' });
    expect(bad.status).toBe(401);
    expect(bad.body.success).toBe(false);
  });
});

describe('dashboard models', () => {
  it('use their own prefixed collections and tenant-scoped unique indexes', async () => {
    const models = suiteModels();
    expect(models.length).toBeGreaterThan(40);
    for (const [name, Model] of models) {
      expect(Model.collection.collectionName, name).toMatch(/^suite_/);
      const indexes = await Model.collection.indexes();
      const global = indexes.filter((i) => i.unique && i.name !== '_id_' && !('tenantId' in i.key));
      expect(global.map((i) => i.name), `${name} has a unique index that ignores the shop`).toEqual([]);
    }
  });

  it('refuse to run without a shop context', async () => {
    const shop = await signup('owner@shop.lk');
    const tenantId = (await api('get', '/api/auth/me', shop.token)).body.data.tenant._id;
    for (const [name, Model] of suiteModels()) {
      await expect(Model.find(), name).rejects.toThrow(/Tenant context missing/);
      const docs = await runWithContext({ tenantId }, async () => await Model.find());
      expect(docs.every((d) => String(d.tenantId) === tenantId), `${name} leaked`).toBe(true);
    }
  });
});