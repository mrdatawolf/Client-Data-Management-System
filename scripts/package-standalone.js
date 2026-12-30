/**
 * Package Standalone Server
 *
 * Packages the Next.js standalone build for distribution.
 * Creates a dist-server folder with all necessary files.
 *
 * Run with: npm run build:standalone
 */

const fs = require('fs');
const path = require('path');
require('./strip-build-env.js');

// Get version from package.json
function getVersion() {
  const packagePath = path.join(__dirname, '..', 'package.json');
  const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  return packageJson.version;
}

const version = getVersion();

console.log('');
console.log('========================================');
console.log('  Package Standalone Server');
console.log(`  Version: ${version}`);
console.log('========================================');
console.log('');
console.log('Packaging standalone server for distribution...');

const distDir = path.join(__dirname, '..', 'dist-server');
// Next.js standalone output is at .next/standalone/ (server.js at root, not in a project-name subdirectory)
const standaloneDir = path.join(__dirname, '..', '.next', 'standalone');
const publicDir = path.join(__dirname, '..', 'public');
const staticDir = path.join(__dirname, '..', '.next', 'static');

// Folders to exclude when copying (build artifacts that shouldn't be included)
// Note: Do NOT exclude .next - the standalone server needs its .next folder for BUILD_ID, manifests, etc.
const EXCLUDE_FOLDERS = [
  'dist-electron',
  'dist-server',
  '.node-portable',
  'temp-server-build',
  'distribute',        // Contains built client exe files - must not be copied into new builds
  'distribute_server', // Contains built server exe files - must not be copied into new builds
  'electron-app',
  '.git',
];

// Files to exclude when copying (Windows reserved names cause NSIS build failures)
const EXCLUDE_FILES = [
  'nul',   // Windows reserved device name
  'con',   // Windows reserved device name
  'prn',   // Windows reserved device name
  'aux',   // Windows reserved device name
];

// Create dist-server directory if it doesn't exist
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
} else {
  // Clean existing dist-server
  console.log('Cleaning existing dist-server...');
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });
}

// Copy standalone directory (excluding build artifacts)
console.log('Copying standalone server...');
copyDir(standaloneDir, distDir, EXCLUDE_FOLDERS);

// Stamp the build so a deployed dist-server can always be identified
fs.writeFileSync(
  path.join(distDir, 'BUILD_INFO.json'),
  JSON.stringify(
    {
      version,
      builtOn: `${process.platform}-${process.arch}`,
      node: process.version,
      builtAt: new Date().toISOString(),
      note: 'Native modules (better-sqlite3) only work on hosts matching builtOn.',
    },
    null,
    2
  )
);

// Copy better-sqlite3 (and its runtime deps) to standalone node_modules
// (it's marked as external in next.config.js)
//
// IMPORTANT: better-sqlite3 is a native module — its compiled binary only
// runs on the OS/arch it was installed on. A dist-server packaged on Linux
// will NOT have a working database on Windows (and vice versa). Build the
// Windows deliverables on the Windows server.
console.log('Copying better-sqlite3 for SQLite support...');
console.log(`  NOTE: packaging on ${process.platform}-${process.arch} — this dist-server's`);
console.log(`  database (better-sqlite3) will only work on ${process.platform}-${process.arch} hosts.`);
for (const pkg of ['better-sqlite3', 'bindings', 'file-uri-to-path']) {
  const srcDir = path.join(__dirname, '..', 'node_modules', pkg);
  const destDir = path.join(distDir, 'node_modules', pkg);
  if (fs.existsSync(srcDir)) {
    copyDir(srcDir, destDir);
    console.log(`  ${pkg} copied successfully`);
  } else {
    console.warn(`  Warning: ${pkg} not found in node_modules`);
  }
}

// Copy static files
console.log('Copying static files...');
const distStaticDir = path.join(distDir, '.next', 'static');
if (!fs.existsSync(distStaticDir)) {
  fs.mkdirSync(distStaticDir, { recursive: true });
}
copyDir(staticDir, distStaticDir);

// Copy public folder
console.log('Copying public folder...');
if (fs.existsSync(publicDir)) {
  const distPublicDir = path.join(distDir, 'public');
  if (fs.existsSync(distPublicDir)) {
    fs.rmSync(distPublicDir, { recursive: true, force: true });
  }
  copyDir(publicDir, distPublicDir);
}

// Create databases directory
console.log('Creating databases directory...');
const distDatabasesDir = path.join(distDir, 'databases');
if (!fs.existsSync(distDatabasesDir)) {
  fs.mkdirSync(distDatabasesDir, { recursive: true });
}

// Create data directory for auth.db
console.log('Creating data directory...');
const distDataDir = path.join(distDir, 'data');
if (!fs.existsSync(distDataDir)) {
  fs.mkdirSync(distDataDir, { recursive: true });
}

