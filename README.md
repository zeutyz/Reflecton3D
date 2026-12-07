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
- **Blender Navigation** (with smart Trackpad fallback & 1-click Orbit Mode toggle):
  - `LMB Click` — Raycast object & material selection with Blender orange (`#E87D0D`) edge highlight
  - `MMB` / `Alt + LMB` — Orbit
  - `Shift + MMB` / `Alt + Shift + LMB` — Pan
  - `Scroll` / `Ctrl + MMB` — Zoom
  - Interactive **3D Axis Navigation Gizmo** (`+X/-X/+Y/-Y/+Z/-Z`)
  - Shortcuts: `1/3/7` (+ `Ctrl` for opposite views), `5` (Perspective/Orthographic), `F` / `.` (Frame Selected), `Home` (Frame All), `Z` (Cycle Rendered / Solid Clay / Wireframe), `H` / `Alt+H` (Hide / Unhide All), `Space` (Play/Pause).
- **Overlays & Backgrounds**: Optional Floor Grid, World Axes, Viewport Statistics HUD, Transparent / Solid / Environment backgrounds, and Fullscreen mode.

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

### 5. Animation Tester (Blender-Style Timeline)
- Automatic detection of embedded `AnimationClip`s via `AnimationMixer` and `AnimationAction`.
- Individual clip selector, Play / Pause / Stop, Loop modes (`Repeat`, `Once`, `PingPong`), Speed presets (`0.25x`, `0.5x`, `1x`, `2x`), draggable blue playhead ruler, duration & estimated FPS/frame readout.

### 4. Lighting, IBL & Website Parity
- 5 procedural `PMREMGenerator` studio presets (100% offline): **Studio Soft**, **Studio High Contrast**, **Outdoor**, **Neutral**, **Dark Studio**, plus custom `.hdr` / `.exr` upload.
- Controls for IBL Intensity, Light Rig Intensity, Exposure, Tone Mapping (`ACESFilmic`, `AgX`, `Neutral`, `Reinhard`, `Cineon`, `Linear`), and Environment Rotation (`0°–360°`).
- **Website Parity Export**: Copy ready-to-paste Three.js setup code or download `scene-config.json`.

### 5. Quick Diagnostics & glTF Metadata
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
