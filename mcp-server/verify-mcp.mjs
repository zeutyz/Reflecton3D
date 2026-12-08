import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const serverScript = path.join(__dirname, 'index.mjs');

class StdioMcpClient {
  constructor(proc) {
    this.proc = proc;
    this.id = 0;
    this.pending = new Map();
    const rl = readline.createInterface({ input: proc.stdout });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const msg = JSON.parse(trimmed);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  request(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  notify(method, params = {}) {
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  async callTool(name, args = {}) {
    const res = await this.request('tools/call', { name, arguments: args });
    if (res.isError) {
      throw new Error(`Tool ${name} returned error: ${res.content?.[0]?.text}`);
    }
    const textBlock = res.content?.find((c) => c.type === 'text');
    return {
      data: textBlock ? JSON.parse(textBlock.text) : null,
      hasImage: Boolean(res.content?.some((c) => c.type === 'image')),
    };
  }
}

const proc = spawn(process.execPath, [serverScript], {
  cwd: repoRoot,
  stdio: ['pipe', 'pipe', 'pipe'],
});
proc.stderr.on('data', (d) => process.stderr.write(`[mcp stderr] ${d}`));

const client = new StdioMcpClient(proc);
const tmpOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reflecton3d-mcp-verify-'));

try {
  // 1. Handshake & tools/list
  const init = await client.request('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'verify-mcp', version: '1.0.0' },
  });
  if (init.serverInfo?.name !== 'reflecton3d-mcp') {
    throw new Error(`Unexpected serverInfo: ${JSON.stringify(init)}`);
  }
  client.notify('notifications/initialized');

  const list = await client.request('tools/list');
  console.log(`MCP tools/list returned ${list.tools.length} tools.`);
  if (list.tools.length !== 16) {
    throw new Error(`Expected 16 MCP tools, got ${list.tools.length}`);
  }

  // 2. Launch Studio + Load Demo Rig + Plane + Light + GI Probes + Bake + Export + Parity Verify
  const launched = await client.callTool('launch_studio', {
    viewport: { width: 1280, height: 720 },
  });
  console.log('1. launch_studio:', launched.data.ok, launched.data.capabilities);

  const loaded = await client.callTool('load_asset', { source: 'demo' });
  console.log('2. load_asset(demo):', loaded.data.meshes, 'meshes,', loaded.data.triangles, 'tris');

  const plane = await client.callTool('add_scene_object', { category: 'primitive', kind: 'plane' });
  console.log('3. add_scene_object(plane):', plane.data.name, 'rot=', plane.data.transform.rotationDeg);
  if (plane.data.transform.rotationDeg.join(',') !== '0,0,0') {
    throw new Error(`Expected horizontal Plane rotation [0,0,0], got ${plane.data.transform.rotationDeg}`);
  }

  await client.callTool('add_scene_object', { category: 'light', kind: 'sun' });
  const gi = await client.callTool('configure_gi_probes', {
    action: 'auto_fit',
    density: [4, 3, 4],
    bounces: 3,
    calculate: true,
  });
  console.log('4. configure_gi_probes:', gi.data.giVolume.probeCount, 'probes, bounces=', gi.data.giVolume.bounces);
  if (!gi.data.giVolume.isBaked || gi.data.giVolume.probeCount !== 48) {
    throw new Error(`Unexpected GI volume state: ${JSON.stringify(gi.data)}`);
  }

  const bake = await client.callTool('bake_scene', {
    action: 'bake',
    mode: 'hybrid-pbr',
    resolution: 512,
    preserveGlass: true,
  });
  console.log('5. bake_scene:', bake.data.bakedCount, 'baked,', bake.data.skippedGlassCount, 'glass kept');
  if (bake.data.bakedCount === 0 || bake.data.skippedGlassCount === 0) {
    throw new Error(`Expected opaque meshes baked & glass preserved: ${JSON.stringify(bake.data)}`);
  }

  const shotPath = path.join(tmpOutDir, 'studio.png');
  const shot = await client.callTool('capture_screenshot', {
    scope: 'viewport',
    outputPath: shotPath,
    returnImage: true,
  });
  console.log('6. capture_screenshot:', shot.data.bytes, 'bytes, hasImage=', shot.hasImage);
  if (!shot.hasImage || shot.data.bytes < 5000) {
    throw new Error('Studio screenshot failed');
  }

  const bundlePath = path.join(tmpOutDir, 'demo_bundle.zip');
  const exp = await client.callTool('export_web_bundle', {
    outputPath: bundlePath,
    includeHigh: true,
    includeMid: true,
    includeLow: true,
  });
  console.log('7. export_web_bundle:', exp.data.fileCount, 'files,', exp.data.totalBytes, 'bytes');
  if (!fs.existsSync(bundlePath) || exp.data.totalBytes < 10000) {
    throw new Error('Exported ZIP missing or empty');
  }

  const parity = await client.callTool('verify_in_parity_viewer', {
    bundlePath,
    tier: 'high',
    screenshotPath: path.join(tmpOutDir, 'parity-high.png'),
    returnImage: true,
  });
  console.log('8. verify_in_parity_viewer:', parity.data.ok, parity.data.telemetry?.meshes, 'meshes,', parity.data.parityMetrics);
  if (!parity.data.ok || !parity.hasImage) {
    throw new Error(`Parity verification failed: ${JSON.stringify(parity.data)}`);
  }

  const errs = await client.callTool('get_console_errors', {});
  console.log('9. get_console_errors:', errs.data.errorCount);
  if (errs.data.errorCount > 0) {
    throw new Error(`Browser console errors: ${JSON.stringify(errs.data.entries)}`);
  }

  console.log('ALL 16 MCP TOOLS & LIVE STUDIO -> ZIP -> PARITY MINI-SITE PIPELINE VERIFIED!');
} finally {
  try {
    await client.callTool('close_studio', {});
  } catch {
    // ignore
  }
  proc.stdin.end();
  proc.kill('SIGTERM');
  fs.rmSync(tmpOutDir, { recursive: true, force: true });
}
