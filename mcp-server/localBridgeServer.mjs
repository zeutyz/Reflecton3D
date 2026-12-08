import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.hdr': 'application/octet-stream',
  '.exr': 'application/octet-stream',
  '.zip': 'application/zip',
  '.webmanifest': 'application/manifest+json',
};

/**
 * Ephemeral 127.0.0.1 HTTP server bridging Reflecton3D (`dist/`), Website Parity Mini-Site
 * (`dist-parity-site/`), tokenized read-only local files (`.glb`/`.gltf`/`.hdr`/`.exr`/`.zip`),
 * and deterministic `.zip` bundle uploads from browser to disk.
 */
export class LocalBridgeServer {
  constructor(projectRoot) {
    this.projectRoot = projectRoot;
    this.distDir = path.join(projectRoot, 'dist');
    this.parityDistDir = path.join(projectRoot, 'dist-parity-site');
    this.fileTokens = new Map(); // token -> { filePath, filename }
    this.uploadTokens = new Map(); // token -> { outputPath, resolve }
    this.server = null;
    this.port = 0;
  }

  get baseUrl() {
    return `http://127.0.0.1:${this.port}`;
  }

  async start() {
    if (this.server) return this.baseUrl;
    this.server = http.createServer((req, res) => this.handleRequest(req, res));
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = this.server.address();
    this.port = typeof addr === 'object' && addr ? addr.port : 0;
    return this.baseUrl;
  }

  registerReadOnlyFile(filePath) {
    const abs = path.resolve(filePath);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`File not found: ${abs}`);
    }
    const token = crypto.randomBytes(16).toString('hex');
    const filename = path.basename(abs);
    this.fileTokens.set(token, { filePath: abs, filename });
    return {
      token,
      filename,
      url: `${this.baseUrl}/__mcp-file/${token}/${encodeURIComponent(filename)}`,
    };
  }

  registerUploadTarget(outputPath) {
    const abs = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const token = crypto.randomBytes(16).toString('hex');
    this.uploadTokens.set(token, { outputPath: abs });
    return {
      token,
      outputPath: abs,
      url: `${this.baseUrl}/__mcp-upload/${token}`,
    };
  }

  serveStaticFrom(rootDir, relPath, res) {
    const cleaned = decodeURIComponent(relPath.split('?')[0]).replace(/^\/+/, '');
    const target = path.resolve(rootDir, cleaned || 'index.html');
    if (!target.startsWith(rootDir)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const finalPath = fs.existsSync(target) && fs.statSync(target).isFile()
      ? target
      : path.join(rootDir, 'index.html');
    if (!fs.existsSync(finalPath)) {
      res.writeHead(404).end(`Missing build output at ${finalPath}`);
      return;
    }
    const ext = path.extname(finalPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(finalPath).pipe(res);
  }

  handleRequest(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }

    const url = req.url || '/';

    // 1. Read-only tokenized local disk file streaming
    if (url.startsWith('/__mcp-file/')) {
      const parts = url.slice('/__mcp-file/'.length).split('/');
      const token = parts[0];
      const entry = this.fileTokens.get(token);
      if (!entry) {
        res.writeHead(404).end('Unknown file token');
        return;
      }
      const ext = path.extname(entry.filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': fs.statSync(entry.filePath).size,
      });
      fs.createReadStream(entry.filePath).pipe(res);
      return;
    }

    // 2. Deterministic browser -> disk ZIP bundle upload
    if (req.method === 'POST' && url.startsWith('/__mcp-upload/')) {
      const token = url.slice('/__mcp-upload/'.length).split('?')[0];
      const entry = this.uploadTokens.get(token);
      if (!entry) {
        res.writeHead(404).end('Unknown upload token');
        return;
      }
      const ws = fs.createWriteStream(entry.outputPath);
      req.pipe(ws);
      ws.on('finish', () => {
        this.uploadTokens.delete(token);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, path: entry.outputPath }));
      });
      ws.on('error', (err) => {
        res.writeHead(500).end(err.message);
      });
      return;
    }

    // 3. Standalone Website Parity Mini-Site (`/__parity/...`)
    if (url.startsWith('/__parity')) {
      const sub = url.slice('/__parity'.length) || '/';
      this.serveStaticFrom(this.parityDistDir, sub, res);
      return;
    }

    // 4. Reflecton3D Studio (`dist/`)
    this.serveStaticFrom(this.distDir, url, res);
  }

  async close() {
    if (!this.server) return;
    await new Promise((resolve) => this.server.close(() => resolve()));
    this.server = null;
    this.fileTokens.clear();
    this.uploadTokens.clear();
  }
}
