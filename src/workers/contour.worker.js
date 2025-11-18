// IDW interpolation + contours using d3-contour with typed messages
// Messages:
//  { type: 'build', points, bounds, gridSize|cols, rows?, k, power, thresholds } -> { type: 'build:result', grid, contours }
//  { type: 'sample', lon, lat, k?, power? } -> { type: 'sample:result', value }

import { contours as d3contours } from 'd3-contour';
import KDTree from 'static-kdtree';
import * as turf from '@turf/turf';

const STATE = {
  points: /** @type {Array<[number,number,number]>} */ ([]),
  bounds: /** @type {[number,number,number,number] | null} */ (null),
  cols: 0,
  rows: 0,
  k: 4,
  power: 2,
  grid: /** @type {Float32Array | null} */ (null),
  kdtree: null,
  landFeaturesWithBbox: null,
};

function idwAt(lon, lat, k = STATE.k, power = STATE.power) {
  if (!STATE.kdtree) return NaN;
  // Find k nearest neighbors using KDTree
  const idxs = STATE.kdtree.knn([lon, lat], k);
  
  // Angular gap check: if the point is outside the convex hull of neighbors (large angular gap),
  // it's likely an extrapolation over land or open sea.
  const angles = [];
  const sectors = new Uint8Array(8); // Track presence in 8 sectors (45 deg each)
  
  for (let i = 0; i < idxs.length; i++) {
    const pt = STATE.points[idxs[i]];
    const angle = Math.atan2(pt[1] - lat, pt[0] - lon);
    angles.push(angle);
    
    // Map angle (-PI to PI) to sector 0-7
    // (angle + PI) / (2PI) * 8
    const normalized = (angle + Math.PI) / (2 * Math.PI);
    const sector = Math.floor(normalized * 8) % 8;
    sectors[sector] = 1;
  }
  
  // Check 1: Directional Diversity (Imbalance check)
  // Require data in at least 5 distinct octants to avoid "bridging" narrow land
  // or interpolating between just two clusters (e.g. left/right of a peninsula tip).
  let occupiedSectors = 0;
  for(let i=0; i<8; i++) occupiedSectors += sectors[i];
  if (occupiedSectors < 5) return 0;

  angles.sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 0; i < angles.length; i++) {
    const diff = (angles[(i + 1) % angles.length] - angles[i] + 2 * Math.PI) % (2 * Math.PI);
    if (diff > maxGap) maxGap = diff;
  }
  
  // If max gap > ~180 degrees (PI), we are outside the hull.
  // Using slightly less than PI (e.g. 2.5 radians ~ 143 deg) helps trim edges tighter.
  if (maxGap > 2.5) return 0;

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

function isPointOverLand(lon, lat, landFeatures) {
  if (!landFeatures) return false;
  
  // Optimization: check bbox first
  const pt = { type: 'Point', coordinates: [lon, lat] };
  
  for (const lf of landFeatures) {
    if (lon >= lf.bbox[0] && lon <= lf.bbox[2] && 
        lat >= lf.bbox[1] && lat <= lf.bbox[3]) {
        if (turf.booleanPointInPolygon(pt, lf.feature)) return true;
    }
  }
  return false;
}

function buildGrid(points, bounds, cols, rows, k, power) {
  const [minX, minY, maxX, maxY] = bounds;

  // Pre-filter land features that overlap with the grid bounds
  const relevantLandFeatures = STATE.landFeaturesWithBbox 
    ? STATE.landFeaturesWithBbox.filter(lf => 
        !(lf.bbox[2] < minX || lf.bbox[0] > maxX || lf.bbox[3] < minY || lf.bbox[1] > maxY)
      )
    : null;

  const data = new Float32Array(cols * rows);
  let completed = 0;
  const total = cols * rows;
  // Parallelize grid calculation if large
  const numWorkers = (cols * rows > 20000) ? 8 : 1;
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
              
              // Explicitly mask land pixels - SKIPPED for performance
              /*
              if (isPointOverLand(lon, lat, relevantLandFeatures)) {
                data[y * cols + x] = NaN;
                completed++;
                continue;
              }
              */

              const v = idwAt(lon, lat, k, power);
              data[y * cols + x] = v;
              completed++;
            }
            if (y % 32 === 0) {
              self.postMessage({ type: 'progress', completed, total, text: `Interpolating... ${Math.round((completed/total)*100)}%` });
            }
          }
          self.postMessage({ type: 'progress', completed, total, text: 'Interpolating... 100%' });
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
        
        // Explicitly mask land pixels - SKIPPED for performance
        /*
        if (isPointOverLand(lon, lat, relevantLandFeatures)) {
          data[y * cols + x] = NaN;
          completed++;
          continue;
        }
        */

        const v = idwAt(lon, lat, k, power);
        data[y * cols + x] = v;
        completed++;
      }
      if (y % 32 === 0) {
        self.postMessage({ type: 'progress', completed, total, text: `Interpolating... ${Math.round((completed/total)*100)}%` });
      }
    }
    self.postMessage({ type: 'progress', completed, total, text: 'Interpolating... 100%' });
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

