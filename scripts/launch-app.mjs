#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.ktx2': 'image/ktx2',
  '.hdr': 'application/octet-stream',
  '.exr': 'application/octet-stream',
};

const COMP_ASSET_EXTS = /\.(glb|gltf|bin|png|jpg|jpeg|webp|ktx2)$/i;

// Parse optional CLI file argument (e.g., from Dolphin "Open With" or terminal)
const rawArg = process.argv.slice(2).find((a) => !a.startsWith('-'));
let cliAssetFile = null;
let cliAssetDir = null;
if (rawArg) {
  const resolved = path.resolve(rawArg);
  if (fs.existsSync(resolved) && fs.statSync(resolved).isFile() && /\.(glb|gltf)$/i.test(resolved)) {
    cliAssetFile = resolved;
    cliAssetDir = path.dirname(resolved);
  }
}

// Auto-build dist/ if missing
if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.log('[Preview Lab] dist/ missing — building production bundle...');
  const build = spawnSync('npm', ['run', 'build'], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit',
  });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

function collectCliAssetFiles() {
  if (!cliAssetFile || !cliAssetDir) return [];
  const primaryName = path.basename(cliAssetFile);
  if (primaryName.toLowerCase().endsWith('.glb')) {
    return [primaryName];
  }
  // For .gltf, expose companion .bin and image files in the same folder
  const results = [primaryName];
  try {
    for (const entry of fs.readdirSync(cliAssetDir)) {
      if (entry === primaryName) continue;
      const full = path.join(cliAssetDir, entry);
      if (fs.statSync(full).isFile() && COMP_ASSET_EXTS.test(entry)) {
        results.push(entry);
      }
    }
  } catch {}
  return results;
}

const activeHeartbeats = new Set();
let hadClient = false;
let shutdownTimer = null;

function scheduleShutdownIfIdle(server, delayMs = 2500) {
  if (shutdownTimer) clearTimeout(shutdownTimer);
  if (activeHeartbeats.size > 0) return;
  shutdownTimer = setTimeout(() => {
    if (activeHeartbeats.size === 0) {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 500);
    }
  }, delayMs);
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
  const pathname = decodeURIComponent(reqUrl.pathname);

  // SSE lifecycle heartbeat so server exits cleanly when app window closes
  if (pathname === '/__heartbeat') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    hadClient = true;
    activeHeartbeats.add(res);
    if (shutdownTimer) {
      clearTimeout(shutdownTimer);
      shutdownTimer = null;
    }
    req.on('close', () => {
      activeHeartbeats.delete(res);
      if (hadClient && activeHeartbeats.size === 0) {
        scheduleShutdownIfIdle(server, 2500);
      }
    });
    return;
  }

  // CLI / "Open With" file bridge
  if (pathname === '/__cli-asset/meta' && cliAssetFile) {
    const files = collectCliAssetFiles();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ primary: path.basename(cliAssetFile), files }));
    return;
  }

  if (pathname.startsWith('/__cli-asset/file/') && cliAssetDir) {
    const rel = pathname.slice('/__cli-asset/file/'.length);
    const safePath = path.resolve(cliAssetDir, rel);
    if (!safePath.startsWith(cliAssetDir + path.sep) || !fs.existsSync(safePath)) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
    fs.createReadStream(safePath).pipe(res);
    return;
  }

  // Serve static production files from dist/
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let targetFile = path.resolve(DIST_DIR, relPath);
  if (!targetFile.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    targetFile = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(targetFile).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(targetFile).pipe(res);
});

function findChromiumBrowser() {
  const candidates = [
    '/usr/bin/brave-browser',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ];
  return candidates.find((bin) => fs.existsSync(bin)) ?? null;
}

server.listen(0, '127.0.0.1', () => {
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 41730;
  const query = cliAssetFile ? '?app=1&cliAsset=1' : '?app=1';
  const appUrl = `http://127.0.0.1:${port}/${query}`;

  if (process.env.PREVIEW_LAB_NO_BROWSER === '1') {
    console.log(`PREVIEW_LAB_URL=${appUrl}`);
    return;
  }

  const browserBin = findChromiumBrowser();
  if (browserBin) {
    const profileDir = path.join(os.homedir(), '.cache', 'threejs-preview-lab-profile');
    fs.mkdirSync(profileDir, { recursive: true });

    const child = spawn(
      browserBin,
      [
        `--app=${appUrl}`,
        '--class=threejs-preview-lab',
        '--window-size=1440,900',
        `--user-data-dir=${profileDir}`,
        '--no-first-run',
        '--no-default-browser-check',
      ],
      {
        stdio: 'ignore',
        detached: false,
      },
    );

    child.on('exit', () => {
      // Wait briefly in case browser handed off window to an already-open profile
      scheduleShutdownIfIdle(server, hadClient ? 1500 : 12000);
    });
  } else {
    // Fallback to system default browser
    spawn('xdg-open', [appUrl], { stdio: 'ignore', detached: true }).unref();
    // Safety timeout if browser never connects
    setTimeout(() => {
      if (!hadClient) scheduleShutdownIfIdle(server, 1000);
    }, 30000);
  }
});

process.on('SIGINT', () => server.close(() => process.exit(0)));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
