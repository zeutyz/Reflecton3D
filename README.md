# Reflecton3D

> **Three.js Look-Dev Studio, PBR Material Inspector, Blender-Faithful Scene Builder & Multi-Tier Web Asset Exporter**

**Reflecton3D** é um estúdio local de pré-visualização, inspeção, iluminação e otimização de assets 3D rodando diretamente no **Three.js** — construído com ergonomia fiel ao **Blender 4.x** para eliminar o abismo entre o que você vê no Blender e o que realmente aparece no seu website em produção.

---

## Objetivo da Ferramenta

Modelos `.glb` / `.gltf` quase nunca ficam idênticos no navegador quando saem do Blender (materiais metálicos sem rebatimento, vidros físicos descalibrados, sombras artificiais, animações fundidas em um único clip ou cenas sem paridade de luz e câmera).

O **Reflecton3D** resolve o fluxo completo de ponta a ponta:

1. **Blender** — Modelagem, UV, rigging, animações e exportação `.glb` / `.gltf`
2. **Reflecton3D** — Inspecionar malha, suavização (`Auto Smooth`), materiais físicos, animações (Timeline Geral + Dope Sheet), montar estúdio de luzes/refletores com `Shift+A`, `3D Cursor` e transformações modais (`G`/`R`/`S`), ativar `GTAO`, `GI Bounce Probe` e `Real Contact Shadows`
3. **Website (Produção)** — Exportar com 1 clique no **Export Studio** um pacote `.ZIP` completo contendo tiers otimizados (**High**, **Mid** com Smart AO Baked e **Low** com Lighting Pre-Baked), `contact-shadow.png`, `scene-config.json` v3.0, `setup-threejs.js` e `README.md` pronto para colar no site

---

## Principais Funcionalidades

### 1. Viewport 3D com Ergonomia Fiel ao Blender
- **Drag & Drop 100% Local**: arraste `.glb`, `.gltf` (com `.bin` e texturas externas) ou mapas `.hdr` / `.exr` direto na viewport — tudo processado localmente no navegador com decoders offline (`DRACOLoader`, `KTX2Loader / Basis`, `MeshoptDecoder`).
- **Blender 3D Cursor**:
  - `Shift + Botão Direito (RMB)` posiciona o **3D Cursor** sobre a superfície exata de qualquer objeto ou no plano do chão (`y = 0`).
  - `Shift + C` (ou botão **Cursor** no topo) reseta o 3D Cursor para `(0, 0, 0)`.
  - Novos objetos e luzes nascem automaticamente na origem do **3D Cursor**.
- **Transformações Modais Estilo Blender (`G` / `R` / `S`)**:
  - Pressione **`G`** (Mover), **`R`** (Rotacionar) ou **`S`** (Escalar) para transformar imediatamente com o mouse.
  - **`X` / `Y` / `Z`**: trava no eixo com linhas-guia coloridas em 3D (`Vermelho X`, `Verde Y`, `Azul Z`). Aperte a mesma tecla duas vezes (`X → X`) para alternar **Global ↔ Local**.
  - **`Shift + X / Y / Z`**: exclui o eixo (trava no plano perpendicular, ex.: `Shift+Y` desliza no chão `XZ`).
  - **Digitação numérica direta**: digite valores exatos durante a transformação (ex.: `G → Y → 1.5 → Enter` ou `R → Z → 45 → Enter`).
  - **`LMB` / `Enter`** confirma · **`RMB` / `Esc`** cancela e restaura o transform original.
- **Orientação de Transformação (`Global` / `Local` / `Normal`)**: alterne a orientação por objeto direto na barra da viewport ou no inspector.
- **Navegação & Overlays**: `MMB` / `Alt+LMB` Orbit, `Shift+MMB` Pan, `Scroll` Zoom, **3D Axis Gizmo**, `1/3/7` vistas ortográficas, `5` Persp/Ortho, `Z` Shading (`Rendered / Solid / Wireframe`), `Shift+Alt+Z` toggle de marcações de seleção com opacidade configurável (`0.12` padrão).

