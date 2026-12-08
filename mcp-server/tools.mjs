import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

/**
 * 16 High-Leverage MCP Tools for controlling, inspecting, baking, exporting,
 * and verifying Reflecton3D + Website Parity Mini-Site end-to-end.
 */
export function createReflectonTools({ projectRoot, bridgeServer, cdp }) {
  const ensureStudio = () => {
    if (!cdp.isOpen()) {
      throw new Error('Studio session is not running. Call launch_studio first.');
    }
  };

  const jsonResult = (obj, extraBlocks = []) => ({
    content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }, ...extraBlocks],
  });

  return [
    {
      name: 'launch_studio',
      description: 'Launches Reflecton3D in headless Chromium WebGL and waits for window.__reflecton3d readiness.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Optional running Reflecton3D URL; omit to serve dist/ automatically.' },
          viewport: {
            type: 'object',
            properties: {
              width: { type: 'integer', default: 1440 },
              height: { type: 'integer', default: 900 },
            },
          },
          gpuMode: { type: 'string', enum: ['swiftshader', 'hardware'], default: 'swiftshader' },
          autoBuild: { type: 'boolean', default: true },
        },
      },
      handler: async (args = {}) => {
        const distIndex = path.join(projectRoot, 'dist', 'index.html');
        if (!args.url && !fs.existsSync(distIndex) && args.autoBuild !== false) {
          execSync('npm run build', { cwd: projectRoot, stdio: 'pipe' });
        }
        const appUrl = args.url || (await bridgeServer.start()) + '/';
        const width = args.viewport?.width ?? 1440;
        const height = args.viewport?.height ?? 900;
        const { cdpEndpoint } = await cdp.launch({
          url: appUrl,
          width,
          height,
          gpuMode: args.gpuMode ?? 'swiftshader',
        });
        const capabilities = await cdp.evalJs('window.__reflecton3d.getCapabilities()');
        return jsonResult({
          ok: true,
          appUrl,
          cdpEndpoint,
          viewport: { width, height },
          bridgeVersion: '1.0.0',
          capabilities,
        });
      },
    },

    {
      name: 'close_studio',
      description: 'Shuts down Chromium, closes the local bridge server, and removes temporary directories.',
      inputSchema: { type: 'object', properties: {} },
      handler: async () => {
        const res = await cdp.close();
        await bridgeServer.close();
        return jsonResult({ ok: true, ...res });
      },
    },

    {
      name: 'get_console_errors',
      description: 'Returns buffered browser console errors, uncaught exceptions, and WebGL log errors.',
      inputSchema: {
        type: 'object',
        properties: {
          includeWarnings: { type: 'boolean', default: false },
          clear: { type: 'boolean', default: false },
        },
      },
      handler: async (args = {}) => jsonResult(cdp.getLogs(args)),
    },

    {
      name: 'capture_screenshot',
      description: 'Waits for WebGL frames to settle, captures viewport or full UI PNG/JPEG, saves to disk, and optionally returns an MCP image block.',
      inputSchema: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['viewport', 'full'], default: 'viewport' },
          format: { type: 'string', enum: ['png', 'jpeg'], default: 'png' },
          quality: { type: 'integer', minimum: 1, maximum: 100, default: 90 },
          settleFrames: { type: 'integer', minimum: 1, maximum: 60, default: 4 },
          outputPath: { type: 'string' },
          returnImage: { type: 'boolean', default: true },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const settled = await cdp.evalJs(
          `window.__reflecton3d.waitForFrames(${Number(args.settleFrames ?? 4)})`,
        );
        const shot = await cdp.captureScreenshot({
          scope: args.scope ?? 'viewport',
          format: args.format ?? 'png',
          quality: args.quality ?? 90,
          outputPath: args.outputPath,
        });
        const extra =
          args.returnImage !== false
            ? [{ type: 'image', data: shot.base64, mimeType: args.format === 'jpeg' ? 'image/jpeg' : 'image/png' }]
            : [];
        return jsonResult(
          { ok: true, path: shot.path, bytes: shot.bytes, telemetry: settled.telemetry },
          extra,
        );
      },
    },

    {
      name: 'load_asset',
      description: 'Loads a local .glb/.gltf file (strictly read-only) or the built-in Demo Showcase Rig.',
      inputSchema: {
        type: 'object',
        required: ['source'],
        properties: {
          source: { type: 'string', enum: ['file', 'demo'] },
          filePath: { type: 'string', description: 'Absolute path to local .glb or .gltf (never modified).' },
        },
      },
      handler: async (args) => {
        ensureStudio();
        if (args.source === 'demo') {
          const out = await cdp.evalJs('window.__reflecton3d.loadDemoRig()');
          return jsonResult(out);
        }
        if (!args.filePath) throw new Error('filePath is required when source="file".');
        await bridgeServer.start();
        const tok = bridgeServer.registerReadOnlyFile(args.filePath);
        const files = [{ name: tok.filename, url: tok.url }];
        const out = await cdp.evalJs(`window.__reflecton3d.loadFromUrls(${JSON.stringify(files)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'get_scene_summary',
      description: 'Returns complete scene telemetry: meshes, UV0/UV1 bounds, glass/transmission detection, bounds, animations, lights, primitives, GI probes, and bake state.',
      inputSchema: {
        type: 'object',
        properties: {
          includeTree: { type: 'boolean', default: true },
          includeUvDetails: { type: 'boolean', default: true },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.getSceneSummary(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'set_camera_view',
      description: 'Sets camera preset/pose/framing/projection/FOV, shading mode, render tier, and viewport helper visibility.',
      inputSchema: {
        type: 'object',
        properties: {
          preset: { type: 'string', enum: ['front', 'back', 'right', 'left', 'top', 'bottom', 'iso'] },
          frame: { type: 'string' },
          position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          target: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          projection: { type: 'string', enum: ['perspective', 'orthographic'] },
          fov: { type: 'number' },
          shading: { type: 'string', enum: ['rendered', 'solid', 'wireframe'] },
          renderTier: { type: 'string', enum: ['studio-ultra', 'standard-web', 'basic-web'] },
          showGrid: { type: 'boolean' },
          showAxes: { type: 'boolean' },
          showLightHelpers: { type: 'boolean' },
          showSelectionOverlay: { type: 'boolean' },
          instant: { type: 'boolean', default: true },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.setCameraView(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'add_scene_object',
      description: 'Adds a studio light (sun/area/spot/point) or primitive (plane/studio-floor/cyclorama/pedestal/bounce-card/cube/sphere/cylinder) at the 3D Cursor or explicit position.',
      inputSchema: {
        type: 'object',
        required: ['category', 'kind'],
        properties: {
          category: { type: 'string', enum: ['light', 'primitive'] },
          kind: {
            type: 'string',
            enum: ['sun', 'area', 'spot', 'point', 'plane', 'studio-floor', 'cyclorama', 'pedestal', 'bounce-card', 'cube', 'sphere', 'cylinder'],
          },
          position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          rotationDeg: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          scale: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        },
      },
      handler: async (args) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.addSceneObject(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'transform_object',
      description: 'Selects/transforms/duplicates/deletes an object in Global/Local/Normal space, OR positions/resets the 3D Cursor (target="cursor3d").',
      inputSchema: {
        type: 'object',
        properties: {
          target: { type: ['string', 'null'] },
          action: { type: 'string', enum: ['select', 'transform', 'duplicate', 'delete', 'toggle_visibility', 'reset_cursor'], default: 'transform' },
          mode: { type: 'string', enum: ['set', 'delta'], default: 'set' },
          space: { type: 'string', enum: ['global', 'local', 'normal'], default: 'global' },
          position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          rotationDeg: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          scale: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          normal: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          cursorVisible: { type: 'boolean' },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.transformObject(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'configure_world',
      description: 'Configures World preset, local .HDR/.EXR environment, real-time HDR color grading (envSaturation, envContrast, envTint), exposure, tone mapping, background & renderQuality.',
      inputSchema: {
        type: 'object',
        properties: {
          preset: { type: 'string', enum: ['none', 'studio-soft', 'studio-high-contrast', 'outdoor', 'neutral', 'dark-studio'] },
          hdrPath: { type: 'string' },
          clearCustomEnv: { type: 'boolean' },
          presetRigEnabled: { type: 'boolean' },
          shadowsEnabled: { type: 'boolean' },
          environmentIntensity: { type: 'number' },
          lightIntensity: { type: 'number' },
          exposure: { type: 'number' },
          toneMapping: { type: 'string', enum: ['ACESFilmic', 'AgX', 'Neutral', 'Reinhard', 'Cineon', 'Linear'] },
          envRotation: { type: 'number' },
          envSaturation: { type: 'number' },
          envContrast: { type: 'number' },
          envTint: { type: 'string' },
          backgroundMode: { type: 'string', enum: ['environment', 'solid', 'transparent'] },
          backgroundColor: { type: 'string' },
          renderQuality: { type: 'object' },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const { hdrPath, ...rest } = args;
        let out = await cdp.evalJs(`window.__reflecton3d.configureWorld(${JSON.stringify(rest)})`);
        if (hdrPath) {
          await bridgeServer.start();
          const tok = bridgeServer.registerReadOnlyFile(hdrPath);
          const lighting = await cdp.evalJs(
            `window.__reflecton3d.loadEnvironmentFromUrl(${JSON.stringify({ name: tok.filename, url: tok.url })})`,
          );
          out = { ...out, lighting };
        }
        return jsonResult(out);
      },
    },

    {
      name: 'configure_light',
      description: 'Updates properties (Kelvin/color, intensity, shadows, cone, range, decay, size, position/rotation) on any authored studio light.',
      inputSchema: {
        type: 'object',
        required: ['target'],
        properties: {
          target: { type: 'string' },
          enabled: { type: 'boolean' },
          color: { type: 'string' },
          kelvin: { type: 'number' },
          useKelvin: { type: 'boolean' },
          intensity: { type: 'number' },
          castShadow: { type: 'boolean' },
          shadowMapSize: { type: 'integer', enum: [512, 1024, 2048] },
          shadowBias: { type: 'number' },
          shadowRadius: { type: 'number' },
          shadowFrustum: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          angleDeg: { type: 'number' },
          penumbra: { type: 'number' },
          distance: { type: 'number' },
          decay: { type: 'number' },
          position: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
          rotationDeg: { type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3 },
        },
      },
      handler: async (args) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.configureLight(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'configure_gi_probes',
      description: 'Auto-fits the 3D GI Probe Volume, adjusts custom X/Y/Z density (1..12, cap 512) and Bounce Passes (1..4), calculates indirect GI, or clears the volume.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['auto_fit', 'configure', 'bake', 'clear'], default: 'configure' },
          scope: { type: 'string', enum: ['scene', 'selected'], default: 'scene' },
          density: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 12 }, minItems: 3, maxItems: 3 },
          margin: { type: 'number' },
          bounces: { type: 'integer', minimum: 1, maximum: 4 },
          bounceIntensity: { type: 'number' },
          visible: { type: 'boolean' },
          calculate: { type: 'boolean', default: false },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.configureGIProbes(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'bake_scene',
      description: 'Runs async whole-scene pre-bake (ao-only/hybrid-pbr/full-unlit) with glass preservation and live logs, toggles Use Baked Materials non-destructively, or discards bake cache.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['bake', 'toggle', 'restore'], default: 'bake' },
          mode: { type: 'string', enum: ['ao-only', 'hybrid-pbr', 'full-unlit'], default: 'hybrid-pbr' },
          resolution: { type: 'integer', enum: [512, 1024, 2048], default: 1024 },
          preserveGlass: { type: 'boolean', default: true },
          showBaked: { type: 'boolean' },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.bakeScene(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'inspect_materials',
      description: 'Inspects or edits PBR/Physical/Glass/Baked materials and returns diffs vs original GLB values.',
      inputSchema: {
        type: 'object',
        properties: {
          filter: { type: 'string' },
          onlyGlass: { type: 'boolean', default: false },
          onlyModified: { type: 'boolean', default: false },
          compareOriginal: { type: 'boolean' },
          edit: {
            type: 'object',
            properties: {
              materialTarget: { type: 'string' },
              properties: { type: 'object' },
              presetId: { type: 'string' },
              upgradeToPhysical: { type: 'boolean' },
              reset: { type: 'boolean' },
            },
          },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        const out = await cdp.evalJs(`window.__reflecton3d.inspectMaterials(${JSON.stringify(args)})`);
        return jsonResult(out);
      },
    },

    {
      name: 'export_web_bundle',
      description: 'Exports the multi-tier Web Bundle (.ZIP containing high/mid/low GLBs, contact-shadow.png, scene-config.json, setup-threejs.js, README.md) directly to disk.',
      inputSchema: {
        type: 'object',
        properties: {
          outputPath: { type: 'string' },
          includeHigh: { type: 'boolean', default: true },
          includeMid: { type: 'boolean', default: true },
          includeLow: { type: 'boolean', default: true },
          bakeAoOnMid: { type: 'boolean', default: true },
          bakeLightingOnLow: { type: 'boolean', default: true },
          includeContactShadow: { type: 'boolean', default: true },
          includeReadme: { type: 'boolean', default: true },
        },
      },
      handler: async (args = {}) => {
        ensureStudio();
        await bridgeServer.start();
        const outputPath =
          args.outputPath || path.join(os.tmpdir(), `reflecton3d-bundle-${Date.now()}.zip`);
        const upload = bridgeServer.registerUploadTarget(outputPath);
        const options = {
          includeHigh: args.includeHigh ?? true,
          includeMid: args.includeMid ?? true,
          includeLow: args.includeLow ?? true,
          bakeAoOnMid: args.bakeAoOnMid ?? true,
          bakeLightingOnLow: args.bakeLightingOnLow ?? true,
          includeContactShadow: args.includeContactShadow ?? true,
          includeReadme: args.includeReadme ?? true,
        };
        const out = await cdp.evalJs(
          `window.__reflecton3d.exportWebBundleToUploadUrl(${JSON.stringify(upload.url)}, ${JSON.stringify(options)})`,
        );
        return jsonResult({ ...out, outputPath: upload.outputPath });
      },
    },

    {
      name: 'verify_in_parity_viewer',
      description: 'Loads an exported .ZIP bundle inside the standalone Website Parity Mini-Site in headless Chromium, verifies 0 errors & non-blank rendering, and captures a comparison screenshot.',
      inputSchema: {
        type: 'object',
        required: ['bundlePath'],
        properties: {
          bundlePath: { type: 'string' },
          tier: { type: 'string', enum: ['high', 'mid', 'low'], default: 'high' },
          viewport: {
            type: 'object',
            properties: {
              width: { type: 'integer', default: 1280 },
              height: { type: 'integer', default: 760 },
            },
          },
          screenshotPath: { type: 'string' },
          returnImage: { type: 'boolean', default: true },
        },
      },
      handler: async (args) => {
        ensureStudio();
        const parityIndex = path.join(projectRoot, 'dist-parity-site', 'index.html');
        if (!fs.existsSync(parityIndex)) {
          execSync('npm run build:parity-site', { cwd: projectRoot, stdio: 'pipe' });
        }
        await bridgeServer.start();
        const tok = bridgeServer.registerReadOnlyFile(args.bundlePath);
        const parityUrl = `${bridgeServer.baseUrl}/__parity/`;
        const out = await cdp.runParityTab({
          parityUrl,
          bundleUrl: tok.url,
          tier: args.tier ?? 'high',
          width: args.viewport?.width ?? 1280,
          height: args.viewport?.height ?? 760,
          screenshotPath: args.screenshotPath,
        });
        const extra =
          args.returnImage !== false
            ? [{ type: 'image', data: out.base64, mimeType: 'image/png' }]
            : [];
        return jsonResult(
          {
            ok: out.consoleErrors.length === 0 && !out.parityMetrics?.blankFrameDetected,
            tier: args.tier ?? 'high',
            screenshotPath: out.screenshotPath,
            consoleErrors: out.consoleErrors,
            telemetry: out.telemetry,
            parityMetrics: out.parityMetrics,
          },
          extra,
        );
      },
    },
  ];
}
