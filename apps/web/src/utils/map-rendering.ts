import {
  DEPTH_LEGEND_BANDS,
  LAND_USE_CATALOG,
  type DepthLegendBand,
  type GeoJsonFeatureCollection,
  type GridMetadata,
  type LandUseCode,
  type SimulationFrameDto,
} from '@nascente/shared-types';

export type BoundingCoordinates = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

export function bboxToImageCoordinates(
  bbox: [number, number, number, number],
): BoundingCoordinates {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return [
    [minLng, maxLat],
    [maxLng, maxLat],
    [maxLng, minLat],
    [minLng, minLat],
  ];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function interpolateColor(
  stops: Array<[number, [number, number, number]]>,
  t: number,
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const f = (clamped - t0) / Math.max(1e-6, t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

function sampleBilinear(
  values: ArrayLike<number>,
  rows: number,
  cols: number,
  fx: number,
  fy: number,
): number {
  const gx = Math.max(0, Math.min(cols - 1, fx * (cols - 1)));
  const gy = Math.max(0, Math.min(rows - 1, fy * (rows - 1)));
  const c0 = Math.floor(gx);
  const r0 = Math.floor(gy);
  const c1 = Math.min(cols - 1, c0 + 1);
  const r1 = Math.min(rows - 1, r0 + 1);
  const tx = gx - c0;
  const ty = gy - r0;

  const v00 = values[r0 * cols + c0];
  const v10 = values[r0 * cols + c1];
  const v01 = values[r1 * cols + c0];
  const v11 = values[r1 * cols + c1];

  const top = v00 + (v10 - v00) * tx;
  const bottom = v01 + (v11 - v01) * tx;
  return top + (bottom - top) * ty;
}

const RELIEF_STOPS: Array<[number, [number, number, number]]> = [
  [0.0, [168, 208, 162]],
  [0.2, [190, 218, 164]],
  [0.45, [224, 216, 168]],
  [0.7, [206, 174, 134]],
  [0.88, [176, 144, 118]],
  [1.0, [148, 126, 114]],
];

function clipCanvasToBoundary(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  grid: GridMetadata,
  boundaryGeoJson?: GeoJsonFeatureCollection | null,
): boolean {
  const feature = boundaryGeoJson?.features?.[0];
  if (!feature || feature.geometry.type !== 'Polygon') return false;
  const rings = feature.geometry.coordinates as number[][][];
  if (!Array.isArray(rings) || rings.length === 0 || rings[0].length < 3) return false;

  const [minLng, minLat, maxLng, maxLat] = grid.bbox;
  const spanLng = Math.max(1e-9, maxLng - minLng);
  const spanLat = Math.max(1e-9, maxLat - minLat);

  ctx.beginPath();
  rings[0].forEach(([lng, lat], idx) => {
    const x = ((lng - minLng) / spanLng) * width;
    const y = ((maxLat - lat) / spanLat) * height;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
  return true;
}

export function renderReliefDataUrl(
  grid: GridMetadata,
  elevationMeters: number[],
  boundaryGeoJson?: GeoJsonFeatureCollection | null,
): string {
  const width = 512;
  const height = 512;
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = width;
  rawCanvas.height = height;
  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) return '';

  let minElev = Infinity;
  let maxElev = -Infinity;
  for (const z of elevationMeters) {
    if (z < minElev) minElev = z;
    if (z > maxElev) maxElev = z;
  }
  const span = Math.max(1e-3, maxElev - minElev);
  const contourInterval = span > 80 ? 10 : span > 30 ? 5 : 2;
  const majorInterval = contourInterval * 5;
  const worldWidth = grid.cols * grid.cellSizeMeters;
  const worldHeight = grid.rows * grid.cellSizeMeters;
  const dxMeters = worldWidth / width;
  const dyMeters = worldHeight / height;
  const zExag = span < 45 ? 3.2 : span < 120 ? 2.2 : 1.5;

  const sampled = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const fy = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const fx = x / (width - 1);
      sampled[y * width + x] = sampleBilinear(elevationMeters, grid.rows, grid.cols, fx, fy);
    }
  }

  const imageData = rawCtx.createImageData(width, height);
  const data = imageData.data;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const z = sampled[idx];
      const norm = (z - minElev) / span;
      const [baseR, baseG, baseB] = interpolateColor(RELIEF_STOPS, norm);

      const zL = sampled[y * width + Math.max(0, x - 1)];
      const zR = sampled[y * width + Math.min(width - 1, x + 1)];
      const zU = sampled[Math.max(0, y - 1) * width + x];
      const zD = sampled[Math.min(height - 1, y + 1) * width + x];

      const dzdx = ((zR - zL) / (2 * dxMeters)) * zExag;
      const dzdy = ((zD - zU) / (2 * dyMeters)) * zExag;
      const invNorm = 1 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
      const nx = -dzdx * invNorm;
      const ny = -dzdy * invNorm;
      const nz = invNorm;

      const sunPrimary = Math.max(0, nx * -0.58 + ny * -0.58 + nz * 0.57);
      const sunFill = Math.max(0, nx * 0.45 + ny * -0.35 + nz * 0.82);
      const combined = sunPrimary * 0.72 + sunFill * 0.28;
      let shade = Math.max(0.56, Math.min(1.26, 0.56 + combined * 0.72));

      const minorHere = Math.floor(z / contourInterval);
      const minorRight = Math.floor(zR / contourInterval);
      const minorDown = Math.floor(zD / contourInterval);
      const majorHere = Math.floor(z / majorInterval);
      const majorRight = Math.floor(zR / majorInterval);
      const majorDown = Math.floor(zD / majorInterval);

      if (majorHere !== majorRight || majorHere !== majorDown) {
        shade *= 0.74;
      } else if (minorHere !== minorRight || minorHere !== minorDown) {
        shade *= 0.88;
      }

      const px = idx * 4;
      data[px] = Math.min(255, Math.round(baseR * shade));
      data[px + 1] = Math.min(255, Math.round(baseG * shade));
      data[px + 2] = Math.min(255, Math.round(baseB * shade));
      data[px + 3] = 225;
    }
  }

  rawCtx.putImageData(imageData, 0, 0);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return rawCanvas.toDataURL('image/png');

  outCtx.save();
  clipCanvasToBoundary(outCtx, width, height, grid, boundaryGeoJson);
  outCtx.drawImage(rawCanvas, 0, 0);
  outCtx.restore();
  return outCanvas.toDataURL('image/png');
}

