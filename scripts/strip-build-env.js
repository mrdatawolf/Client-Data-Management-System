// Next can explicitly copy loaded environment files even when tracing excludes them.
// Strip only generated root files, never follow a directory link out of the build.
const fs = require('node:fs');
const path = require('node:path');

const root = fs.realpathSync(path.join(__dirname, '..'));
const dir = path.join(root, '.next', 'standalone');
if (fs.realpathSync(dir) !== dir) throw new Error('Unexpected standalone output path');
for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
  if (/^\.env/i.test(entry.name)) fs.unlinkSync(path.join(dir, entry.name));
}