// Helper to convert grid coordinates to lat/lon
function gridToLatLng(x, y, bounds, cols, rows) {
  const [minX, minY, maxX, maxY] = bounds;
  const lon = minX + (x / Math.max(1, cols - 1)) * (maxX - minX);
  const lat = minY + (y / Math.max(1, rows - 1)) * (maxY - minY);
  return [lon, lat]; // turf uses [lon, lat]
}

// Optimized isOverLand check - REMOVED (logic moved to isPointOverLand)

function filterContours(cts, bounds, cols, rows) {
  // cts is array of { type: "MultiPolygon", value: number, coordinates: [ [ [x,y]... ], ... ] }
  // coordinates is array of Polygons. Each Polygon is array of Rings.
  
  // Count total polygons for progress
  let totalPolys = 0;
  for (const c of cts) {
    totalPolys += c.coordinates.length;
  }
  let processed = 0;

  return cts.map(c => {
    const filteredPolys = c.coordinates.filter(polyCoords => {
      processed++;
      if (processed % 20 === 0) {
        self.postMessage({ 
          type: 'progress', 
          completed: processed, 
          total: totalPolys, 
          text: `Masking land... ${Math.round((processed/totalPolys)*100)}%` 
        });
      }
      // polyCoords is [ring1, ring2...]
      // return !isOverLand(polyCoords, bounds, cols, rows);
      return true; // Skip filtering
    });
    
    return {
      type: 'MultiPolygon',
      value: c.value,
      coordinates: filteredPolys
    };
  });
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
    // If points are provided, set cols/rows to a multiple of the data dimensions
    // Higher multiplier = smoother contours but slower generation
    if (points && points.length > 1) {
      // Try to infer data dimensions from unique lats/lons
      const lats = Array.from(new Set(points.map(p => p[1])));
      const lons = Array.from(new Set(points.map(p => p[0])));
      cols = lons.length * 10;
      rows = lats.length * 10;
    }
    const k = msg.k || 4;
    const power = msg.power || 1;
    const thresholds = (msg.thresholds || []).slice().sort((a, b) => a - b);

    if (!points || !points.length || !bounds) {
      self.postMessage({ error: 'Missing points or bounds' });
      return;
    }

    // Initialize land data if provided
    if (msg.landGeoJson && !STATE.landFeaturesWithBbox) {
      STATE.landFeaturesWithBbox = msg.landGeoJson.features
        .filter(f => f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon')
        .map(f => ({
          feature: f,
          bbox: turf.bbox(f)
        }));
    }

    // Pre-process points: if a point is over land, force its value to 0.
    // This helps the interpolation "fade out" at the coast.
    let filteredPoints = points;
    if (STATE.landFeaturesWithBbox && points && points.length > 0) {
      filteredPoints = points.map(p => {
        if (isPointOverLand(p[0], p[1], STATE.landFeaturesWithBbox)) {
          return [p[0], p[1], 0]; // Force 0 value
        }
        return p;
      });
    }

    /*
    if (STATE.landFeaturesWithBbox && points && points.length > 0) {
      filteredPoints = points.filter(p => {
        const pt = turf.point([p[0], p[1]]);
        // Check if point is inside any land feature
        // Optimization: check bbox first
        const candidates = STATE.landFeaturesWithBbox.filter(lf => 
          p[0] >= lf.bbox[0] && p[0] <= lf.bbox[2] && 
          p[1] >= lf.bbox[1] && p[1] <= lf.bbox[3]
        );
        
        for (const {feature} of candidates) {
          if (turf.booleanPointInPolygon(pt, feature)) return false; // Point is on land, remove it
        }
        return true;
      });
    }
    */

    if (!filteredPoints || !filteredPoints.length) {
      self.postMessage({ error: 'No valid points remaining after filtering' });
      return;
    }

    STATE.points = filteredPoints;
    STATE.bounds = bounds;
    STATE.cols = cols;
    STATE.rows = rows;
    STATE.k = k;
    STATE.power = power;
    // Build KDTree for fast k-NN
    STATE.kdtree = new KDTree(filteredPoints.map(p => [p[0], p[1]]));

    let grid = await buildGrid(filteredPoints, bounds, cols, rows, k, power);
    STATE.grid = grid;

    const contourGen = d3contours().size([cols, rows]).thresholds(thresholds);
    // d3-contour expects a standard array, not a typed array for some runtimes
    const cts = contourGen(Array.from(grid));

    // Filter contours over land - SKIPPED as per request
    // const filteredCts = filterContours(cts, bounds, cols, rows);

    self.postMessage({
      type: 'build:result',
      grid: { data: grid, cols, rows, bounds },
      contours: toFeatureCollection(cts),
    }, [grid.buffer]);
  } catch (err) {
    self.postMessage({ error: err?.message || String(err) });
  }
};
