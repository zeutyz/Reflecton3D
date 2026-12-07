import { clamp } from './formatters';

export interface KelvinPreset {
  kelvin: number;
  label: string;
  hex: string;
}

/**
 * Physically calibrated Planckian blackbody color temperature (1800K–12000K) to sRGB hex.
 * Based on Tanner Helland's approximation, clamped smoothly for PBR light sources.
 */
export function kelvinToHex(kelvin: number): string {
  const temp = clamp(kelvin, 1800, 12000) / 100;

  let r: number;
  let g: number;
  let b: number;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * (temp - 60) ** -0.1332047592;
    g = 288.1221695283 * (temp - 60) ** -0.0755148492;
    b = 255;
  }

  const toHex = (c: number) =>
    Math.round(clamp(c, 0, 255))
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export const KELVIN_PRESETS: KelvinPreset[] = [
  { kelvin: 2700, label: '2700K Warm', hex: kelvinToHex(2700) },
  { kelvin: 3200, label: '3200K Tungsten', hex: kelvinToHex(3200) },
  { kelvin: 4500, label: '4500K Studio', hex: kelvinToHex(4500) },
  { kelvin: 5600, label: '5600K Daylight', hex: kelvinToHex(5600) },
  { kelvin: 6500, label: '6500K Neutral', hex: kelvinToHex(6500) },
  { kelvin: 9000, label: '9000K Cool', hex: kelvinToHex(9000) },
];
