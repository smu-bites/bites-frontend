import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-control-geocoder';
import 'leaflet-control-geocoder/dist/Control.Geocoder.css';
import Papa from 'papaparse';
import { loadSurfaceData } from '../utils/loadSurfaceData';
import * as turf from '@turf/turf';

import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Fix Leaflet's default icon paths
delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow
});

const FishingZoneMap = () => {
  // Loading bar state
  const [loadingProgress, setLoadingProgress] = useState({ completed: 0, total: 0, active: false });
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const [userLocation, setUserLocation] = useState(null);
  const [satelliteLayer, setSatelliteLayer] = useState(null);
  const [mlData, setMlData] = useState([]);
  const contourLayerRef = useRef(null);
  const workerRef = useRef(null);
  const legendControlRef = useRef(null);
  const gridRef = useRef(null); // latest interpolated grid for sampling
  const staticBoundsRef = useRef(null); // fixed bounds computed once from data
  const rawPointsLayerRef = useRef(null); // layer for raw data dots
  const pointsRendererRef = useRef(null); // canvas renderer for many points
  const redPinRef = useRef(null); // single red 'navigate' pin
  const [useModelPredictions, setUseModelPredictions] = useState(true); // toggle between model API and data.csv
  const [navigateCoord, setNavigateCoord] = useState(null);
  const navigateOverlayRef = useRef(null);
  const navigateArrowRef = useRef(null);
  const [landGeoJson, setLandGeoJson] = useState(null); // land mask for filtering contours

  // Load land mask GeoJSON once
  useEffect(() => {
    fetch('/land.geo.json')
      .then(res => res.json())
      .then(geojson => {
        console.log('Loaded land mask with', geojson.features.length, 'features');
        setLandGeoJson(geojson);
      })
      .catch(err => console.error('Failed to load land.geo.json:', err));
  }, []);

  // Update overlay (coordinate display and offscreen arrow) whenever navigateCoord or map moves
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Ensure overlay elements exist
    let overlay = navigateOverlayRef.current;
    let arrow = navigateArrowRef.current;
    const container = mapRef.current;
    if (!container) return;

    if (!overlay) {
      overlay = document.createElement('div');
      overlay.style.position = 'absolute';
      // place bottom-center of the map container
      overlay.style.left = '50%';
      overlay.style.bottom = '18px';
      overlay.style.transform = 'translateX(-50%)';
      overlay.style.zIndex = 10000;
      overlay.style.background = 'rgba(255,255,255,0.95)';
      overlay.style.padding = '8px 10px';
      overlay.style.borderRadius = '6px';
      overlay.style.boxShadow = '0 2px 6px rgba(0,0,0,0.15)';
      overlay.style.fontSize = '13px';
      overlay.style.display = 'none';
      overlay.style.maxWidth = '90%';
      overlay.style.boxSizing = 'border-box';
      overlay.style.pointerEvents = 'auto';
      container.appendChild(overlay);
      navigateOverlayRef.current = overlay;
    }

    if (!arrow) {
      arrow = document.createElement('div');
      arrow.style.position = 'absolute';
      arrow.style.width = '36px';
      arrow.style.height = '36px';
      arrow.style.zIndex = 10001;
      arrow.style.display = 'none';
      // center transform origin for rotation
      arrow.style.transformOrigin = '18px 18px';
      // create inner svg arrow
      arrow.innerHTML = `
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 2 L19 21 L12 17 L5 21 Z" fill="#e74c3c" stroke="#cc0000" stroke-width="0.5"/>
        </svg>
      `;
      container.appendChild(arrow);
      navigateArrowRef.current = arrow;
    }

    const updateOverlay = () => {
      const coord = navigateCoord;
      if (!coord) {
        overlay.style.display = 'none';
        arrow.style.display = 'none';
        return;
      }

      // show overlay with lat/lng and distance
      const lat = coord.lat.toFixed ? coord.lat.toFixed(5) : coord.lat;
      const lng = coord.lng.toFixed ? coord.lng.toFixed(5) : coord.lng;
      // Prefer distance from detected user location when available
      const refCenter = userLocation && userLocation.lat != null && userLocation.lng != null
        ? { lat: userLocation.lat, lng: userLocation.lng }
        : map.getCenter();
      const distanceMeters = map.distance([refCenter.lat, refCenter.lng], [coord.lat, coord.lng]);
      const km = distanceMeters >= 1000 ? (distanceMeters / 1000).toFixed(2) + ' km' : Math.round(distanceMeters) + ' m';

      overlay.innerHTML = `
        <div style="font-weight:600;margin-bottom:6px;">Navigating to</div>
        <div style="line-height:1.1">${lat}, ${lng}</div>
        <div style="margin-top:6px;color:#666;font-size:12px">${km} • <button id=\"nav-clear-btn\" style=\"margin-left:6px;padding:4px 6px;border-radius:4px;border:1px solid #ddd;background:#fff;cursor:pointer;\">Clear</button></div>
      `;
      overlay.style.display = 'block';

      // Clear button handler
      const clearBtn = document.getElementById('nav-clear-btn');
      if (clearBtn) {
        clearBtn.onclick = () => {
          setNavigateCoord(null);
          if (redPinRef.current) {
            try { redPinRef.current.remove(); } catch (e) { /* ignore */ }
            redPinRef.current = null;
          }
        };
      }

      // compute container pixel for target
      const targetPoint = map.latLngToContainerPoint([coord.lat, coord.lng]);
      const width = container.clientWidth;
      const height = container.clientHeight;

      // on-screen if within [0,width] x [0,height]
      if (targetPoint.x >= 0 && targetPoint.x <= width && targetPoint.y >= 0 && targetPoint.y <= height) {
        // hide arrow
        arrow.style.display = 'none';
      } else {
        // compute intersection point at rectangle edge from center towards targetPoint
        const cx = width / 2;
        const cy = height / 2;
        const vx = targetPoint.x - cx;
        const vy = targetPoint.y - cy;

        // If vector is zero, just hide
        if (Math.abs(vx) < 1e-6 && Math.abs(vy) < 1e-6) {
          arrow.style.display = 'none';
          return;
        }

        const left = 0, right = width, top = 0, bottom = height;
        const tCandidates = [];
        if (vx > 0) tCandidates.push((right - cx) / vx);
        if (vx < 0) tCandidates.push((left - cx) / vx);
        if (vy > 0) tCandidates.push((bottom - cy) / vy);
        if (vy < 0) tCandidates.push((top - cy) / vy);
        const t = Math.min(...tCandidates.filter(v => v > 0));
        const ix = cx + vx * t;
        const iy = cy + vy * t;

        // padding so arrow is slightly inside edge
        const pad = 18;
        const ax = Math.max(pad, Math.min(width - pad, ix));
        const ay = Math.max(pad, Math.min(height - pad, iy));

        arrow.style.left = `${ax - 18}px`;
        arrow.style.top = `${ay - 18}px`;
        arrow.style.display = 'block';

        // rotation: angle from arrow pointing up (0deg) to vector
        const angle = Math.atan2( (targetPoint.y - cy), (targetPoint.x - cx) );
        // convert to degrees and rotate so the arrow points outward from center
        const deg = angle * 180 / Math.PI + 90; // svg arrow points up, so +90
        arrow.style.transform = `rotate(${deg}deg)`;

        // clicking arrow recenters/pans map to the coordinate
        arrow.onclick = () => {
          try { map.panTo([coord.lat, coord.lng]); } catch (e) { /* ignore */ }
        };
      }
    };

    // initial update
    updateOverlay();

    // update when map moves
    const onMove = () => updateOverlay();
    map.on('move resize zoom', onMove);

    return () => {
      map.off('move resize zoom', onMove);
      // remove overlay elements
      try {
        if (navigateOverlayRef.current) {
          navigateOverlayRef.current.remove();
          navigateOverlayRef.current = null;
        }
        if (navigateArrowRef.current) {
          navigateArrowRef.current.remove();
          navigateArrowRef.current = null;
        }
      } catch (e) { /* ignore */ }
    };
  }, [navigateCoord, userLocation]);

  // Load CSV once
  useEffect(() => {
    Papa.parse('/predictions.csv', { // put predictions.csv inside public/ folder
      header: true,
      download: true,
      complete: (result) => {
        console.log('Parsed ML Data:', result.data);
        setMlData(result.data);
      }
    });
  }, []);

  // Initialize map
  useEffect(() => {
    const map = L.map(mapRef.current, {
      zoomControl: false, // disable default top-left controls
      preferCanvas: true, // better performance for many vectors
    }).setView([12.8797, 121.7740], 10);

  // keep a stable reference to the map for async callbacks
  mapInstanceRef.current = map;

    // Shared canvas renderer for point dots
    pointsRendererRef.current = L.canvas({ padding: 0.2 });

    L.control.zoom({ position: 'topright' }).addTo(map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    // Add search control to top-left
    L.Control.geocoder({
      defaultMarkGeocode: true,
      position: 'topleft'
    }).addTo(map);

    // Add custom report button as a Leaflet control
    const ReportControl = L.Control.extend({
      onAdd: function() {
        const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control leaflet-control-custom');
        container.style.backgroundColor = 'white';
        container.style.width = '28px';
        container.style.height = '28px';
        container.style.display = 'flex';
        container.style.alignItems = 'center';
        container.style.justifyContent = 'center';
        container.style.fontWeight = 'bolder';
        container.innerText = '⚠️';

        container.onclick = () => {
          // Dispatch a custom event to signal report button clicked
          window.dispatchEvent(new CustomEvent('navigateToReport'));
        };

        return container;
      }
    });

    // Position it top right, but below zoom controls (~40px down)
    const reportControl = new ReportControl({ position: 'topright' });
    reportControl.addTo(map);

    // Manually shift the report button down to be under zoom controls
    // Zoom controls default height is about 34px + 6px margin
    const reportButton = document.querySelector('.leaflet-control-custom');
    if (reportButton) {
      reportButton.style.marginTop = '42px';  // pushes it below zoom controls
    }

    // Add data source toggle control (below report button)
    const ToggleControl = L.Control.extend({
      onAdd: function() {
        const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control leaflet-control-toggle');
        container.style.backgroundColor = 'white';
        container.style.padding = '6px 10px';
        container.style.fontSize = '12px';
        container.style.fontWeight = '500';
        container.style.cursor = 'pointer';
        container.style.userSelect = 'none';
        container.style.whiteSpace = 'nowrap';
        container.innerText = '🔄 Model';

        container.onclick = () => {
          setUseModelPredictions(prev => {
            const newVal = !prev;
            container.innerText = newVal ? '🔄 Model' : '🔄 CSV';
            return newVal;
          });
        };

        return container;
      }
    });

    const toggleControl = new ToggleControl({ position: 'topright' });
    toggleControl.addTo(map);

    // Shift toggle button down to be below report button (~42px + 28px + 6px spacing)
    const toggleButton = document.querySelector('.leaflet-control-toggle');
    if (toggleButton) {
      toggleButton.style.marginTop = '76px';
    }

    // Base map layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    // Satellite data layer (placeholder)
    const satelliteLayer = L.layerGroup().addTo(map);
    setSatelliteLayer(satelliteLayer);

  // Get user location
    navigator.geolocation.getCurrentPosition(
      position => {
        const { latitude, longitude } = position.coords;
        setUserLocation({ lat: latitude, lng: longitude });

        const mapNow = mapInstanceRef.current;
        if (!mapNow) return; // map may have been cleaned up
        mapNow.setView([latitude, longitude], 12);
        
        // Add user marker
        L.marker([latitude, longitude])
          .addTo(mapNow)
          .bindPopup('Your Location');
      },
      error => console.error('Geolocation error:', error)
    );

    // Show exact IDW value via worker sampling for consistency with contours
  const clickHandler = async (e) => {
      const { lat, lng } = e.latlng;
    // unique id for the navigate button so we can attach an event listener
    const btnId = `navigate-btn-${Date.now()}`;

    let content = '<div style="text-align:center;">Loading...</div>';
      
      // Show loading popup immediately
      const popup = L.popup().setLatLng(e.latlng).setContent(content).openOn(map);
      
      try {
        // Fetch fishing hours and weather in parallel
        const [fishingHoursPromise, weatherPromise] = [
          (async () => {
            if (!workerRef.current) {
              workerRef.current = new Worker(new URL('../workers/contour.worker.js', import.meta.url), { type: 'module' });
            }
            const worker = workerRef.current;
            return new Promise((resolve, reject) => {
              const onMsg = (msg) => {
                const d = msg.data;
                if (d?.type === 'sample:result') {
                  worker.removeEventListener('message', onMsg);
                  resolve(d.value);
                } else if (d?.error) {
                  worker.removeEventListener('message', onMsg);
                  reject(new Error(d.error));
                }
              };
              worker.addEventListener('message', onMsg);
              worker.postMessage({ type: 'sample', lon: lng, lat, k: 4, power: 2 });
            });
          })(),
          fetchWeather(lat, lng)
        ];

        const [value, weather] = await Promise.all([fishingHoursPromise, weatherPromise]);
        const v = Number.isFinite(value) ? Number(value) : 0;
        
        content = `
          <div style="min-width:200px;">
            <b>${lat.toFixed(4)}, ${lng.toFixed(4)}</b><br/><br/>
            <b>Fishing Data</b><br/>
            🎣 <b>Fishing hours (IDW):</b> ${v.toFixed(2)}<br/><br/>
            <b>Live Weather</b><br/>
            🌡️ <b>Temperature:</b> ${weather?.temp ?? 'N/A'} °C<br/>
            💨 <b>Wind:</b> ${weather?.wind ?? 'N/A'} m/s<br/>
            🌧 <b>Precipitation:</b> ${weather?.precipitation ?? 0} mm
          </div>
        `;
      } catch (err) {
        console.error('Popup data error:', err);
        content = 'Error loading data';
      }
      
      // Append the Navigate button (will be attached after popup is set)
      content += `<div style="text-align:center;margin-top:8px;"><button id="${btnId}" style="padding:6px 10px;border-radius:4px;background:#e74c3c;color:#fff;border:none;cursor:pointer">Navigate</button></div>`;
      popup.setContent(content);

      // Attach click handler to the navigate button after popup is added to DOM
      // Use setTimeout to ensure DOM node exists
      setTimeout(() => {
        try {
          const btn = document.getElementById(btnId);
          if (!btn) return;
          // Protect against double-binding by replacing listener
          btn.onclick = () => {
            try {
              // Save coordinates in React state
              setNavigateCoord({ lat, lng });
              // Place single red pin on the map (remove previous)
              const mapNow = mapInstanceRef.current;
              if (!mapNow) return;
              // Remove previous pin if exists
              if (redPinRef.current) {
                try { redPinRef.current.remove(); } catch (e) { /* ignore */ }
                redPinRef.current = null;
              }
              // Use a visible red circle marker for the navigate pin
              const pin = L.circleMarker([lat, lng], {
                radius: 8,
                color: '#cc0000',
                weight: 2,
                fillColor: '#ff3333',
                fillOpacity: 1,
                interactive: false,
              }).addTo(mapNow);
              redPinRef.current = pin;
              console.log('Navigate pin placed at', lat, lng);
            } catch (err) {
              console.error('Navigate button handler error:', err);
            }
          };
        } catch (e) {
          // ignore attach errors
        }
      }, 0);
    };
    map.on('click', clickHandler);

    // Optional: expose a helper for debugging in console
    window.sampleFishingHours = (lon, lat) => {
      const grid = gridRef.current;
      return grid ? sampleGridBilinear(grid, lon, lat) : null;
    };

    return () => {
      mapInstanceRef.current = null;
      map.off('click', clickHandler);
      delete window.sampleFishingHours;
      // Remove any red navigate pin
      try {
        if (redPinRef.current) {
          redPinRef.current.remove();
          redPinRef.current = null;
        }
      } catch (e) { /* ignore */ }

      map.remove();
    };
  }, []);

  // Simulate satellite data updates
  useEffect(() => {
    if (!satelliteLayer || mlData.length == 0) return;

    // Clear previous data
    satelliteLayer.clearLayers();

    // Mock satellite data points
    // const mockData = generateMockSatelliteData();

  //   mockData
  //     .filter(point => parseFloat(point.prob) > 80)
  //     .forEach(async point => {
  //       const weather = await fetchWeather(point.lat, point.lng);

  //       console.log(`Weather at (${point.lat}, ${point.lng}):`, weather);

  //       const popupContent = `
  //         <b>${point.lat.toFixed(4)},${point.lng.toFixed(4)}</b><br/><br/>
  //         <b>Live Weather</b><br/>
  //         🌡️ <b>Temperature:</b> ${weather?.temp ?? 'N/A'} °C<br/>
  //         💨 <b>Wind:</b> ${weather?.wind ?? 'N/A'} m/s<br/>
  //         🌧 <b>Precipitation:</b> ${weather?.precipitation ?? 0} mm<br/><br/>
  //         <b>Environmental Data</b><br/>
  //         🎯 <b>Catch Probability:</b> ${point.prob}%<br/>
  //         🟢 <b>Chlorophyll:</b> ${point.chlorophyll} mg/m³<br/>
  //         🌡️ <b>Sea Surface Temperature:</b> ${point.sst}°C<br/>
  //         ☀️ <b>Light Intensity (PAR):</b> ${point.PAR} μmol/m²/s<br/>
  //         🧂 <b>Salinity:</b> ${point.salinity} PSU<br/><br/>
  //       `;

  //       L.marker([point.lat, point.lng])
  //         .bindPopup(popupContent)
  //         .addTo(satelliteLayer);
  //     });
  // }, [userLocation, satelliteLayer]);

  mlData
    .filter(row => parseFloat(row.predicted_probability) > 0.8) // predicted probability 90%
    .forEach(async row => {
      const lat = parseFloat(row.latitude);
      const lng = parseFloat(row.longitude);

      const weather = await fetchWeather(lat, lng);
      console.log(`Weather at (${lat}, ${lng}):`, weather);

      const popupContent = `
        <b>${lat.toFixed(4)},${lng.toFixed(4)}</b><br/><br/>
        <b>Live Weather</b><br/>
        🌡️ <b>Temperature:</b> ${weather?.temp ?? 'N/A'} °C<br/>
        💨 <b>Wind:</b> ${weather?.wind ?? 'N/A'} m/s<br/>
        🌧 <b>Precipitation:</b> ${weather?.precipitation ?? 0} mm<br/><br/>
        <b>Environmental Data</b><br/>
        🎯 <b>Catch Probability:</b> ${(row.predicted_probability * 100).toFixed(2)}%<br/>
        🌡️ <b>Sea Surface Temperature:</b> ${row.sea_surface_temperature} °C<br/>
        🟢 <b>Chlorophyll:</b> ${row.chlor_a} mg/m³<br/>
        🧂 <b>Salinity:</b> ${row.salinity_0} PSU<br/>
      `;

      L.marker([lat, lng]).bindPopup(popupContent).addTo(satelliteLayer);
    });
  }, [mlData, satelliteLayer]);

  // Generate contours from data source (model or csv) and render on map
  useEffect(() => {
    let cancelled = false;
  const doContours = async () => {
      try {
        const map = mapInstanceRef.current;
        if (!map) return;
        // Load data from selected source
        const dataUrl = useModelPredictions ? '/api/surface-data' : '/data.csv';
  let { points } = await loadSurfaceData({ url: dataUrl });
  // Coerce any missing/non-finite values to 0 after retrieving data
  points = points.map(([lon, lat, value]) => [lon, lat, Number.isFinite(value) ? value : 0]);
        if (cancelled || points.length === 0) return;

        // Use a fixed dataset-wide bounds computed once
        let bounds = staticBoundsRef.current;
        if (!bounds) {
          let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
          for (const p of points) {
            if (p[0] < minLon) minLon = p[0];
            if (p[0] > maxLon) maxLon = p[0];
            if (p[1] < minLat) minLat = p[1];
            if (p[1] > maxLat) maxLat = p[1];
          }
          bounds = [minLon, minLat, maxLon, maxLat];
          staticBoundsRef.current = bounds;
        }

        // Use all points; no viewport filter so we don't recompute by map movement
        const pts = points;

        // Thresholds based on data source
        const thresholds = useModelPredictions 
          ? [0.05, 0.1, 0.15, 0.2, 0.3, 0.5]
          : [1, 2, 3, 4, 5, 6];
        const vals = pts.map(p => p[2]);
        const min = Math.min(...vals);
        const max = Math.max(...vals);

        if (!workerRef.current) {
          workerRef.current = new Worker(new URL('../workers/contour.worker.js', import.meta.url), { type: 'module' });
        }
        const worker = workerRef.current;

        // Listen for progress events from worker
        const totalN = (() => {
          // Estimate total grid cells
          const lats = Array.from(new Set(pts.map(p => p[1])));
          const lons = Array.from(new Set(pts.map(p => p[0])));
          return lats.length * 8 * lons.length * 8;
        })();
        setLoadingProgress({ completed: 0, total: totalN, active: true });

        const { grid, contours } = await new Promise((resolve, reject) => {
          const onMsg = (e) => {
            const d = e.data;
            if (d?.type === 'build:result') {
              worker.removeEventListener('message', onMsg);
              setLoadingProgress({ completed: totalN, total: totalN, active: false });
              resolve(d);
            } else if (d?.type === 'progress') {
              setLoadingProgress(lp => ({ ...lp, completed: d.completed, total: d.total, active: true }));
            } else if (d?.error) {
              worker.removeEventListener('message', onMsg);
              setLoadingProgress({ completed: 0, total: 0, active: false });
              reject(d.error);
            }
          };
          worker.addEventListener('message', onMsg);
          worker.postMessage({ type: 'build', points: pts, bounds, gridSize: 128, thresholds, k: 4, power: 2 });
        });

  if (cancelled) return;

  // Store latest grid for sampling
  gridRef.current = grid;

        // Clear previous
        if (contourLayerRef.current) {
          contourLayerRef.current.remove();
          contourLayerRef.current = null;
        }
        const layerGroup = L.layerGroup().addTo(map);
        contourLayerRef.current = layerGroup;

        const [minX, minY, maxX, maxY] = grid.bounds;
        const cols = grid.cols, rows = grid.rows;
        const toLatLng = (x, y) => {
          const lon = minX + (x / Math.max(1, cols - 1)) * (maxX - minX);
          const lat = minY + (y / Math.max(1, rows - 1)) * (maxY - minY);
          return [lat, lon];
        };

        // Discrete colors aligned to fixed thresholds
        const bandColors = ['#2166ac', '#67a9cf', '#d1e5f0', '#fddbc7', '#ef8a62', '#b2182b'];
        const bandIndexForValue = (v) => {
          let idx = -1;
          for (let i = 0; i < thresholds.length; i++) if (v >= thresholds[i]) idx = i;
          return Math.max(0, idx);
        };
        const colorFor = (v) => bandColors[Math.min(bandIndexForValue(v), bandColors.length - 1)];

        // Helper: check if a polygon is over land
        const isOverLand = (latlngRings) => {
          if (!landGeoJson) return false;
          try {
            // Convert to turf polygon (exterior ring only for simplicity)
            const coords = latlngRings[0].map(([lat, lng]) => [lng, lat]);
            if (coords.length < 4) return false; // need at least 3 points + closing point
            if (coords[0][0] !== coords[coords.length-1][0] || coords[0][1] !== coords[coords.length-1][1]) {
              coords.push(coords[0]); // close the ring
            }
            const poly = turf.polygon([coords]);
            
            // Check if polygon intersects with any land feature
            for (const feature of landGeoJson.features) {
              if (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon') {
                try {
                  if (turf.booleanIntersects(poly, feature)) {
                    return true;
                  }
                } catch (e) {
                  // Skip invalid geometries
                  continue;
                }
              }
            }
            return false;
          } catch (e) {
            console.warn('Land check failed for polygon:', e);
            return false; // render if check fails
          }
        };

        // Draw filled polygons (bands), skip those over land
        const featuresSorted = [...contours.features].sort((a, b) => a.properties.value - b.properties.value);
        let skippedCount = 0;
        for (const feature of featuresSorted) {
          const level = feature.properties.value;
          const color = colorFor(level);
          for (const polygon of feature.geometry.coordinates) {
            // polygon is [outerRing, hole1, hole2, ...]
            const latlngRings = polygon.map(ring => ring.map(([x, y]) => toLatLng(x, y)));
            
            // Skip if over land
            if (isOverLand(latlngRings)) {
              skippedCount++;
              continue;
            }
            
            L.polygon(latlngRings, {
              color: color,
              weight: 0.6,
              opacity: 0.9,
              fillColor: color,
              fillOpacity: 0.35,
              smoothFactor: 0.5,
            }).addTo(layerGroup);
          }
        }
        
        if (skippedCount > 0) {
          console.log(`Masked ${skippedCount} contour polygons over land`);
        }

        // Raw data points as small dots with hover tooltip
        if (rawPointsLayerRef.current) {
          rawPointsLayerRef.current.remove();
          rawPointsLayerRef.current = null;
        }
        const pointsLayer = L.layerGroup().addTo(map);
        rawPointsLayerRef.current = pointsLayer;
        const dotStyle = {
          renderer: pointsRendererRef.current,
          radius: 2.5,
          color: '#111',
          weight: 0,
          fillColor: '#111',
          fillOpacity: 0.0,
          interactive: true,
          bubblingMouseEvents: false,
        };
        for (let i = 0; i < pts.length; i++) {
          const [lon, lat, value] = pts[i];
          const color = colorFor(value);
          const m = L.circleMarker([lat, lon], {
            ...dotStyle,
            color,
            fillColor: color
          }).addTo(pointsLayer);
          m.bindTooltip(`Fishing hours: ${Number(value).toFixed(2)}`, { sticky: true, direction: 'top' });
        }

        // Build/update legend in bottom-left
        const addLegend = () => {
          if (legendControlRef.current) {
            legendControlRef.current.remove();
            legendControlRef.current = null;
          }
          const legend = L.control({ position: 'bottomleft' });
          legend.onAdd = function () {
            const div = L.DomUtil.create('div', 'info legend');
            div.style.padding = '8px 10px';
            div.style.background = 'rgba(255,255,255,0.9)';
            div.style.boxShadow = '0 1px 3px rgba(0,0,0,0.2)';
            div.style.borderRadius = '4px';
            div.style.font = '12px/1.2 system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
            const title = document.createElement('div');
            title.style.fontWeight = '600';
            title.style.marginBottom = '6px';
            title.textContent = 'Fishing hours';
            div.appendChild(title);

            // Create items for each threshold as ≥ level
            const levels = [...thresholds].sort((a,b)=>a-b);
            for (let i = 0; i < levels.length; i++) {
              const val = levels[i];
              const item = document.createElement('div');
              item.style.display = 'flex';
              item.style.alignItems = 'center';
              item.style.margin = '2px 0';
              const swatch = document.createElement('span');
              swatch.style.display = 'inline-block';
              swatch.style.width = '14px';
              swatch.style.height = '10px';
              swatch.style.marginRight = '6px';
              swatch.style.background = colorFor(val);
              swatch.style.border = '1px solid rgba(0,0,0,0.2)';
              item.appendChild(swatch);
              const label = document.createElement('span');
              label.textContent = `≥ ${Number(val).toFixed(2)}`;
              item.appendChild(label);
              div.appendChild(item);
            }

            const range = document.createElement('div');
            range.style.marginTop = '6px';
            range.style.opacity = '0.8';
            range.textContent = `min ${min.toFixed(2)} — max ${max.toFixed(2)}`;
            div.appendChild(range);
            return div;
          };
          legend.addTo(map);
          legendControlRef.current = legend;
        };
        addLegend();
      } catch (e) {
        console.error('Contour error:', e);
      }
    };

    doContours();
    return () => {
      cancelled = true;
      if (legendControlRef.current) {
        legendControlRef.current.remove();
        legendControlRef.current = null;
      }
      if (rawPointsLayerRef.current) {
        rawPointsLayerRef.current.remove();
        rawPointsLayerRef.current = null;
      }
    };
  }, [useModelPredictions, landGeoJson]);

  return (
    <>
      <div 
        ref={mapRef} 
        style={{ 
          height: '100vh', 
          width: '100%',
          backgroundColor: '#f0f0f0'
        }} 
      />
      {/* Loading bar at bottom */}
      {loadingProgress.active && (
        <div style={{
          position: 'fixed',
          left: 0,
          bottom: 0,
          width: '100%',
          zIndex: 9999,
          pointerEvents: 'none',
        }}>
          <div style={{
            textAlign: 'center',
            color: '#fff',
            fontWeight: 600,
            fontSize: 14,
            marginBottom: 2,
            textShadow: '0 1px 2px #0008',
          }}>
            {loadingProgress.completed} / {loadingProgress.total} points
          </div>
          <div style={{
            width: '100%',
            height: '6px',
            background: 'rgba(255,255,255,0.25)',
            borderRadius: '3px',
            overflow: 'hidden',
          }}>
            <div style={{
              width: `${Math.min(100, loadingProgress.total ? (loadingProgress.completed / loadingProgress.total) * 100 : 0)}%`,
              height: '100%',
              background: '#fff',
              transition: 'width 0.2s',
            }} />
          </div>
        </div>
      )}
    </>
  );
};

