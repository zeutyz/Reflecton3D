import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function discoverChromiumBinary(explicitPath) {
  const candidates = [];
  if (explicitPath) candidates.push(explicitPath);
  if (process.env.REFLECTON3D_CHROMIUM_PATH) {
    candidates.push(process.env.REFLECTON3D_CHROMIUM_PATH);
  }
  const pwRoot = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(pwRoot)) {
    const dirs = fs
      .readdirSync(pwRoot)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const d of dirs) {
      candidates.push(path.join(pwRoot, d, 'chrome-linux64', 'chrome'));
      candidates.push(path.join(pwRoot, d, 'chrome-linux', 'chrome'));
    }
  }
  candidates.push('/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/brave-browser');

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error(
    `Could not locate Chromium binary. Set REFLECTON3D_CHROMIUM_PATH. Checked: ${candidates.join(', ')}`,
  );
}

class RawCdpClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, fn) {
    const list = this.listeners.get(method) ?? [];
    list.push(fn);
    this.listeners.set(method, list);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

export class CdpBrowserSession {
  constructor() {
    this.chromeProc = null;
    this.userDataDir = null;
    this.httpDebugPort = null;
    this.pageClient = null;
    this.entries = [];
  }

  isOpen() {
    return Boolean(this.pageClient);
  }

  recordLog(source, level, message, url = '', line = 0) {
    this.entries.push({
      timestamp: new Date().toISOString(),
      source,
      level,
      message,
      url,
      line,
    });
    if (this.entries.length > 300) this.entries.shift();
  }

  getLogs({ includeWarnings = false, clear = false } = {}) {
    const errors = this.entries.filter((e) => e.level === 'error');
    const warnings = this.entries.filter((e) => e.level === 'warning');
    const selected = includeWarnings ? [...this.entries] : errors;
    if (clear) this.entries = [];
    return {
      errorCount: errors.length,
      warningCount: warnings.length,
      entries: selected,
    };
  }

