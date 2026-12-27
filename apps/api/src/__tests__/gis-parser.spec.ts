import { describe, expect, it } from 'vitest';
import {
  estimateGeodesicAreaHectares,
  findCellsInsideGeometry,
  normalizeToMultiPolygon,
  parseLandUseImport,
  parseReliefImport,
  parseRiversGeoJson,
} from '../gis/gis-parser.js';

describe('GIS import parsers and spatial utilities', () => {
  it('parses ESRI ASCII Grid (.asc) relief files into grid metadata and elevation array', () => {
    const asc = [
      'ncols 3',
      'nrows 2',
      'xllcorner -46.65',
      'yllcorner -23.56',
      'cellsize 0.001',
      'NODATA_value -9999',
      '710 708 711',
      '705 -9999 706',
    ].join('\n');

    const result = parseReliefImport(asc, 'bacia.asc');
    expect(result.grid.rows).toBe(2);
    expect(result.grid.cols).toBe(3);
    expect(result.grid.cellSizeMeters).toBeGreaterThan(90);
    expect(result.elevationMeters).toHaveLength(6);
    expect(result.elevationMeters[4]).toBeCloseTo(708, 4);
    expect(result.boundaryGeoJson.features).toHaveLength(1);
  });

  it('parses structured JSON relief files and validates dimensions', () => {
    const json = JSON.stringify({
      grid: {
        rows: 2,
        cols: 2,
        cellSizeMeters: 30,
        bbox: [-46.65, -23.56, -46.649, -23.559],
      },
      elevationMeters: [720, 718, 715, 712],
    });

    const result = parseReliefImport(json, 'relevo.json');
    expect(result.grid.rows).toBe(2);
    expect(result.elevationMeters).toEqual([720, 718, 715, 712]);

    expect(() =>
      parseReliefImport(
        JSON.stringify({
          grid: { rows: 2, cols: 2, cellSizeMeters: 30, bbox: [0, 0, 1, 1] },
          elevationMeters: [100],
        }),
        'bad.json',
      ),
    ).toThrow(/exatamente 4/);
  });

  it('validates GeoJSON FeatureCollection for rivers', () => {
    const geoJson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'Rio Teste' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [-46.648, -23.552],
              [-46.648, -23.56],
            ],
          },
        },
      ],
    });

    const parsed = parseRiversGeoJson(geoJson);
    expect(parsed.features).toHaveLength(1);

    expect(() =>
      parseRiversGeoJson(JSON.stringify({ type: 'FeatureCollection', features: [] })),
    ).toThrow(/Nenhuma geometria LineString/);
  });

  it('rasterizes GeoJSON land use polygons onto the watershed grid', () => {
    const grid = {
      rows: 4,
      cols: 4,
      cellSizeMeters: 30,
      bbox: [-46.65, -23.56, -46.646, -23.556] as [number, number, number, number],
    };

    const landUseGeoJson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { landUse: 'native_forest' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-46.65, -23.558],
                [-46.646, -23.558],
                [-46.646, -23.556],
                [-46.65, -23.556],
                [-46.65, -23.558],
              ],
            ],
          },
        },
      ],
    });

    const result = parseLandUseImport(landUseGeoJson, grid);
    expect(result.landUseGrid).toHaveLength(16);
    expect(result.landUseGrid.slice(0, 8).every((c) => c === 'native_forest')).toBe(true);
    expect(result.landUseGrid.slice(8).every((c) => c === 'pasture_degraded')).toBe(true);
  });

  it('normalizes restoration polygons, finds intersected cells, and estimates geodesic hectares', () => {
    const grid = {
      rows: 10,
      cols: 10,
      cellSizeMeters: 30,
      bbox: [-46.65, -23.56, -46.647, -23.557] as [number, number, number, number],
    };

    const polygon = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [-46.649, -23.559],
          [-46.648, -23.559],
          [-46.648, -23.558],
          [-46.649, -23.558],
          [-46.649, -23.559],
        ],
      ],
    };

    const normalized = normalizeToMultiPolygon(polygon);
    expect(normalized.type).toBe('MultiPolygon');

    const cells = findCellsInsideGeometry(normalized, grid);
    expect(cells.length).toBeGreaterThan(0);

    const hectares = estimateGeodesicAreaHectares(normalized);
    expect(hectares).toBeGreaterThan(0.8);
    expect(hectares).toBeLessThan(1.4);
  });
});
