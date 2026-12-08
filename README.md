# Three.js Preview Lab

A local, browser-based 3D asset inspection, material tuning, animation validation, and website parity studio built with an imperative **Three.js + TypeScript** engine and a **React + Vite** workspace modeled faithfully after **Blender 4.x**.

Designed for the production pipeline:
1. **Blender** — Modeling, PBR/Physical materials, rigging, animation, export `.glb`
2. **Preview Lab** — Inspect, test animations, tune materials/lighting non-destructively, validate performance & glTF metadata
3. **Website** — Ship the approved `.glb` + exact Three.js renderer/camera/lighting parity config

---

## Key Features

### 1. 3D Viewport & Blender-Style Ergonomics
- **Drag-and-drop** `.glb` and `.gltf` files (including multi-file `.gltf` + `.bin` + external textures) as well as custom `.hdr` / `.exr` environments — processed 100% locally in the browser.
- **Offline Decoders**: Bundled `DRACOLoader`, `KTX2Loader` (Basis Universal), and `MeshoptDecoder` served locally from `public/decoders/`.
- **Blender Navigation & Authoring** (with smart Trackpad fallback & 1-click Orbit Mode toggle):
  - `LMB Click` — Raycast object, light, & material selection with subtle translucent tint (`Shift+Alt+Z` Show Overlays toggle + live opacity slider)
  - `MMB` / `Alt + LMB` — Orbit · `Shift + MMB` — Pan · `Scroll` — Zoom
  - `Shift + A` — **Blender-Style Add Menu** to spawn Studio Lights (`Sun`, `Area Softbox`, `Spot`, `Point`) and Staging Objects (`Studio Floor`, `Cyclorama Backdrop`, `Product Pedestal`, `Cube`, `Sphere`, `Cylinder`)
  - `G` (Move) · `R` (Rotate) · `S` (Scale) — Official `THREE.TransformControls` 3D viewport gizmo (`World` / `Local` space), plus `Shift + D` Duplicate & `X` / `Del` Delete
  - Interactive **3D Axis Navigation Gizmo** (`+X/-X/+Y/-Y/+Z/-Z`)
  - Shortcuts: `1/3/7` (+ `Ctrl` for opposite views), `5` (Perspective/Orthographic), `F` / `.` (Frame Selected), `Home` (Frame All), `Z` (Cycle Rendered / Solid Clay / Wireframe), `H` / `Alt+H` (Hide / Unhide All), `Space` (Play/Pause).
- **Clean Startup & Overlays**: Launches cleanly into an empty studio (with optional 1-click `Demo Rig`), Floor Grid, World Axes, Light Helpers toggle, Viewport Statistics HUD, Transparent / Solid / Environment backgrounds, and Fullscreen mode.

### 2. Blender Edit Mode (`Tab`) & Multi-Material Assign
- Switch between **Object Mode** and **Edit Mode** (`Tab`) on any mesh.
- Select specific **Vertices (`1`)** or **Faces (`2`)** using `LMB`, `Shift + LMB`, **Box Select (`B`)**, **Select Linked Island (`L`)**, **Select All (`A`)**, and **Invert (`Ctrl + I`)**.
- Create new Physical material slots (`+ New`) and click **Assign** to apply a material to the selected object (Object Mode) or strictly to the selected vertices/faces (Edit Mode), cleanly rebuilding multi-material `BufferGeometry.groups` exported natively into `.glb`.

### 3. Mesh Normals Smoothing & GPU UV Texture Pre-Baker
- Dedicated **Mesh / Object Data** tab (green triangle icon): **Shade Flat**, **Shade Smooth**, and **Auto Smooth by Angle (`0°–180°`)** with non-destructive Reset to original GLB geometry.
- **In-Browser UV Texture Pre-Baker**: Bakes current studio lighting, IBL reflections, and material response onto a `512px` / `1024px` / `2048px` UV texture (with automatic UV seam dilation & fallback UV generation), projected live on the mesh (`Unlit Baked` or `Lit Hybrid PBR`), downloadable as PNG, and exportable inside `.glb` to guarantee visual fidelity even on basic web renderers.

