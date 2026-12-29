// Production Packaging & Security Gate Script for Cloudflare Pages (Đấu Tu Đại Lục)
// Usage: node scripts/build_prod.mjs
// - Scans repository for leaked secrets before building.
// - Copies deployable web bundle into dist/ (gitignored) without touching dev files.
// - If esbuild is installed locally, minifies JS/CSS in-place inside dist/ while preserving ESM paths.
// - Validates dist/ integrity (required files, JSON syntax, and node --check on dist/js/**/*.js).

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const SECRET_PATTERNS = [
  { name: 'Supabase service_role key reference', re: /\bservice_role\b/i },
  { name: 'Private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'Direct Postgres credentials URI', re: /postgres(?:ql)?:\/\/[^/\s:@]+:[^/\s@]+@/i },
  { name: 'Supabase secret env leak', re: /SUPABASE_SERVICE_ROLE_KEY\s*=\s*["']?[A-Za-z0-9._-]{20,}/ },
];

const SCAN_ROOTS = ['js', 'css', 'config', 'database', 'desktop', 'mobile', 'game.html', 'index.html', 'sw.js', 'version.json', '_headers'];
const TEXT_EXTS = new Set(['.js', '.mjs', '.cjs', '.json', '.html', '.css', '.sql', '.java', '.xml', '.yml', '.yaml', '']);

const COPY_FILES = ['game.html', 'index.html', 'manifest.json', 'version.json', 'sw.js', '_headers'];
const OPTIONAL_COPY_FILES = ['ota-manifest.json'];
const COPY_DIRS = ['config', 'css', 'js', 'assets'];

function walkFiles(targetPath, acc = []) {
  if (!fs.existsSync(targetPath)) return acc;
  const st = fs.statSync(targetPath);
  if (st.isFile()) {
    acc.push(targetPath);
    return acc;
  }
  if (st.isDirectory()) {
    for (const entry of fs.readdirSync(targetPath)) {
      if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
      walkFiles(path.join(targetPath, entry), acc);
    }
  }
  return acc;
}

export function scanForSecrets(rootDir = ROOT) {
  const hits = [];
  for (const rel of SCAN_ROOTS) {
    const abs = path.join(rootDir, rel);
    const files = walkFiles(abs, []);
    for (const f of files) {
      const ext = path.extname(f).toLowerCase();
      const base = path.basename(f);
      if (!TEXT_EXTS.has(ext) && base !== '_headers') continue;
      const content = fs.readFileSync(f, 'utf8');
      for (const pat of SECRET_PATTERNS) {
        if (pat.re.test(content)) {
          // Allow benign SQL comments/doc strings only if explicitly not a key assignment? No — block all service_role tokens cleanly.
          hits.push({ file: path.relative(rootDir, f), pattern: pat.name });
        }
      }
    }
  }
  return hits;
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

async function tryMinifyWithEsbuild(distDir) {
  let esbuild = null;
  try {
    esbuild = await import('esbuild');
  } catch {
    return { used: false, count: 0 };
  }
  const targets = [
    ...walkFiles(path.join(distDir, 'js')).filter((f) => f.endsWith('.js')),
    ...walkFiles(path.join(distDir, 'css')).filter((f) => f.endsWith('.css')),
  ];
  let count = 0;
  for (const file of targets) {
    const loader = file.endsWith('.css') ? 'css' : 'js';
    const src = fs.readFileSync(file, 'utf8');
    const out = await esbuild.transform(src, {
      loader,
      minify: true,
      format: loader === 'js' ? 'esm' : undefined,
      target: loader === 'js' ? 'es2020' : undefined,
    });
    fs.writeFileSync(file, out.code, 'utf8');
    count++;
  }
  return { used: true, count };
}

async function runBuild() {
  console.log('1) Scanning workspace for leaked secrets...');
  const secretHits = scanForSecrets(ROOT);
  if (secretHits.length > 0) {
    console.error('BUILD ABORTED — Secret scan hits:', JSON.stringify(secretHits, null, 2));
    process.exit(1);
  }
  console.log('   PASS: 0 leaked secrets found.');

  console.log('2) Preparing clean dist/ directory...');
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  for (const f of COPY_FILES) {
    const src = path.join(ROOT, f);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required file for production build: ${f}`);
    }
    fs.copyFileSync(src, path.join(DIST, f));
  }
  for (const f of OPTIONAL_COPY_FILES) {
    const src = path.join(ROOT, f);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(DIST, f));
    }
  }
  for (const d of COPY_DIRS) {
    const src = path.join(ROOT, d);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required directory for production build: ${d}`);
    }
    copyDirRecursive(src, path.join(DIST, d));
  }

  console.log('3) Checking optional esbuild minification...');
  const minRes = await tryMinifyWithEsbuild(DIST);
  if (minRes.used) {
    console.log(`   Minified ${minRes.count} JS/CSS files via esbuild (ESM paths preserved).`);
  } else {
    console.log('   esbuild not installed — kept clean unminified ESM bundle (ready for Cloudflare Pages).');
  }

  console.log('4) Validating dist/ output...');
  JSON.parse(fs.readFileSync(path.join(DIST, 'version.json'), 'utf8'));
  JSON.parse(fs.readFileSync(path.join(DIST, 'config', 'live-release.json'), 'utf8'));
  const distJs = walkFiles(path.join(DIST, 'js')).filter((f) => f.endsWith('.js'));
  distJs.push(path.join(DIST, 'sw.js'));
  for (const jf of distJs) {
    execFileSync(process.execPath, ['--check', jf], { stdio: 'pipe' });
  }
  const sprites = walkFiles(path.join(DIST, 'assets', 'sprites'));
  console.log(`   PASS: Verified ${distJs.length} JS files (0 syntax errors) & ${sprites.length} sprites in dist/.`);
  console.log('BUILD_PROD_OK');
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runBuild().catch((err) => {
    console.error('BUILD_PROD_FAILED:', err);
    process.exit(1);
  });
}
