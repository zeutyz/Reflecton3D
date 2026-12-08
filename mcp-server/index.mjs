#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpStdioServer } from './protocol.mjs';
import { LocalBridgeServer } from './localBridgeServer.mjs';
import { CdpBrowserSession } from './cdpSession.mjs';
import { createReflectonTools } from './tools.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = process.env.REFLECTON3D_PROJECT_ROOT || path.resolve(__dirname, '..');

const bridgeServer = new LocalBridgeServer(projectRoot);
const cdp = new CdpBrowserSession();
const tools = createReflectonTools({ projectRoot, bridgeServer, cdp });

const server = new McpStdioServer({
  name: 'reflecton3d-mcp',
  version: '1.0.0',
  tools,
  onShutdown: async () => {
    await cdp.close();
    await bridgeServer.close();
  },
});

server.start();
