import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodePng, decodeTerrariumElevationMeters } from '../gis/png-decoder.js';
import {
  classifyOsmTagsToLandUse,
  computeRealBbox,
  lngLatToTilePixel,
  mapSentinel2RgbToLandUse,
} from '../gis/real-terrain.service.js';

function createMinimalRgbPng(width: number, height: number, pixels: number[]): Uint8Array {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }

  const crc32 = (bytes: Uint8Array) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };

  const makeChunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width);
  ihdrView.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 2;

  const rawRows = new Uint8Array(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) {
    rawRows[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width * 3; x++) {
      rawRows[y * (width * 3 + 1) + 1 + x] = pixels[y * width * 3 + x];
    }
  }

  const idat = deflateSync(rawRows);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const c1 = makeChunk('IHDR', ihdr);
  const c2 = makeChunk('IDAT', idat);
  const c3 = makeChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  png.set(sig, 0);
  png.set(c1, sig.length);
  png.set(c2, sig.length + c1.length);
  png.set(c3, sig.length + c1.length + c2.length);
  return png;
}

describe('Real terrain PNG decoder and OSM classification', () => {
  it('decodes RGB PNG pixels and computes exact Terrarium DEM elevation in meters', () => {
    const png = createMinimalRgbPng(2, 1, [131, 4, 128, 128, 0, 0]);
    const decoded = decodePng(png);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(1);
    expect(decoded.channels).toBe(3);

    const elev0 = decodeTerrariumElevationMeters(
      decoded.data[0],
      decoded.data[1],
      decoded.data[2],
    );
    const elev1 = decodeTerrariumElevationMeters(
      decoded.data[3],
      decoded.data[4],
      decoded.data[5],
    );
    expect(elev0).toBeCloseTo(772.5, 4);
    expect(elev1).toBeCloseTo(0, 4);
  });

  it('computes accurate bounding boxes and Mercator tile pixel indices', () => {
    const bbox = computeRealBbox(-22.505, -43.178, 1500);
    expect(bbox[2]).toBeGreaterThan(bbox[0]);
    expect(bbox[3]).toBeGreaterThan(bbox[1]);

    const mapped = lngLatToTilePixel(-43.178, -22.505, 13);
    expect(mapped.tileX).toBeGreaterThan(0);
    expect(mapped.tileY).toBeGreaterThan(0);
    expect(mapped.pixelX).toBeGreaterThanOrEqual(0);
    expect(mapped.pixelX).toBeLessThan(256);
    expect(mapped.pixelY).toBeGreaterThanOrEqual(0);
    expect(mapped.pixelY).toBeLessThan(256);
  });

  it('classifies OpenStreetMap tags into hydrological land use codes', () => {
    expect(classifyOsmTagsToLandUse({ natural: 'wood' })?.code).toBe('native_forest');
    expect(classifyOsmTagsToLandUse({ landuse: 'residential' })?.code).toBe('urban_impervious');
    expect(classifyOsmTagsToLandUse({ building: 'yes' })?.code).toBe('urban_impervious');
    expect(classifyOsmTagsToLandUse({ landuse: 'farmland' })?.code).toBe('cropland');
    expect(classifyOsmTagsToLandUse({ natural: 'water' })?.code).toBe('water_channel');
    expect(classifyOsmTagsToLandUse({ natural: 'wetland' })?.code).toBe('riparian_restoration');
    expect(classifyOsmTagsToLandUse({ highway: 'primary' })).toBeNull();
  });

  it('maps Sentinel-2 10m Land Cover RGB palette pixels to hydrological land use classes', () => {
    expect(mapSentinel2RgbToLandUse(237, 2, 42)).toBe('urban_impervious');
    expect(mapSentinel2RgbToLandUse(53, 130, 33)).toBe('native_forest');
    expect(mapSentinel2RgbToLandUse(26, 91, 171)).toBe('water_channel');
    expect(mapSentinel2RgbToLandUse(255, 219, 92)).toBe('cropland');
    expect(mapSentinel2RgbToLandUse(239, 207, 168)).toBe('pasture_degraded');
    expect(mapSentinel2RgbToLandUse(135, 209, 158)).toBe('riparian_restoration');
    expect(mapSentinel2RgbToLandUse(237, 233, 228)).toBe('exposed_soil');
  });
});