### 2. Criação de Cena, Iluminação Studio & GI Leve
- **Menu `Shift + A` (Add to Scene)**:
  - **Luzes Performáticas**: `Sun Light` (`DirectionalLight`), `Area Softbox` (`RectAreaLight` com `RectAreaLightUniformsLib`), `Spot Light` e `Point Light` — **sombras ativas por padrão (`Cast Shadow = ON`)** e controle individual por luz (estilo game engine) + Shadow Map `512 / 1024 / 2048`.
  - **Linha Tracejada de Direção da Luz**: raio tracejado fino estilo Blender indicando a direção exata de cada `Sun`, `Area` e `Spot` com comprimento configurável (**`Off` / `Short` / `Med` / `Long`**).
  - **Temperatura Física em Kelvin (`1800K–12000K`)** + presets fotográficos (`2700K Warm`, `3200K Tungsten`, `4500K Studio`, `5600K Daylight`, `6500K Neutral`, `9000K Cool`) + Color Picker.
  - **Objetos de Cenário**: `Studio Floor`, `Cyclorama Backdrop` (fundo infinito fotográfico curvo), `Product Pedestal`, **`Bounce Reflector`** (painel rebatedor branco para reflexos em metais), `Cube`, `Sphere` e `Cylinder`.
- **World Environment IBL + Filtro de Cor HDR/EXR em Tempo Real**:
  - Opção **`None (Manual)`** (`scene.environment = null`, fundo sólido puro sem luz escondida) para montar 100% da iluminação manualmente.
  - 5 presets procedurais offline (`Studio Soft`, `Studio High Contrast`, `Outdoor`, `Neutral`, `Dark Studio`) + upload de `.hdr` / `.exr`.
  - **HDR / Environment Color Filter (GPU `HalfFloatType`)**: ajuste em tempo real de **`Saturation`** (`0%–200%`), **`Contrast`** (`0.5–1.8`) e **`Color Tint`** (`#rrggbb`) sobre qualquer `.hdr`/`.exr` importado ou preset sem estourar os realces lineares HDR (`>1.0`).
- **Auto-Fit 3D GI Probe Volume Grid & Pre-Bake Simplificado (em Todos os Tiers)**:
  - **Auto-Fit 3D GI Probe Volume com Densidade & Bounces Livres**: analisa automaticamente o volume da cena ou do objeto selecionado e cria uma grade 3D visível de **Irradiance Probes** com densidade livre por eixo **`X / Y / Z` (`1..12`, até 512 probes)**, **`Bounce Passes` (`1..4`)** com propagação multi-bounce entre probes, margem ajustável e captura de cubemap preservando o World IBL.
  - **Real Silhouette Contact Shadows & `GTAOPass` Desbloqueados em Todos os Tiers**: disponíveis tanto em `Studio Ultra` quanto em `Standard Web` — sem travar opções essenciais de sombra e oclusão.
  - **Easy Pre-Bake Assíncrono com Progresso, Log, Preservação de Vidro & Toggle Instantâneo**:
    - Barra de progresso em tempo real + botão **Cancel** + tratamento de erros por malha + **Bake Console Log** detalhado.
    - **`Preserve Glass & Transparent Materials` (ON por padrão)**: detecta automaticamente vidros (`KHR_materials_transmission`, `ior`, `opacity < 1`, `transparent`) e mantém os vidros reais transparentes no Scene Bake, Smart AO e nos tiers `Mid` / `Low` do Export `.ZIP`.
    - **Auto-empacotamento `UV1` (Atlas 6 direções)** para modelos com UVs repetidas/tiling fora de `[0,1]` (preservando texturas PBR no `UV0`).
    - Checkbox **`[x] Use Baked Materials`** não-destrutivo (alterna em `0ms` entre Live PBR e Baked) + abas organizadas **`Live` / `Baked` / `All`** no Inspector de Materiais (zero vazamento de materiais descartados).