export function renderLandUseDataUrl(
  grid: GridMetadata,
  landUseGrid: LandUseCode[],
  boundaryGeoJson?: GeoJsonFeatureCollection | null,
): string {
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = grid.cols;
  srcCanvas.height = grid.rows;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return '';

  const imageData = srcCtx.createImageData(grid.cols, grid.rows);
  const data = imageData.data;

  for (let i = 0; i < landUseGrid.length; i++) {
    const spec = LAND_USE_CATALOG[landUseGrid[i]] ?? LAND_USE_CATALOG.pasture_degraded;
    const [r, g, b] = hexToRgb(spec.color);
    const px = i * 4;
    data[px] = r;
    data[px + 1] = g;
    data[px + 2] = b;
    data[px + 3] = 175;
  }
  srcCtx.putImageData(imageData, 0, 0);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = 320;
  outCanvas.height = 320;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return srcCanvas.toDataURL('image/png');

  outCtx.save();
  clipCanvasToBoundary(outCtx, outCanvas.width, outCanvas.height, grid, boundaryGeoJson);
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(srcCanvas, 0, 0, outCanvas.width, outCanvas.height);
  outCtx.restore();
  return outCanvas.toDataURL('image/png');
}

export function getDepthBand(depthMeters: number): DepthLegendBand | null {
  if (depthMeters < 0.05) return null;
  for (const band of DEPTH_LEGEND_BANDS) {
    if (band.maxMeters === null) {
      if (depthMeters >= band.minMeters) return band;
    } else if (depthMeters >= band.minMeters && depthMeters < band.maxMeters) {
      return band;
    }
  }
  return DEPTH_LEGEND_BANDS[DEPTH_LEGEND_BANDS.length - 1];
}

