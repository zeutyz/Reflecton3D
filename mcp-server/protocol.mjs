import readline from 'node:readline';

/**
 * Lightweight zero-dependency stdio JSON-RPC 2.0 MCP Server (2024-11-05 / 2025-03-26).
 * Strictly keeps stdout reserved for newline-delimited JSON-RPC messages; all logs go to stderr.
 */
export class McpStdioServer {
  constructor({ name, version, tools, onShutdown }) {
    this.name = name;
    this.version = version;
    this.tools = new Map(tools.map((t) => [t.name, t]));
    this.toolList = tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    }));
    this.onShutdown = onShutdown;
  }

  send(payload) {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  }

  async handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    const { id, method, params } = msg;

    // Notifications have no id and expect no reply
    if (id === undefined || id === null) {
      return;
    }

    try {
      if (method === 'initialize') {
        const protocolVersion = params?.protocolVersion || '2024-11-05';
        this.send({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: this.name, version: this.version },
          },
        });
        return;
      }

      if (method === 'ping') {
        this.send({ jsonrpc: '2.0', id, result: {} });
        return;
      }

      if (method === 'tools/list') {
        this.send({
          jsonrpc: '2.0',
          id,
          result: { tools: this.toolList },
        });
        return;
      }

      if (method === 'tools/call') {
        const toolName = params?.name;
        const args = params?.arguments ?? {};
        const tool = this.tools.get(toolName);
        if (!tool) {
          this.send({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Unknown tool: ${toolName}` },
          });
          return;
        }

        try {
          const out = await tool.handler(args);
          const content = Array.isArray(out?.content)
            ? out.content
            : [{ type: 'text', text: JSON.stringify(out, null, 2) }];
          this.send({
            jsonrpc: '2.0',
            id,
            result: {
              content,
              isError: Boolean(out?.isError),
            },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          this.send({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify({ ok: false, error: message }) }],
              isError: true,
            },
          });
        }
        return;
      }

      this.send({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    } catch (err) {
      this.send({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  start() {
    const rl = readline.createInterface({
      input: process.stdin,
      crlfDelay: Infinity,
    });

    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return;
      }
      void this.handleMessage(parsed);
    });

    const shutdown = async () => {
      try {
        await this.onShutdown?.();
      } catch {
        // ignore cleanup error
      }
      process.exit(0);
    };

    rl.on('close', () => void shutdown());
    process.on('SIGINT', () => void shutdown());
    process.on('SIGTERM', () => void shutdown());
  }
}
