# Reflecton3D MCP Server

Zero-dependency Node 24 stdio **Model Context Protocol (MCP)** server enabling AI agents (Antigravity, Cursor, Claude Desktop, Gemini CLI) to launch, control, inspect, bake, export, and visually validate **Reflecton3D** and the standalone **Website Parity Mini-Site**.

## Configuration (`mcp_config.json`)

```json
{
  "mcpServers": {
    "reflecton3d": {
      "command": "node",
      "args": [
        "/data/Files/Projects/DEV/Apps/Treejs_previewer/mcp-server/index.mjs"
      ],
      "env": {
        "REFLECTON3D_PROJECT_ROOT": "/data/Files/Projects/DEV/Apps/Treejs_previewer"
      }
    }
  }
}
```

## Available Tools (16)

| Category | Tools |
| :--- | :--- |
| **Lifecycle & Diagnostics** | `launch_studio`, `close_studio`, `get_console_errors`, `capture_screenshot` |
| **Asset Loading & Inspection** | `load_asset` (`.glb`/`.gltf` read-only or Demo Rig), `get_scene_summary` (UV bounds, glass detection, bounds, animations) |
| **Viewport, Objects & Transforms** | `set_camera_view`, `add_scene_object` (lights + `plane`/staging), `transform_object` (`Global`/`Local`/`Normal` + `cursor3d`) |
| **World, Lights & GI Probes** | `configure_world` (presets, `.hdr`/`.exr`, HDR Saturation/Contrast/Tint), `configure_light`, `configure_gi_probes` (custom `X/Y/Z` density up to 512 + `1..4` bounces) |
| **Baking & Materials** | `bake_scene` (`ao-only`/`hybrid-pbr`/`full-unlit`, `preserveGlass`, non-destructive toggle & logs), `inspect_materials` |
| **Export & Website Parity** | `export_web_bundle` (multi-tier `.ZIP` to disk), `verify_in_parity_viewer` (renders `.ZIP` inside standalone Three.js Website Parity Mini-Site + captures screenshot & telemetry) |

## Verify Locally

```bash
npm run build && npm run build:parity-site && npm run verify:mcp
```