// A distribution must be deployable without access to the build host's data.
fs.writeFileSync(path.join(distDir, '.env.example'), `# Supply credentials on the server only. See README.txt.
PORT=6030
HOSTNAME=0.0.0.0
NODE_ENV=production
CDMS_ORIGIN=
DATA_API_BASE_URL=https://127.0.0.1:7310
DATA_API_TOKEN=
AUTH_DB_PATH=./data/auth.db
AUTH_ORCHESTRATOR_URL=https://orca.biztechro.com
AUTH_EXPECTED_ISSUER=https://orca.biztechro.com
DISABLE_AUTH=false
`);

// Create server wrapper that loads .env (no external dependencies)
console.log('Creating server wrapper...');
const serverWrapper = `// Server wrapper - loads .env file before starting Next.js server
// This script parses .env manually to avoid requiring dotenv package
const fs = require('fs');
const path = require('path');

// Load .env file manually
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split('\\n').forEach(line => {
    // Skip empty lines and comments
    line = line.trim();
    if (!line || line.startsWith('#')) return;

    // Parse KEY=VALUE (handle quoted values)
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      let value = match[2].trim();
      // Remove surrounding quotes if present
      if ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      // Only set if not already set in environment
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  });
}

// Set defaults if not in .env
process.env.PORT = process.env.PORT || '6030';
process.env.HOSTNAME = process.env.HOSTNAME || '0.0.0.0';

console.log('Starting server on port ' + process.env.PORT + '...');

// Start the Next.js server
require('./server.js');
`;
fs.writeFileSync(path.join(distDir, 'start.js'), serverWrapper);

// Create start script
console.log('Creating start script...');
const startScript = `@echo off
title Client Data Management Server v${version}
echo.
echo ========================================
echo   Client Data Management Server
echo   Version: ${version}
echo ========================================
echo.
echo Starting server on port 6030...
echo Open the configured CDMS browser origin.
echo.
echo Press Ctrl+C to stop the server
echo ========================================
echo.

node start.js

pause
`;

fs.writeFileSync(path.join(distDir, 'start-server.bat'), startScript);

// Create README
console.log('Creating README...');
const readmeContent = `# Client Data Management Server v${version}

1. Use the same Node major version and platform as BUILD_INFO.json.
2. On the deployment server, supply settings through the protected service
   environment or copy .env.example to .env with restricted permissions.
   Set CDMS_ORIGIN to the exact browser origin without a trailing slash.
   Configure the API loopback HTTPS port, a dedicated 64-character lowercase
   hex DATA_API_TOKEN and the matching digest on the API. Set NODE_EXTRA_CA_CERTS
   in the process environment before starting Node if using a private CA.
3. Preserve the local auth and preferences database on upgrade. Set AUTH_DB_PATH
   to a persistent absolute path outside the install tree. Back up this database
   and runtime configuration before reinstalling or uninstalling.
4. Run node start.js from this folder or use start-server.bat. After sign-in
   at CDMS_ORIGIN, verify /api/health, client selection and phone lists.
`;

fs.writeFileSync(path.join(distDir, 'README.txt'), readmeContent);

console.log('');
console.log('========================================');
console.log('  Server package created successfully!');
console.log('========================================');
console.log(`  Version: ${version}`);
console.log(`  Output: dist-server/`);
console.log('========================================');
console.log('');
console.log('IMPORTANT: This package requires Node.js to run.');
console.log('Check BUILD_INFO.json for the required Node version and platform.');
console.log('');
console.log('To test: cd dist-server && start-server.bat');
console.log('');

// Helper function to recursively copy directory with optional exclusions
function copyDir(src, dest, excludeFolders = []) {
  if (!fs.existsSync(src)) {
    console.warn(`Warning: Source directory not found: ${src}`);
    return;
  }

  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (let entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (/^\.env/i.test(entry.name)) continue;
    if (src === standaloneDir && /^(data|examples)$/i.test(entry.name)) continue;

    // Materialize symbolic links (junctions on Windows) as real copies.
    // Turbopack's standalone output aliases serverExternalPackages through
    // symlinks (e.g. .next/node_modules/better-sqlite3-<hash> -> better-sqlite3);
    // skipping them ships a build whose externals cannot resolve. Copying the
    // resolved content creates no symlinks, so no EPERM risk on Windows.
    if (entry.isSymbolicLink()) {
      try {
        const target = fs.realpathSync(srcPath);
        if (/^\.env/i.test(path.basename(target))) continue;
        if (fs.statSync(target).isDirectory()) {
          console.log(`  Materializing symlinked folder: ${entry.name}`);
          copyDir(target, destPath, excludeFolders);
        } else {
          fs.copyFileSync(target, destPath);
        }
      } catch (err) {
        console.warn(`  Skipping broken symlink: ${entry.name} (${err.message})`);
      }
      continue;
    }

    // Skip excluded folders
    if (entry.isDirectory() && excludeFolders.includes(entry.name)) {
      console.log(`  Skipping excluded folder: ${entry.name}`);
      continue;
    }

    // Skip excluded files (Windows reserved names)
    if (!entry.isDirectory() && EXCLUDE_FILES.includes(entry.name.toLowerCase())) {
      console.log(`  Skipping excluded file: ${entry.name}`);
      continue;
    }

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, excludeFolders);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}
