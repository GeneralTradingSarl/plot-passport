// Server administration from the command line.
//   node src/admin.js create-org "Zahia Cocoa Cooperative"   -> prints the first admin token
//   node src/admin.js token <org-id> <label> [admin|device]  -> prints a new token
import { openStore } from './store.js';

const [cmd, ...a] = process.argv.slice(2);
const store = openStore(process.env.DATA_DIR || './data');
if (cmd === 'create-org' && a[0]) {
  const r = store.createOrg(a[0]);
  console.log(`Organisation ${r.org} created.\nAdmin token (shown once, keep it secret):\n${r.adminToken}`);
} else if (cmd === 'token' && a[0] && a[1]) {
  if (!store.org(a[0])) { console.error('No such organisation.'); process.exit(1); }
  const r = store.createToken(a[0], a[1], a[2]);
  console.log(`Token ${r.id} (shown once):\n${r.token}`);
} else {
  console.log('Usage:\n  node src/admin.js create-org "<name>"\n  node src/admin.js token <org-id> <label> [admin|device]');
  process.exit(cmd ? 1 : 0);
}
store.close();
