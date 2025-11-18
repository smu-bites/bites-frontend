/**
 * Utility to load surface data from a CSV in public/ (default: data.csv).
 * Expects headers: lat, lon, fishing_hours (configurable).
 * Uses PapaParse in worker mode to avoid blocking the UI.
 *
 * Returns normalized numeric points as [lon, lat, value] and basic stats.
 */

import Papa from 'papaparse';

/**
 * @typedef {Object} LoadSurfaceOptions
 * @property {string} [url] - CSV URL. Defaults to `${process.env.PUBLIC_URL}/data.csv`.
 * @property {string} [latKey] - Latitude column name. Default 'lat'.
 * @property {string} [lonKey] - Longitude column name. Default 'lon'.
 * @property {string} [valueKey] - Value column name. Default 'fishing_hours'.
 * @property {(row: Record<string, any>) => boolean} [rowFilter] - Optional predicate to include a row.
 */

/**
 * Load surface points from CSV as [lon, lat, value] triples.
 * Skips rows with missing/invalid numbers.
 *
 * @param {LoadSurfaceOptions} [options]
 * @returns {Promise<{ points: Array<[number, number, number]>, stats: { count: number, skipped: number, min: number, max: number }, fields: { latKey: string, lonKey: string, valueKey: string } }>} 
 */
export function loadSurfaceData(options = {}) {
  const {
    url = `${process.env.PUBLIC_URL || ''}/data.csv`,
    latKey = 'lat',
    lonKey = 'lon',
    valueKey = 'fishing_hours',
    rowFilter,
  } = options;

  return (async () => {
    /** @type {Array<[number, number, number]>} */
    const points = [];
    let skipped = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;

    // Build absolute URL to avoid invalid worker-relative resolution
    const absUrl = url.startsWith('http') ? url : new URL(url.replace(/^\//, ''), window.location.origin).href;
    const res = await fetch(absUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Failed to fetch CSV: ${res.status} ${res.statusText}`);
    const csvText = await res.text();

    const parsed = Papa.parse(csvText, {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
    });
    if (parsed.errors && parsed.errors.length) {
      // eslint-disable-next-line no-console
      console.warn('CSV parse warnings:', parsed.errors);
    }
    for (const row of parsed.data) {
      try {
        if (rowFilter && !rowFilter(row)) continue;
        const latRaw = row[latKey];
        const lonRaw = row[lonKey];
        const valRaw = row[valueKey];

        const lat = typeof latRaw === 'number' ? latRaw : parseFloat(latRaw);
        const lon = typeof lonRaw === 'number' ? lonRaw : parseFloat(lonRaw);
        const value = typeof valRaw === 'number' ? valRaw : parseFloat(valRaw);

        if (!isFinite(lat) || !isFinite(lon) || !isFinite(value)) {
          skipped++;
          continue;
        }

        // Normalize lon to [-180, 180] if it looks out of range
        const lonNorm = lon > 180 || lon < -180 ? ((lon + 180) % 360 + 360) % 360 - 180 : lon;

        points.push([lonNorm, lat, value]);
        if (value < min) min = value;
        if (value > max) max = value;
      } catch (_) {
        skipped++;
      }
    }

    return {
      points,
      stats: {
        count: points.length,
        skipped,
        min: points.length ? min : NaN,
        max: points.length ? max : NaN,
      },
      fields: { latKey, lonKey, valueKey },
    };
  })();
}

/**
 * Convenience helper that returns separate typed arrays for lon, lat, value.
 * @param {LoadSurfaceOptions} [options]
 * @returns {Promise<{ lon: Float32Array, lat: Float32Array, value: Float32Array, stats: { count: number, skipped: number, min: number, max: number } }>} 
 */
export async function loadSurfaceDataColumns(options = {}) {
  const { points, stats } = await loadSurfaceData(options);
  const n = points.length;
  const lon = new Float32Array(n);
  const lat = new Float32Array(n);
  const value = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = points[i];
    lon[i] = p[0];
    lat[i] = p[1];
    value[i] = p[2];
  }
  return { lon, lat, value, stats };
}

export default loadSurfaceData;
