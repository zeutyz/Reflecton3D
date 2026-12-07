import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const copies = [
  {
    src: path.join(projectRoot, 'node_modules/three/examples/jsm/libs/draco/gltf'),
    dest: path.join(projectRoot, 'public/decoders/draco'),
    label: 'Draco glTF decoder',
  },
  {
    src: path.join(projectRoot, 'node_modules/three/examples/jsm/libs/basis'),
    dest: path.join(projectRoot, 'public/decoders/basis'),
    label: 'Basis/KTX2 transcoder',
  },
];

for (const item of copies) {
  if (!fs.existsSync(item.src)) {
    console.warn(`[sync-decoders] Source missing (skipping ${item.label}): ${item.src}`);
    continue;
  }
  fs.mkdirSync(item.dest, { recursive: true });
  for (const entry of fs.readdirSync(item.src)) {
    const srcFile = path.join(item.src, entry);
    const destFile = path.join(item.dest, entry);
    if (fs.statSync(srcFile).isFile()) {
      fs.copyFileSync(srcFile, destFile);
    }
  }
  console.log(`[sync-decoders] Synced ${item.label} -> ${path.relative(projectRoot, item.dest)}`);
}