- **Interface Lateral Limpa com Progressive Disclosure (7 Abas)**:
  - Painel lateral reorganizado em abas dedicadas e objetivas: **`Lights`**, **`World`**, **`GI & Bake`**, **`Material`**, **`Object`**, **`Animation`** e **`Camera & Info`** (unificando diagnóstico de saúde/performance e metadados glTF sem poluição visual).

### 3. Modo de Edição (`Tab`), Materiais Físicos & Normais
- **Edit Mode (`Tab`)**: selecione vértices (`1`) ou faces (`2`) com `LMB`, `Shift+LMB`, **Box Select (`B`)**, **Linked (`L`)**, **All (`A`)** e **Invert (`Ctrl+I`)**, e clique em **Assign** para aplicar materiais diferentes em partes específicas do mesmo mesh (`BufferGeometry.groups` compatível com `.glb`).
- **Mesh Normals & GPU UV Pre-Baker**: `Shade Flat`, `Shade Smooth`, `Auto Smooth` por ângulo (`0°–180°`) com ponderação exata por ângulo de vértice, e pré-bake de texturas em UV (`512/1024/2048px`).
- **Stack Óptico Completo (`MeshPhysicalMaterial`) + 12 Studio Presets**: `Transmission`, `IOR`, `Thickness`, `Dispersion`, `Attenuation`, `Clearcoat`, `Sheen`, `Iridescence`, `Anisotropy`, `Double-Sided Thin Glass` e **Compare Original**.

### 4. Timeline Geral & Editor de Animações
- **Timeline Geral (`All Animations — Master`)** como padrão (pausada em `0.00s`), reproduzindo todos os clips sincronizados como no Blender, com seleção individual de clips, controle de velocidade (`0.25x`–`2x`), Loop (`Repeat`/`Once`/`PingPong`), **Dope Sheet** com **Solo / Mute / Jump**, mistura **NLA** e **Split by Object** em 1 clique para exportações fundidas do Blender.

### 5. Export Studio Centralizado (Pacote Multi-Qualidade `.ZIP`)
- Botão principal **`Export Studio`** no topo da aplicação:
  - **Export Complete Web Bundle (`.ZIP`)**: gera em 1 clique `high/` (PBR completo), `mid/` (texturas `≤1024px` + **Smart Baked Ambient Occlusion**), `low/` (texturas `≤512px` + **Full Pre-Baked Lighting & Bounce** com vidros preservados), `contact-shadow.png`, `scene-config.json` v3.0 (re-importável!), `setup-threejs.js` (com detecção automática de tier por dispositivo) e um `README.md` de integração.
  - Exportações individuais rápidas: `Single .GLB`, `Contact Shadow PNG`, `Save Config JSON` e `Load Config JSON`.

### 6. Mini-Site Independente de Teste de Paridade (`apps/website-parity-tester/`)
- Aplicação React + TypeScript + Three.js **100% independente** (zero código interno da engine do Reflecton3D) para testar o fluxo real **Blender → Reflecton3D → Website**:
  - Faça upload ou arraste um pacote `.ZIP` completo do **Export Studio** (ou `.glb` + `scene-config.json` + `contact-shadow.png` + `.hdr`/`.exr`).
  - Alterne entre os tiers **`HIGH` / `MID` / `LOW`**, reproduza animações e inspecione a telemetria de paridade (triângulos, draw calls, vidros preservados, luzes reconstruídas, tone mapping e FPS).
  - Inicie localmente com `npm run parity-site`.

### 7. Servidor MCP para Testes e Automação por IAs (`mcp-server/`)
- Servidor **MCP stdio JSON-RPC 2.0** zero-dependências (Node 24) com **16 ferramentas** integradas à bridge `window.__reflecton3d` (veja [mcp-server/README.md](mcp-server/README.md)):
  - Permite que agentes de IA (Antigravity, Cursor, Claude Desktop, Gemini CLI) abram o Reflecton3D em headless WebGL, carreguem `.glb`/`.gltf` locais (somente-leitura), inspecionem malhas/UVs/vidros, criem objetos/luzes/GI Probes, executem bake com logs, exportem `.ZIP`, capturem screenshots e validem automaticamente a paridade no **Mini-Site** (`verify_in_parity_viewer`).