// function generateMockSatelliteData() {
//   const points = [];
//   // Approximate bounding box for the Philippines
//   const minLat = 5.0;
//   const maxLat = 20.0;
//   const minLng = 115.0;
//   const maxLng = 127.0;

//   for (let i = 0; i < 3; i++) { // limit to 3 points
//     points.push({
//       lat: Math.random() * (maxLat - minLat) + minLat,
//       lng: Math.random() * (maxLng - minLng) + minLng,
//       // prob: (Math.random() * 100).toFixed(2),
//       prob: 90,
//       chlorophyll: (Math.random() * 5 + 0.5).toFixed(2),
//       sst: (25 + Math.random() * 5).toFixed(2),
//       PAR: (100 + Math.random() * 50).toFixed(2),
//       salinity: (30 + Math.random() * 5).toFixed(2)
//     });
//   }
//   return points;
// }

async function fetchWeather(lat, lon) {
  const apiKey = process.env.REACT_APP_WEATHER_API_KEY;
  const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric`;

  try {
    const res = await fetch(url);
    const data = await res.json();

    return {
      temp: data.main.temp,
      wind: data.wind.speed,
      precipitation: data.rain?.['1h'] || 0
    };
  } catch (err) {
    console.error('Weather fetch error:', err);
    return null;
  }
}

export default FishingZoneMap;

// Bilinear sampler for worker-generated grid
function sampleGridBilinear(grid, lon, lat) {
  if (!grid || !grid.data) return null;
  const { data, cols, rows, bounds } = grid;
  const [minX, minY, maxX, maxY] = bounds;
  if (!(maxX > minX) || !(maxY > minY)) return null;
  if (lon < minX || lon > maxX || lat < minY || lat > maxY) return null;

  const gx = (cols - 1) * (lon - minX) / (maxX - minX);
  const gy = (rows - 1) * (lat - minY) / (maxY - minY);

  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const x1 = Math.min(cols - 1, x0 + 1), y1 = Math.min(rows - 1, y0 + 1);
  const tx = gx - x0, ty = gy - y0;

  const i00 = y0 * cols + x0, i10 = y0 * cols + x1, i01 = y1 * cols + x0, i11 = y1 * cols + x1;
  const v00 = data[i00], v10 = data[i10], v01 = data[i01], v11 = data[i11];

  if (![v00, v10, v01, v11].every(Number.isFinite)) {
    const nx = Math.round(gx), ny = Math.round(gy);
    const idx = Math.max(0, Math.min(rows - 1, ny)) * cols + Math.max(0, Math.min(cols - 1, nx));
    const vn = data[idx];
    return Number.isFinite(vn) ? vn : null;
  }

  const a = v00 * (1 - tx) + v10 * tx;
  const b = v01 * (1 - tx) + v11 * tx;
  return a * (1 - ty) + b * ty;
}