export function unpackFrameDepthGrid(
  frame: SimulationFrameDto | null,
  cellCount: number,
): Float32Array {
  const grid = new Float32Array(cellCount);
  if (!frame) return grid;
  for (const cell of frame.cells) {
    if (cell.cellIndex >= 0 && cell.cellIndex < cellCount) {
      grid[cell.cellIndex] = cell.depthMm / 1000;
    }
  }
  return grid;
}

const FLOOD_COLOR_STOPS: Array<[number, [number, number, number]]> = [
  [0.0, [186, 230, 253]],
  [0.05, [125, 211, 252]],
  [0.25, [14, 165, 233]],
  [0.6, [29, 78, 216]],
  [1.2, [30, 27, 75]],
];

function bandIndexForDepth(depth: number): number {
  if (depth < 0.02) return 0;
  if (depth < 0.05) return 1;
  if (depth < 0.25) return 2;
  if (depth < 0.6) return 3;
  if (depth < 1.2) return 4;
  return 5;
}

export function drawInterpolatedFloodCanvas(
  canvas: HTMLCanvasElement,
  grid: GridMetadata,
  frameA: Float32Array | null,
  frameB: Float32Array | null,
  blendT: number,
  animationPhase: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);

  if (!frameA && !frameB) return;

  const cellCount = grid.rows * grid.cols;
  const blendedGrid = new Float32Array(cellCount);
  const t = Math.max(0, Math.min(1, blendT));

  let maxVal = 0;
  for (let i = 0; i < cellCount; i++) {
    const a = frameA ? frameA[i] : 0;
    const b = frameB ? frameB[i] : a;
    const v = a + (b - a) * t;
    blendedGrid[i] = v;
    if (v > maxVal) maxVal = v;
  }

  if (maxVal < 0.015) return;

  const sampledDepth = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const fy = y / (height - 1);
    for (let x = 0; x < width; x++) {
      const fx = x / (width - 1);
      sampledDepth[y * width + x] = sampleBilinear(
        blendedGrid,
        grid.rows,
        grid.cols,
        fx,
        fy,
      );
    }
  }

  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;
  const rippleShift = Math.floor(animationPhase * 12);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x;
      const depth = sampledDepth[idx];
      if (depth < 0.02) continue;

      const normDepth = Math.min(1.2, depth);
      let [r, g, b] = interpolateColor(FLOOD_COLOR_STOPS, normDepth);

      const band = bandIndexForDepth(depth);
      const alpha =
        depth < 0.05
          ? Math.round(((depth - 0.02) / 0.03) * 145)
          : Math.min(235, Math.round(175 + Math.min(1, depth / 0.9) * 58));

      const wave = Math.sin((y - animationPhase * 18) * 0.28 + x * 0.08) * 0.5 + 0.5;
      const shimmer = depth >= 0.05 ? wave * 14 : 0;
      r = Math.min(255, Math.round(r + shimmer));
      g = Math.min(255, Math.round(g + shimmer));
      b = Math.min(255, Math.round(b + shimmer * 0.6));

      if (band === 2) {
        if ((x + 2) % 7 === 0 && (y + 2) % 7 === 0) {
          r = Math.max(0, r - 48);
          g = Math.max(0, g - 38);
          b = Math.max(0, b - 24);
        }
      } else if (band === 3) {
        if (((x + y - rippleShift) % 8 + 8) % 8 === 0) {
          r = Math.min(255, r + 52);
          g = Math.min(255, g + 56);
          b = Math.min(255, b + 48);
        }
      } else if (band === 4) {
        const d1 = ((x + y - rippleShift) % 8 + 8) % 8 === 0;
        const d2 = ((x - y + rippleShift) % 8 + 8) % 8 === 0;
        if (d1 || d2) {
          r = Math.min(255, r + 68);
          g = Math.min(255, g + 74);
          b = Math.min(255, b + 60);
        }
      } else if (band === 5) {
        if (x % 5 === 0 || y % 5 === 0) {
          r = Math.min(255, r + 55);
          g = Math.min(255, g + 68);
          b = Math.min(255, b + 95);
        }
      }

      const rightBand = x < width - 1 ? bandIndexForDepth(sampledDepth[idx + 1]) : band;
      const downBand = y < height - 1 ? bandIndexForDepth(sampledDepth[idx + width]) : band;
      if (band >= 2 && (band !== rightBand || band !== downBand)) {
        r = Math.max(0, Math.round(r * 0.68));
        g = Math.max(0, Math.round(g * 0.72));
        b = Math.max(0, Math.round(b * 0.8));
      }

      const px = idx * 4;
      data[px] = r;
      data[px + 1] = g;
      data[px + 2] = b;
      data[px + 3] = alpha;
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export function drawDepthDifferenceCanvas(
  canvas: HTMLCanvasElement,
  grid: GridMetadata,
  baseA: Float32Array | null,
  baseB: Float32Array | null,
  restA: Float32Array | null,
  restB: Float32Array | null,
  blendT: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);

  if (!baseA || !restA) return;

  const cellCount = grid.rows * grid.cols;
  const diffGrid = new Float32Array(cellCount);
  const t = Math.max(0, Math.min(1, blendT));

  let maxAbsDiff = 0;
  for (let i = 0; i < cellCount; i++) {
    const bVal = baseA[i] + ((baseB ? baseB[i] : baseA[i]) - baseA[i]) * t;
    const rVal = restA[i] + ((restB ? restB[i] : restA[i]) - restA[i]) * t;
    const reduction = bVal - rVal;
    diffGrid[i] = reduction;
    const absD = Math.abs(reduction);
    if (absD > maxAbsDiff) maxAbsDiff = absD;
  }

  if (maxAbsDiff < 0.005) return;

  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;

  for (let y = 0; y < height; y++) {
    const fy = y / (height - 1);
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const fx = x / (width - 1);
      const reduction = sampleBilinear(diffGrid, grid.rows, grid.cols, fx, fy);
      if (Math.abs(reduction) < 0.008) continue;

      const intensity = Math.min(1, Math.abs(reduction) / 0.25);
      const px = (rowOffset + x) * 4;

      if (reduction > 0) {
        data[px] = Math.round(52 - intensity * 30);
        data[px + 1] = Math.round(211 - intensity * 48);
        data[px + 2] = Math.round(153 - intensity * 55);
        data[px + 3] = Math.round(95 + intensity * 135);
      } else {
        data[px] = 245;
        data[px + 1] = 158;
        data[px + 2] = 11;
        data[px + 3] = Math.round(70 + intensity * 110);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export function locateCellAtLngLat(
  lng: number,
  lat: number,
  grid: GridMetadata,
): number | null {
  const [minLng, minLat, maxLng, maxLat] = grid.bbox;
  if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) {
    return null;
  }
  const col = Math.min(
    grid.cols - 1,
    Math.max(0, Math.floor(((lng - minLng) / (maxLng - minLng)) * grid.cols)),
  );
  const row = Math.min(
    grid.rows - 1,
    Math.max(0, Math.floor(((maxLat - lat) / (maxLat - minLat)) * grid.rows)),
  );
  return row * grid.cols + col;
}

export function summarizeLandUseComposition(
  landUseGrid: LandUseCode[],
): Array<{ code: LandUseCode; label: string; color: string; curveNumber: number; percent: number }> {
  const counts = new Map<LandUseCode, number>();
  for (const code of landUseGrid) {
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const total = Math.max(1, landUseGrid.length);
  return Array.from(counts.entries())
    .map(([code, count]) => {
      const spec = LAND_USE_CATALOG[code] ?? LAND_USE_CATALOG.pasture_degraded;
      return {
        code,
        label: spec.label,
        color: spec.color,
        curveNumber: spec.curveNumber,
        percent: (count / total) * 100,
      };
    })
    .sort((a, b) => b.percent - a.percent);
}
