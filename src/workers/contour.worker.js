// IDW interpolation + contours using d3-contour with typed messages
// Messages:
//  { type: 'build', points, bounds, gridSize|cols, rows?, k, power, thresholds } -> { type: 'build:result', grid, contours }
//  { type: 'sample', lon, lat, k?, power? } -> { type: 'sample:result', value }

import { contours as d3contours } from 'd3-contour';
import KDTree from 'static-kdtree';

const STATE = {
  points: /** @type {Array<[number,number,number]>} */ ([]),
  bounds: /** @type {[number,number,number,number] | null} */ (null),
  cols: 0,
  rows: 0,
  k: 4,
  power: 2,
  grid: /** @type {Float32Array | null} */ (null),
  kdtree: null,
};

function idwAt(lon, lat, k = STATE.k, power = STATE.power) {
  if (!STATE.kdtree) return NaN;
  // Find k nearest neighbors using KDTree
  const idxs = STATE.kdtree.knn([lon, lat], k);
  let num = 0, den = 0;
  const halfP = power / 2;
  for (let i = 0; i < idxs.length; i++) {
    const pt = STATE.points[idxs[i]];
    const dx = lon - pt[0];
    const dy = lat - pt[1];
    const d2 = dx * dx + dy * dy;
    const v = pt[2];
    if (d2 === 0) return v;
    const w = 1 / Math.pow(d2 + 1e-12, halfP);
    num += w * v;
    den += w;
  }
  return num / den;
}

function buildGrid(points, bounds, cols, rows, k, power) {
  const [minX, minY, maxX, maxY] = bounds;
  const data = new Float32Array(cols * rows);
  let completed = 0;
  const total = cols * rows;
  // Parallelize grid calculation if large
  const numWorkers = (cols * rows > 200000) ? 4 : 1;
  if (numWorkers > 1 && typeof WorkerGlobalScope !== 'undefined') {
    // Simple chunking: split rows
    const chunkSize = Math.ceil(rows / numWorkers);
    const promises = [];
    for (let w = 0; w < numWorkers; w++) {
      const startY = w * chunkSize;
      const endY = Math.min(rows, (w + 1) * chunkSize);
      promises.push(new Promise((resolve) => {
        setTimeout(() => {
          for (let y = startY; y < endY; y++) {
            const lat = minY + (y / Math.max(1, rows - 1)) * (maxY - minY);
            for (let x = 0; x < cols; x++) {
              const lon = minX + (x / Math.max(1, cols - 1)) * (maxX - minX);
              const v = idwAt(lon, lat, k, power);
              data[y * cols + x] = v;
              completed++;
            }
            if (y % 32 === 0) {
              self.postMessage({ type: 'progress', completed, total });
            }
          }
          self.postMessage({ type: 'progress', completed, total });
          resolve();
        }, 0);
      }));
    }
    return Promise.all(promises).then(() => data);
  } else {
    for (let y = 0; y < rows; y++) {
      const lat = minY + (y / Math.max(1, rows - 1)) * (maxY - minY);
      for (let x = 0; x < cols; x++) {
        const lon = minX + (x / Math.max(1, cols - 1)) * (maxX - minX);
        const v = idwAt(lon, lat, k, power);
        data[y * cols + x] = v;
        completed++;
      }
      if (y % 32 === 0) {
        self.postMessage({ type: 'progress', completed, total });
      }
    }
    self.postMessage({ type: 'progress', completed, total });
    return data;
  }
}

function toFeatureCollection(arr) {
  return {
    type: 'FeatureCollection',
    features: arr.map(c => ({
      type: 'Feature',
      properties: { value: c.value },
      geometry: { type: c.type, coordinates: c.coordinates },
    })),
  };
}

self.onmessage = async (e) => {
  const msg = e.data || {};
  try {
    if (msg.type === 'sample') {
      const v = idwAt(msg.lon, msg.lat, msg.k ?? STATE.k, msg.power ?? STATE.power);
      self.postMessage({ type: 'sample:result', value: v });
      return;
    }

    // Build grid + contours
    const points = msg.points;
    const bounds = msg.bounds;
    let cols = msg.cols || msg.gridSize || 128;
    let rows = msg.rows || msg.gridSize || cols;
    // If points are provided, set cols/rows to 4x the data dimensions
    if (points && points.length > 1) {
      // Try to infer data dimensions from unique lats/lons
      const lats = Array.from(new Set(points.map(p => p[1])));
      const lons = Array.from(new Set(points.map(p => p[0])));
      cols = lons.length * 6;
      rows = lats.length * 6;
    }
    const k = msg.k || 4;
    const power = msg.power || 1;
    const thresholds = (msg.thresholds || []).slice().sort((a, b) => a - b);

    if (!points || !points.length || !bounds) {
      self.postMessage({ error: 'Missing points or bounds' });
      return;
    }

    STATE.points = points;
    STATE.bounds = bounds;
    STATE.cols = cols;
    STATE.rows = rows;
    STATE.k = k;
    STATE.power = power;
    // Build KDTree for fast k-NN
    STATE.kdtree = new KDTree(points.map(p => [p[0], p[1]]));

    let grid = await buildGrid(points, bounds, cols, rows, k, power);
    STATE.grid = grid;

    const contourGen = d3contours().size([cols, rows]).thresholds(thresholds);
    // d3-contour expects a standard array, not a typed array for some runtimes
    const cts = contourGen(Array.from(grid));

    self.postMessage({
      type: 'build:result',
      grid: { data: grid, cols, rows, bounds },
      contours: toFeatureCollection(cts),
    }, [grid.buffer]);
  } catch (err) {
    self.postMessage({ error: err?.message || String(err) });
  }
};
