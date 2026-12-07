import * as THREE from 'three';
import type { GltfMetadata } from '@/types/lab';

export interface DemoAssetBundle {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
  metadata: GltfMetadata;
}

function createBrushedNormalTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(128, 128, 255)';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const shade = 122 + Math.floor(Math.sin(y * 0.45) * 6 + ((y * 37) % 9) - 4);
      ctx.fillStyle = `rgb(${shade}, 128, 255)`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'BrushedMetal_Normal';
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  return texture;
}

function createMicroGrainNormalTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = 118 + Math.floor(nextRand() * 20);
      img.data[i + 1] = 118 + Math.floor(nextRand() * 20);
      img.data[i + 2] = 248;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'CeramicGrain_Normal';
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  return texture;
}

export function createDemoAsset(): DemoAssetBundle {
  const root = new THREE.Group();
  root.name = 'PreviewLab_Demo_Rig';

  const brushedNormal = createBrushedNormalTexture(256);
  const ceramicNormal = createMicroGrainNormalTexture(256);

  // 1. Calibration Pedestal (Matte Ceramic)
  const pedestalMat = new THREE.MeshStandardMaterial({
    name: 'Mat_Ceramic_Pedestal',
    color: new THREE.Color('#4a4d54'),
    metalness: 0.05,
    roughness: 0.72,
    normalMap: ceramicNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });

  const pedestalGeo = new THREE.CylinderGeometry(1.18, 1.32, 0.24, 64);
  const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
  pedestal.name = 'Pedestal_MatteCeramic';
  pedestal.position.y = 0.12;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  root.add(pedestal);

  // Rotating Showcase Turntable Group
  const turntable = new THREE.Group();
  turntable.name = 'Gimbal_Turntable';
  turntable.position.y = 0.24;
  root.add(turntable);

  // 2. Anodized Brushed Metal Chassis Ring
  const metalMat = new THREE.MeshStandardMaterial({
    name: 'Mat_Anodized_Titanium',
    color: new THREE.Color('#b8c0cc'),
    metalness: 0.94,
    roughness: 0.22,
    normalMap: brushedNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
  });

  const baseCollarGeo = new THREE.CylinderGeometry(0.76, 0.92, 0.18, 48);
  const baseCollar = new THREE.Mesh(baseCollarGeo, metalMat);
  baseCollar.name = 'Chassis_AnodizedMetal';
  baseCollar.position.y = 0.09;
  baseCollar.castShadow = true;
  baseCollar.receiveShadow = true;
  turntable.add(baseCollar);

  // Precision side stanchions
  const stanchionGeo = new THREE.BoxGeometry(0.12, 1.15, 0.24);
  const leftArm = new THREE.Mesh(stanchionGeo, metalMat);
  leftArm.name = 'Gimbal_Arm_Left';
  leftArm.position.set(-0.78, 0.72, 0);
  leftArm.rotation.z = -0.14;
  leftArm.castShadow = true;
  turntable.add(leftArm);

  const rightArm = new THREE.Mesh(stanchionGeo, metalMat);
  rightArm.name = 'Gimbal_Arm_Right';
  rightArm.position.set(0.78, 0.72, 0);
  rightArm.rotation.z = 0.14;
  rightArm.castShadow = true;
  turntable.add(rightArm);

  // 3. Automotive Clearcoat Outer Shroud
  const clearcoatMat = new THREE.MeshPhysicalMaterial({
    name: 'Mat_Clearcoat_Cobalt',
    color: new THREE.Color('#25497d'),
    metalness: 0.35,
    roughness: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: 1.5,
  });

  const shroudGeo = new THREE.TorusGeometry(0.9, 0.075, 28, 96);
  const shroud = new THREE.Mesh(shroudGeo, clearcoatMat);
  shroud.name = 'Shell_ClearcoatAccent';
  shroud.position.y = 1.18;
  shroud.rotation.x = Math.PI * 0.08;
  shroud.castShadow = true;
  turntable.add(shroud);

  // 4. Emissive Halo Ring
  const emissiveMat = new THREE.MeshStandardMaterial({
    name: 'Mat_Emissive_Halo',
    color: new THREE.Color('#2a2a2a'),
    metalness: 0.4,
    roughness: 0.3,
    emissive: new THREE.Color('#ff8811'),
    emissiveIntensity: 1.65,
  });

  const haloGeo = new THREE.TorusGeometry(0.72, 0.022, 20, 96);
  const halo = new THREE.Mesh(haloGeo, emissiveMat);
  halo.name = 'Ring_EmissiveHalo';
  halo.position.y = 1.18;
  halo.rotation.x = Math.PI / 2;
  turntable.add(halo);

  // 5. Refractive Optical Glass Core + Inner Metallic Prism
  const coreGroup = new THREE.Group();
  coreGroup.name = 'Core_Assembly';
  coreGroup.position.y = 1.18;
  turntable.add(coreGroup);

  const glassMat = new THREE.MeshPhysicalMaterial({
    name: 'Mat_Optical_Glass',
    color: new THREE.Color('#f4fbff'),
    metalness: 0.0,
    roughness: 0.03,
    transmission: 0.98,
    ior: 1.52,
    thickness: 1.55,
    attenuationColor: new THREE.Color('#dcf0ff'),
    attenuationDistance: 3.2,
    dispersion: 0.75,
    specularIntensity: 1.25,
    envMapIntensity: 1.7,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: false,
    opacity: 1.0,
  });

  const glassOrbGeo = new THREE.SphereGeometry(0.54, 48, 48);
  const glassOrb = new THREE.Mesh(glassOrbGeo, glassMat);
  glassOrb.name = 'Core_OpticalGlass';
  glassOrb.castShadow = true;
  coreGroup.add(glassOrb);

  const innerGoldMat = new THREE.MeshStandardMaterial({
    name: 'Mat_Brushed_Gold_Core',
    color: new THREE.Color('#e6b85c'),
    metalness: 1.0,
    roughness: 0.18,
  });

  const innerPrismGeo = new THREE.OctahedronGeometry(0.24, 0);
  const innerPrism = new THREE.Mesh(innerPrismGeo, innerGoldMat);
  innerPrism.name = 'Core_InnerPrism';
  coreGroup.add(innerPrism);

  // Embedded Animations (30 FPS sampled keyframe tracks)
  // Clip 1: Turntable_Showcase (6.0s)
  const times1 = [0, 1.5, 3.0, 4.5, 6.0];
  const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.5, 0));
  const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
  const q3 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 1.5, 0));
  const q4 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 2, 0));

  const turntableRotTrack = new THREE.QuaternionKeyframeTrack(
    'Gimbal_Turntable.quaternion',
    times1,
    [
      q0.x, q0.y, q0.z, q0.w,
      q1.x, q1.y, q1.z, q1.w,
      q2.x, q2.y, q2.z, q2.w,
      q3.x, q3.y, q3.z, q3.w,
      q4.x, q4.y, q4.z, q4.w,
    ],
  );

  const p0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
  const p1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 0.5, -Math.PI, 0));
  const p2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, -Math.PI * 2, 0));
  const prismSpinTrack = new THREE.QuaternionKeyframeTrack(
    'Core_InnerPrism.quaternion',
    [0, 3.0, 6.0],
    [p0.x, p0.y, p0.z, p0.w, p1.x, p1.y, p1.z, p1.w, p2.x, p2.y, p2.z, p2.w],
  );

  const clip1 = new THREE.AnimationClip('Turntable_Showcase', 6.0, [
    turntableRotTrack,
    prismSpinTrack,
  ]);

  // Clip 2: Core_Levitation_Pulse (3.0s)
  const levTimes: number[] = [];
  const levPos: number[] = [];
  const haloScale: number[] = [];
  const totalSteps = 90;
  for (let i = 0; i <= totalSteps; i++) {
    const t = (i / totalSteps) * 3.0;
    const phase = (i / totalSteps) * Math.PI * 2;
    levTimes.push(t);
    levPos.push(0, 1.18 + Math.sin(phase) * 0.14, 0);
    const s = 1 + Math.sin(phase) * 0.06;
    haloScale.push(s, s, s);
  }

  const levTrack = new THREE.VectorKeyframeTrack('Core_Assembly.position', levTimes, levPos);
  const haloTrack = new THREE.VectorKeyframeTrack('Ring_EmissiveHalo.scale', levTimes, haloScale);
  const clip2 = new THREE.AnimationClip('Core_Levitation_Pulse', 3.0, [
    levTrack,
    haloTrack,
    new THREE.QuaternionKeyframeTrack(
      'Core_InnerPrism.quaternion',
      [0, 1.5, 3.0],
      [p0.x, p0.y, p0.z, p0.w, p1.x, p1.y, p1.z, p1.w, p2.x, p2.y, p2.z, p2.w],
    ),
  ]);

  const metadata: GltfMetadata = {
    assetName: 'PreviewLab_Demo_Rig (Procedural)',
    sourceType: 'demo',
    fileSizeBytes: 0,
    generator: 'Three.js Preview Lab Procedural Factory',
    version: '2.0',
    copyright: 'Built-in Calibration & Material Showcase Asset',
    extensionsUsed: ['KHR_materials_transmission', 'KHR_materials_ior', 'KHR_materials_clearcoat'],
    extensionsRequired: [],
  };

  return {
    root,
    animations: [clip1, clip2],
    metadata,
  };
}
