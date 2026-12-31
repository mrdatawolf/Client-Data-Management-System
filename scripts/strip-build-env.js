// Next can explicitly copy loaded environment files even when tracing excludes them.
const fs = require('node:fs');
const path = require('node:path');

function stripBuildEnv() {
  const root = fs.realpathSync(path.join(__dirname, '..'));
  const dir = path.join(root, '.next', 'standalone');
  // Never follow a redirected output directory outside the build.
  if (fs.realpathSync(dir) !== dir) throw new Error('Unexpected standalone output path');
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^\.env/i.test(entry.name)) fs.unlinkSync(path.join(dir, entry.name));
  }
}

// Auth SQLite files may have sidecars. Restrict directory checks to the
// application root so framework and dependency folders named "data" still work.
function isLocalFile(name, atRoot) {
  return /^\.env/i.test(name)
    || /\.(?:db|sqlite|sqlite3)(?:-(?:journal|shm|wal))?$/i.test(name)
    || /\.(?:xlsx|key|pem|pfx|p12)$/i.test(name)
    || (atRoot && /^(?:data|databases|examples)$/i.test(name));
}

// Generate a known-clean template at each packaging step. An existing
// .env.example can itself contain local credentials after a smoke test.
function writeTemplate(dir) {
  fs.writeFileSync(path.join(dir, '.env.example'), `# Configure these on the deployment server only. See README.txt.
PORT=6030
HOSTNAME=0.0.0.0
NODE_ENV=production
DISABLE_AUTH=false
DATA_API_BASE_URL=https://127.0.0.1:7310
DATA_API_TOKEN=
# NODE_EXTRA_CA_CERTS=
AUTH_DB_PATH=./data/auth.db
AUTH_ORCHESTRATOR_URL=https://orca.biztechro.com
AUTH_EXPECTED_ISSUER=https://orca.biztechro.com
# FALLBACK_ADMIN_USERNAME=
# FALLBACK_ADMIN_PASSWORD=
# JWT_SECRET=
`);
}

if (require.main === module) stripBuildEnv();
module.exports = { stripBuildEnv, isLocalFile, writeTemplate };
