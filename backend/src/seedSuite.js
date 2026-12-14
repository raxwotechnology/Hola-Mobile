// Fills the dashboard "suite" HR side of Demo Mobile (stores + employees) so Employee Directory is not empty.
// Run after `npm run seed`. Safe to re-run: skipped if the demo employees exist.
import { createRequire } from 'module';
import mongoose from 'mongoose';
import { assertConfig, config } from './core/config.js';
import connectDB from './core/db.js';
import { runAsPlatform, runWithContext } from './core/tenantContext.js';
import User from './modules/users/User.model.js';
import tenantPlugin from './core/tenantPlugin.js';

if (config.env === 'production') {
  console.error('Refusing to seed demo data when NODE_ENV=production.');
  process.exit(1);
}
assertConfig();

const require = createRequire(import.meta.url);
// the CommonJS suite models need the plugin registered before they load
Object.assign(require('./modules/suite/registry.js'), { tenantPlugin });
const SuiteUser = require('./modules/suite/models/User.js');
const SuiteStore = require('./modules/suite/models/Store.js');

await connectDB();
const owner = await runAsPlatform(async () => User.findOne({ email: 'owner@cellivo.lk' }));
console.log('DEBUG', owner);
if (!owner) { console.error('Demo shop not found. Run `npm run seed` first.'); process.exit(1); }

await runWithContext({ tenantId: owner.tenantId }, async () => {
  if (await SuiteUser.exists({ email: 'kasun.silva@demomobile.lk' })) { console.log('skip    suite demo data already exists'); return; }

  const PASSWORD = 'Cellivo@123';
  const staff = [
    ['Nimal Perera', 'admin', 'Management', 250000, 'owner@cellivo.lk'],
    ['Kasun Silva', 'manager', 'Operations', 120000],
    ['Tharindu Wickrama', 'manager', 'Operations', 115000],
    ['Dilini Fernando', 'cashier', 'Sales', 65000],
    ['Nadeesha Rathnayake', 'cashier', 'Sales', 62000],
    ['Ruwan Jayasinghe', 'stockEmployee', 'Warehouse', 70000],
    ['Chamara Gunasekara', 'stockEmployee', 'Warehouse', 68000],
    ['Saman Kumara', 'deliveryGuy', 'Delivery', 55000],
    ['Pradeep Madushanka', 'deliveryGuy', 'Delivery', 52000],
  ];
  const slug = (n) => n.toLowerCase().replace(/\s+/g, '.');
  const users = [];
  for (const [i, [name, role, department, salary, email]] of staff.entries()) {
    users.push(await SuiteUser.create({
      name, role, email: email || `${slug(name)}@demomobile.lk`, password: PASSWORD, phone: `077${1000000 + i * 1111}`,
      employeeInfo: {
        salary, department, joinDate: new Date(2023, i % 12, 5 + i), payType: 'monthly', status: i === 6 ? 'on_leave' : 'active',
        bankName: 'Commercial Bank', bankBranch: 'Colombo', bankAccount: `8${String(10000000 + i * 31337)}`,
        epfNo: `EPF${1000 + i}`, etfNo: `ETF${1000 + i}`, nic: `199${i}${String(1234567 + i * 11)}V`,
      },
    }));
  }
  const [main, kandy] = await SuiteStore.create([
    { managerId: users[1]._id, name: 'Demo Mobile - Colombo', slug: 'demo-mobile-colombo', city: 'Colombo', address: '12 Galle Road, Colombo 03', phone: '0112345678', operatingHours: { open: '09:00', close: '19:00' } },
    { managerId: users[2]._id, name: 'Demo Mobile - Kandy', slug: 'demo-mobile-kandy', city: 'Kandy', address: '45 Peradeniya Road, Kandy', phone: '0812345678', operatingHours: { open: '09:00', close: '18:30' } },
  ]);
  await Promise.all(users.map((u, i) => SuiteUser.updateOne({ _id: u._id }, { assignedStore: (i % 2 ? kandy : main)._id })));
  console.log(`created ${users.length} employees and 2 stores (password: ${PASSWORD})`);
});

await mongoose.disconnect();
process.exit(0);