---

## Atalhos de Teclado (Padrão Blender)

| Atalho | Ação |
| :--- | :--- |
| `Shift + A` | Abrir menu **Add to Scene** (Luzes e Objetos no 3D Cursor) |
| `Shift + RMB` | Posicionar **3D Cursor** na superfície ou no chão (`y = 0`) |
| `Shift + C` | Resetar **3D Cursor** para a origem `(0, 0, 0)` |
| `G` / `R` / `S` | Iniciar transformação modal **Move** / **Rotate** / **Scale** |
| `X` / `Y` / `Z` (em modal) | Travar eixo (2× toque alterna **Global ↔ Local**) |
| `Shift + X/Y/Z` (em modal) | Excluir eixo (travar no plano `YZ` / `XZ` / `XY`) |
| `0-9`, `.`, `-` (em modal) | Digitar valor numérico exato (`m`, `°` ou fator) |
| `LMB` / `Enter` · `RMB` / `Esc` | Confirmar · Cancelar transformação modal |
| `Shift + D` / `X` (`Del`) | Duplicar / Deletar luz ou objeto de cenário |
| `Tab` | Alternar **Object Mode** ↔ **Edit Mode** (`1` Vert, `2` Face, `B` Box, `L` Linked) |
| `1` / `3` / `7` (`+Ctrl`) · `5` | Vistas Front/Right/Top (opostas com `Ctrl`) · Persp/Ortho |
| `F` / `Home` · `Z` · `Shift+Alt+Z` | Frame Selected / All · Shading · Toggle Selection Overlays |
| `Space` | Play / Pause da Timeline |

---

## Stack Técnica & Desenvolvimento Local

- **Engine 3D**: Pure Imperative **Three.js v0.176** + TypeScript (zero wrappers pesados; `GLTFLoader`, `GLTFExporter`, `DRACOLoader`, `KTX2Loader`, `MeshoptDecoder`, `RectAreaLightUniformsLib`, `TransformControls`, `GTAOPass`, `LightProbeGenerator`, `PMREMGenerator`)
- **Interface**: **React 19** + **Vite 6** + **Tailwind CSS v4** + **Radix UI** + **Zustand** + **Vitest** (45 testes unitários)

```bash
# Instalar dependências (sincroniza decoders locais Draco & Basis/KTX2 em public/decoders/)
npm install

# Rodar servidor de desenvolvimento local do Reflecton3D
npm run dev

# Rodar o Mini-Site de Teste de Paridade (React + TypeScript + Three.js independente)
npm run parity-site

# Executar suíte de testes unitários (Vitest)
npm test

# Typecheck + build de produção (Reflecton3D + Mini-Site de Paridade)
npm run build && npm run build:parity-site

# Testar o servidor MCP ponta a ponta (16 ferramentas + Studio -> ZIP -> Mini-Site)
npm run verify:mcp

# Iniciar o servidor MCP (stdio JSON-RPC 2.0)
npm run mcp

# Abrir como aplicativo desktop standalone (aceita caminho de .glb/.gltf opcional)
npm run app

# Instalar atalho clicável no desktop Linux/KDE e associação "Abrir Com" para .glb/.gltf
npm run install-desktop
```

---

## Vibe Coding & Desenvolvimento Assistido por IA

Este projeto (**Reflecton3D**) foi inteiramente **vibecodado** de forma iterativa e colaborativa (da fundação v1 até o estúdio completo v8 com Mini-Site de Paridade e Servidor MCP) utilizando **Google Antigravity** com modelos da família **Gemini**, combinando:
- Sessões de alinhamento arquitetural e UX guiadas por uso real de produção (armários metálicos, vidros físicos e animações exportadas do Blender);
- Evolução incremental com **commits semânticos atômicos** na branch `main`;
- Validação contínua com testes unitários (`Vitest`), build estrito (`tsc --noEmit && vite build`) e auditorias visuais automatizadas em **WebGL/Chromium headless**.

---

## Licença

MIT