### 4. Ultra-Realistic Physical Materials & 12 Pro Presets
- Full `MeshPhysicalMaterial` glTF 2.0 KHR optical stack: `Base Color`, `Metalness`, `Roughness`, `Normal Scale`, `Opacity`, `EnvMap Reflection`, `Double-Sided Thin Glass`, `Transmission`, `IOR`, `Thickness`, `Dispersion (Prism)`, `Attenuation Color & Distance`, `Specular Intensity/Tint`, `Reflectivity`, `Clearcoat`, `Translucent Sheen`, `Iridescence`, `Anisotropy`, and `Emissive`.
- **12 One-Click Studio Presets**: Crystal Clear Glass, Frosted Translucent, Smoked Tinted Crystal, Diamond Dispersion, Thin Transparent Acrylic, Mirror Chrome, Anisotropic Brushed Steel, Glossy Metallic Paint, Glossy Studio Ceramic, Translucent Jade/Wax, Iridescent Optical Pearl, and Emissive Studio Neon.
- **Studio Ultra Render Pipeline & Web Target Tier Simulator**: Switch instantly between **Studio Ultra** (High-Res Transmission + `UnrealBloomPass` + Ground Contact Shadow), **Standard Web**, and **Basic / Baked** tiers.
- Non-destructive **Compare Original**, Reset, binary `.glb` export (`GLTFExporter`), Material Diff JSON, and Website Parity Three.js snippet export.

### 5. Master Scene Timeline & Animation Dope Sheet
- **Default Master Scene Timeline (`All Animations`)**: Like Blender, all embedded clips run synchronized on a unified master timeline by default (starting **paused at `0.00s`**), with instant switching to any individual clip.
- **Dedicated Animation Tab (Dope Sheet & NLA)**: Inspect every animated object track with active motion ranges, **Solo** / **Mute** / **Jump** controls, NLA simultaneous clip layering, and 1-click **Split by Object** for merged Blender exports.
- Play / Pause / Stop, Loop modes (`Repeat`, `Once`, `PingPong`), Speed presets (`0.25x`, `0.5x`, `1x`, `2x`), draggable playhead ruler, duration & estimated FPS/frame readout.

### 6. Scene Creation, Studio Lighting, GI & Export Studio (v3.0)
- **World Environment IBL & `None (Manual)` Mode**: Choose **None (Manual)** (`scene.environment = null`, pure solid/transparent background with zero hidden fill) for 100% manual studio lighting, 5 offline procedural `PMREMGenerator` studio presets (**Studio Soft**, **Studio High Contrast**, **Outdoor**, **Neutral**, **Dark Studio**), or custom `.hdr` / `.exr` upload.
- **Performant Studio Lights & Bounce Reflectors**: Add `Sun` (`DirectionalLight`), `Area Softbox` (`RectAreaLight` via `RectAreaLightUniformsLib`), `Spot`, `Point`, and photographic **`Bounce Reflector`** cards with physical **Kelvin color temperature (`1800K–12000K`)**, game-engine per-light **`Cast Shadow` toggles (ON by default)**, and Shadow Map resolution (`512/1024/2048`).
- **Studio Shading & GI (Real-Time, Lightweight)**:
  - **Real Silhouette Contact Shadows**: Official Three.js orthographic bottom-up depth blur capturing the exact footprint of rectangular cabinets/legs (0% per-frame cost once baked, exportable as `contact-shadow.png`).
  - **Ambient Occlusion (`GTAOPass`)**: Native Ground Truth Ambient Occlusion for crisp crevice depth on doors, drawers, and hinges.
  - **On-Demand GI Bounce Probe (`CubeCamera` + `PMREM` + `LightProbe`)**: Captures your custom lights, Cyclorama, and Bounce Reflectors to deliver authentic metallic reflections and diffuse light bounce even when World IBL is `None`.
- **Centralized Export Studio (Multi-Quality `.ZIP` Bundle + `README.md`)**:
  - One-click **Web Bundle (`.ZIP`)** exporting **`High`** (full PBR/Physical), **`Mid`** (`≤1024px` + Smart Baked Ambient Occlusion), and **`Low`** (`≤512px` + Full Pre-Baked Lighting & Bounce) tiers together with `contact-shadow.png`, `scene-config.json` (v3.0, re-importable), `setup-threejs.js` (auto-tier loader), and a complete `README.md` integration guide.

### 7. Quick Diagnostics & glTF Metadata
- Live Viewport HUD & Diagnostics panel: Triangles, Vertices, Objects, Meshes, Materials, Textures, Animations, File Size, FPS, Frame Time, Draw Calls, Estimated Texture GPU Memory (VRAM), glTF extensions/generator metadata, and Web Readiness budget checks.

---

## Development

```bash
# Install dependencies (automatically syncs local Draco & Basis/KTX2 decoders into public/decoders/)
npm install

# Start local dev server
npm run dev

# Run Vitest unit suite
npm test

# Typecheck & build production bundle
npm run build

# Launch as a standalone desktop app window (optionally pass a .glb/.gltf path)
npm run app

# Install clickable Linux/KDE desktop shortcut, app menu entry, and "Open With" .glb/.gltf handler
npm run install-desktop
```