  async launch({ url, width = 1440, height = 900, gpuMode = 'swiftshader', chromiumPath } = {}) {
    await this.close();
    const bin = discoverChromiumBinary(chromiumPath);
    this.userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reflecton3d-mcp-'));

    const args = [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${this.userDataDir}`,
      `--window-size=${width},${height}`,
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-sandbox',
      '--disable-dev-shm-usage',
    ];
    if (gpuMode === 'swiftshader') {
      args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
    }
    args.push('about:blank');

    this.chromeProc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });

    const wsBrowserUrl = await new Promise((resolve, reject) => {
      let stderrBuf = '';
      const timer = setTimeout(() => reject(new Error(`Chromium CDP startup timeout: ${stderrBuf}`)), 15000);
      this.chromeProc.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString();
        const match = stderrBuf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+)/);
        if (match) {
          clearTimeout(timer);
          this.httpDebugPort = Number(match[2]);
          resolve(match[1]);
        }
      });
      this.chromeProc.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Chromium exited early (${code}): ${stderrBuf}`));
      });
    });

    const pageWsUrl = await this.waitForPageTarget();
    this.pageClient = await this.connectTarget(pageWsUrl, width, height);
    await this.pageClient.send('Page.navigate', { url });

    // Wait until window.__reflecton3d.isReady() === true
    for (let i = 0; i < 80; i++) {
      try {
        const ready = await this.evalJs('Boolean(window.__reflecton3d && window.__reflecton3d.isReady())');
        if (ready) break;
      } catch {
        // page still loading
      }
      await sleep(150);
    }

    const readyNow = await this.evalJs('Boolean(window.__reflecton3d && window.__reflecton3d.isReady())');
    if (!readyNow) {
      throw new Error(`Reflecton3D automation bridge did not initialize at ${url}`);
    }

    return { cdpEndpoint: wsBrowserUrl };
  }

  async waitForPageTarget() {
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${this.httpDebugPort}/json/list`);
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      } catch {
        // retry
      }
      await sleep(100);
    }
    throw new Error('Could not find Chromium page target');
  }

  async connectTarget(wsUrl, width, height) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    const client = new RawCdpClient(ws);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    client.on('Runtime.exceptionThrown', (p) => {
      const txt =
        p.exceptionDetails?.exception?.description ||
        p.exceptionDetails?.text ||
        'Uncaught exception';
      this.recordLog('exception', 'error', txt, p.exceptionDetails?.url || '', p.exceptionDetails?.lineNumber || 0);
    });
    client.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error' || p.type === 'warning') {
        const txt = (p.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.recordLog('console', p.type === 'error' ? 'error' : 'warning', txt);
      }
    });
    client.on('Log.entryAdded', (p) => {
      const lvl = p.entry?.level;
      if (lvl === 'error' || lvl === 'warning') {
        this.recordLog('log', lvl, p.entry.text || '', p.entry.url || '', p.entry.lineNumber || 0);
      }
    });
    return client;
  }

  async evalJs(expression, client = this.pageClient) {
    if (!client) throw new Error('Studio session not launched. Call launch_studio first.');
    const res = await client.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'JavaScript evaluation error';
      throw new Error(desc);
    }
    return res.result?.value;
  }

  async captureScreenshot({ scope = 'viewport', format = 'png', quality = 90, outputPath } = {}) {
    if (!this.pageClient) throw new Error('Studio session not launched.');
    const params = { format };
    if (format === 'jpeg') params.quality = quality;
    if (scope === 'viewport') {
      const rect = await this.evalJs('window.__reflecton3d.getViewportRect()');
      if (rect && rect.width > 0 && rect.height > 0) {
        params.clip = { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1 };
      }
    }
    const { data } = await this.pageClient.send('Page.captureScreenshot', params);
    const buf = Buffer.from(data, 'base64');
    const finalPath =
      outputPath ||
      path.join(this.userDataDir || os.tmpdir(), `shot-${Date.now()}.${format === 'jpeg' ? 'jpg' : 'png'}`);
    fs.mkdirSync(path.dirname(finalPath), { recursive: true });
    fs.writeFileSync(finalPath, buf);
    return { path: finalPath, base64: data, bytes: buf.length };
  }

  /**
   * Opens a temporary second Chromium tab pointing to the standalone Website Parity Mini-Site,
   * waits for the bundle to load, captures a screenshot & telemetry, and closes the tab cleanly.
   */
  async runParityTab({ parityUrl, bundleUrl, tier = 'high', width = 1040, height = 760, screenshotPath }) {
    if (!this.httpDebugPort) {
      throw new Error('Browser must be launched first (call launch_studio).');
    }
    const targetUrl = `${parityUrl}?bundle=${encodeURIComponent(bundleUrl)}&tier=${encodeURIComponent(tier)}`;
    const createRes = await fetch(
      `http://127.0.0.1:${this.httpDebugPort}/json/new?${encodeURIComponent(targetUrl)}`,
      { method: 'PUT' },
    );
    const created = await createRes.json();
    const tabErrors = [];
    const tabClient = await this.connectTarget(created.webSocketDebuggerUrl, width, height);
    tabClient.on('Runtime.exceptionThrown', (p) => {
      tabErrors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'error');
    });
    tabClient.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        tabErrors.push((p.args ?? []).map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });

    try {
      // Wait up to 15s for bundle extraction + GLB mount
      let telemetry = null;
      for (let i = 0; i < 75; i++) {
        try {
          telemetry = await this.evalJs(
            'window.__parityViewer ? window.__parityViewer.getTelemetry() : null',
            tabClient,
          );
          if (telemetry && telemetry.meshes > 0) break;
        } catch {
          // still initializing
        }
        await sleep(200);
      }
      // Wait for at least 3 rendered WebGL frames after meshes mount before measuring pixels
      await this.evalJs(
        `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))`,
        tabClient,
      );
      await sleep(300);

      // Compute pixel luminance & non-blank check on parity canvas
      const parityMetrics = await this.evalJs(
        `(() => {
          const canvas = document.querySelector('canvas');
          if (!canvas) return { blankFrameDetected: true, meanLuminance: 0 };
          const tmp = document.createElement('canvas');
          tmp.width = 64; tmp.height = 64;
          const ctx = tmp.getContext('2d');
          ctx.drawImage(canvas, 0, 0, 64, 64);
          const data = ctx.getImageData(0, 0, 64, 64).data;
          let sum = 0; let minL = 1; let maxL = 0;
          for (let i = 0; i < data.length; i += 4) {
            const l = (0.2126 * data[i] + 0.7152 * data[i+1] + 0.0722 * data[i+2]) / 255;
            sum += l;
            if (l < minL) minL = l;
            if (l > maxL) maxL = l;
          }
          const mean = sum / (64 * 64);
          return {
            meanLuminance: Number(mean.toFixed(3)),
            contrastSpan: Number((maxL - minL).toFixed(3)),
            blankFrameDetected: (maxL - minL) < 0.015,
          };
        })()`,
        tabClient,
      );

      const { data } = await tabClient.send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(data, 'base64');
      const finalPath =
        screenshotPath ||
        path.join(this.userDataDir || os.tmpdir(), `parity-${tier}-${Date.now()}.png`);
      fs.mkdirSync(path.dirname(finalPath), { recursive: true });
      fs.writeFileSync(finalPath, buf);

      return {
        telemetry,
        parityMetrics,
        consoleErrors: tabErrors,
        screenshotPath: finalPath,
        base64: data,
      };
    } finally {
      tabClient.close();
      try {
        await fetch(`http://127.0.0.1:${this.httpDebugPort}/json/close/${created.id}`);
      } catch {
        // ignore
      }
    }
  }

  async close() {
    const cleanedTempDir = this.userDataDir;
    if (this.pageClient) {
      this.pageClient.close();
      this.pageClient = null;
    }
    if (this.chromeProc) {
      try {
        this.chromeProc.kill('SIGTERM');
      } catch {
        // ignore
      }
      await sleep(200);
      this.chromeProc = null;
    }
    this.httpDebugPort = null;
    if (this.userDataDir) {
      try {
        fs.rmSync(this.userDataDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      this.userDataDir = null;
    }
    return { closedBrowser: true, cleanedTempDir };
  }
}
