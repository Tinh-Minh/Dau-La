// One-Touch Production Deploy Script for Đấu Tu Đại Lục -> Cloudflare Pages
// Usage: node scripts/deploy_cloudflare.mjs
// 1. Runs scripts/build_prod.mjs (secret scan + clean dist/ + JS syntax validation).
// 2. Deploys dist/ to Cloudflare Pages project "dau-tu-dai-luc" (branch=main).

import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PROJECT_NAME = 'dau-tu-dai-luc';

function runStep(label, cmd, args, { useShell = false } = {}) {
  console.log(`\n=== ${label} ===`);
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: useShell,
    env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
  });
  if (res.status !== 0) {
    console.error(`FAILED at step "${label}" (exit=${res.status})`);
    process.exit(res.status || 1);
  }
}

runStep('1/2 Build & Validate Production Bundle (dist/)', process.execPath, ['scripts/build_prod.mjs']);
if (process.platform === 'win32') {
  runStep(
    `2/2 Deploy dist/ to Cloudflare Pages (${PROJECT_NAME})`,
    'cmd.exe',
    ['/d', '/s', '/c', `npx --yes wrangler pages deploy dist --project-name=${PROJECT_NAME} --branch=main --commit-dirty=true`],
    { useShell: false }
  );
} else {
  runStep(
    `2/2 Deploy dist/ to Cloudflare Pages (${PROJECT_NAME})`,
    'npx',
    ['--yes', 'wrangler', 'pages', 'deploy', 'dist', `--project-name=${PROJECT_NAME}`, '--branch=main', '--commit-dirty=true'],
    { useShell: false }
  );
}

console.log(`\n✅ DEPLOY_CLOUDFLARE_OK -> https://${PROJECT_NAME}.pages.dev/game.html`);
