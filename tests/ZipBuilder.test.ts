import { describe, expect, it } from 'vitest';
import { buildZipArchive, crc32 } from '@/utils/zipBuilder';

describe('zipBuilder (Zero-Dependency PKZIP Archive)', () => {
  it('computes IEEE 802.3 CRC-32 matching the standard "123456789" test vector', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(crc32(bytes)).toBe(0xcbf43926);
  });

  it('builds a valid multi-file PKZIP archive containing UTF-8 text and binary entries', () => {
    const binPayload = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00]); // glTF magic
    const readmeText = '# Cabinet Bundle\nHigh / Mid / Low tiers ready.';

    const zipBytes = buildZipArchive([
      { path: 'high/cabinet_high.glb', data: binPayload },
      { path: 'README.md', data: readmeText },
      { path: 'scene-config.json', data: '{"schemaVersion":"3.0"}' },
    ]);

    const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

    // First entry starts with PKZIP Local File Header signature 0x04034b50
    expect(view.getUint32(0, true)).toBe(0x04034b50);

    // End of Central Directory Record (EOCD) is the final 22 bytes with signature 0x06054b50
    const eocdOffset = zipBytes.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    // Entry count on disk & total entries must both equal 3
    expect(view.getUint16(eocdOffset + 8, true)).toBe(3);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(3);

    // Central Directory starts at offset specified in EOCD and begins with 0x02014b50
    const centralDirOffset = view.getUint32(eocdOffset + 16, true);
    expect(view.getUint32(centralDirOffset, true)).toBe(0x02014b50);

    // Verify README text and filename are embedded cleanly inside the archive bytes
    const decoded = new TextDecoder().decode(zipBytes);
    expect(decoded).toContain('high/cabinet_high.glb');
    expect(decoded).toContain('README.md');
    expect(decoded).toContain('# Cabinet Bundle');
    expect(decoded).toContain('"schemaVersion":"3.0"');
  });
});
