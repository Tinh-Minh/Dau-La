// GitHub-Hosted In-App OTA Delta Manifest & Bundle Builder for Đấu Tu Đại Lục (0 VPS Cost)
// Usage:
//   node scripts/build_ota_bundle.mjs
//   node scripts/build_ota_bundle.mjs --out-dir dist-ota
//
// Scans deployable game runtime payload (game.html, version.json, manifest.json, js/, css/, assets/, config/),
// computes SHA-256 & byte size for every file, excludes dev/test/report/shell junk, and writes ota-manifest.json.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

export const OTA_INCLUDE_FILES = ['game.html', 'version.json', 'manifest.json'];
export const OTA_INCLUDE_DIRS = ['js', 'css', 'assets', 'config'];

export const OTA_EXCLUDED_SEGMENTS = new Set([
  '.git',
  '.github',
  'node_modules',
  'tests',
  'desktop',
  'mobile',
  'dist',
  'dist-ota',
  'database',
  'scripts',
  '__pycache__',
  '.ota_staging',
  '.ota_backup',
]);

export function shouldExcludeFromOta(relPosixPath) {
  const clean = String(relPosixPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean) return true;
  const segments = clean.split('/');
  for (const seg of segments) {
    if (OTA_EXCLUDED_SEGMENTS.has(seg)) return true;
    if (seg.startsWith('tmp_')) return true;
  }
  const base = segments[segments.length - 1];
  if (base.endsWith('_REPORT.md') || base.endsWith('.md') || base.endsWith('.py')) return true;
  if (base.startsWith('.DS_Store') || base.endsWith('.log') || base.endsWith('.map')) return true;
  return false;
}

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkRuntimeFiles(rootDir, currentDir, acc = []) {
  if (!fs.existsSync(currentDir)) return acc;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const abs = path.join(currentDir, entry.name);
    const rel = path.relative(rootDir, abs).replace(/\\/g, '/');
    if (shouldExcludeFromOta(rel)) continue;
    if (entry.isDirectory()) {
      walkRuntimeFiles(rootDir, abs, acc);
    } else if (entry.isFile()) {
      acc.push({ abs, rel });
    }
  }
  return acc;
}

export function computeOtaDelta(localManifest, remoteManifest) {
  const localFiles = (localManifest && typeof localManifest.files === 'object' && localManifest.files) || {};
  const remoteFiles = (remoteManifest && typeof remoteManifest.files === 'object' && remoteManifest.files) || {};

  const toDownload = [];
  let unchangedCount = 0;
  let totalDownloadBytes = 0;

  for (const [relPath, meta] of Object.entries(remoteFiles)) {
    if (!meta || typeof meta.sha256 !== 'string') continue;
    const prev = localFiles[relPath];
    if (prev && prev.sha256 === meta.sha256 && Number(prev.size) === Number(meta.size)) {
      unchangedCount += 1;
    } else {
      const size = Math.max(0, Number(meta.size) || 0);
      toDownload.push({
        path: relPath,
        sha256: meta.sha256,
        size,
        reason: prev ? 'modified' : 'added',
      });
      totalDownloadBytes += size;
    }
  }

  const removedPaths = [];
  for (const relPath of Object.keys(localFiles)) {
    if (!Object.prototype.hasOwnProperty.call(remoteFiles, relPath)) {
      removedPaths.push(relPath);
    }
  }

  const sameVersion = Boolean(
    localManifest &&
    remoteManifest &&
    String(localManifest.version || '') === String(remoteManifest.version || '') &&
    String(localManifest.build || '') === String(remoteManifest.build || '')
  );

  return {
    toDownload,
    unchangedCount,
    removedPaths,
    totalDownloadBytes,
    needsUpdate: toDownload.length > 0 || removedPaths.length > 0 || !sameVersion,
  };
}

export function buildOtaManifest({
  rootDir = ROOT,
  outManifestPath = path.join(ROOT, 'ota-manifest.json'),
  bundleOutDir = null,
  baseUrl = null,
} = {}) {
  const versionJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'version.json'), 'utf8'));
  let otaCfg = {};
  const otaCfgPath = path.join(rootDir, 'config', 'ota-config.json');
  if (fs.existsSync(otaCfgPath)) {
    otaCfg = JSON.parse(fs.readFileSync(otaCfgPath, 'utf8'));
  }

  const resolvedBaseUrl = String(
    baseUrl || otaCfg.baseUrl || 'https://tinh-minh.github.io/Dau-La/'
  ).replace(/\/?$/, '/');
  const fallbackBaseUrl = String(
    otaCfg.fallbackBaseUrl || 'https://dau-tu-dai-luc.pages.dev/'
  ).replace(/\/?$/, '/');

  const collected = [];
  for (const relFile of OTA_INCLUDE_FILES) {
    const abs = path.join(rootDir, relFile);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile() && !shouldExcludeFromOta(relFile)) {
      collected.push({ abs, rel: relFile.replace(/\\/g, '/') });
    }
  }
  for (const relDir of OTA_INCLUDE_DIRS) {
    walkRuntimeFiles(rootDir, path.join(rootDir, relDir), collected);
  }

  collected.sort((a, b) => a.rel.localeCompare(b.rel));

  const files = {};
  let totalBytes = 0;
  for (const item of collected) {
    const buf = fs.readFileSync(item.abs);
    const hash = sha256Buffer(buf);
    files[item.rel] = {
      sha256: hash,
      size: buf.length,
    };
    totalBytes += buf.length;
  }

  const manifest = {
    schemaVersion: 1,
    version: String(versionJson.version || '2.18.2'),
    build: String(versionJson.build || ''),
    minShellVersion: Math.max(1, Number(versionJson.minShellVersion || otaCfg.minShellVersion || 2)),
    mandatory: Boolean(versionJson.mandatory || false),
    publishedAt: new Date().toISOString(),
    baseUrl: resolvedBaseUrl,
    fallbackBaseUrl,
    totalFiles: collected.length,
    totalBytes,
    files,
  };

  if (outManifestPath) {
    fs.mkdirSync(path.dirname(outManifestPath), { recursive: true });
    fs.writeFileSync(outManifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }

  if (bundleOutDir) {
    fs.rmSync(bundleOutDir, { recursive: true, force: true });
    fs.mkdirSync(bundleOutDir, { recursive: true });
    for (const item of collected) {
      const dest = path.join(bundleOutDir, item.rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(item.abs, dest);
    }
    fs.writeFileSync(path.join(bundleOutDir, 'ota-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    // Also copy index.html for GitHub Pages landing page
    const indexSrc = path.join(rootDir, 'index.html');
    if (fs.existsSync(indexSrc)) {
      fs.copyFileSync(indexSrc, path.join(bundleOutDir, 'index.html'));
    }
  }

  return manifest;
}

function parseCliArgs(argv) {
  const opts = { outDir: null, baseUrl: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out-dir' && argv[i + 1]) {
      opts.outDir = path.resolve(ROOT, argv[++i]);
    } else if (argv[i] === '--base-url' && argv[i + 1]) {
      opts.baseUrl = argv[++i];
    }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const cli = parseCliArgs(process.argv.slice(2));
  const manifest = buildOtaManifest({
    rootDir: ROOT,
    outManifestPath: path.join(ROOT, 'ota-manifest.json'),
    bundleOutDir: cli.outDir,
    baseUrl: cli.baseUrl,
  });
  console.log(
    `OTA_MANIFEST_BUILT: v${manifest.version} (${manifest.totalFiles} files, ${(manifest.totalBytes / (1024 * 1024)).toFixed(2)} MB) -> ota-manifest.json`
  );
}
