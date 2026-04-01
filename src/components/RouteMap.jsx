import { useEffect, useRef, useMemo } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { toVideoTime } from '../hooks/useVideoSync';

const SPEED_SCALE_MAX = 120; // km/h

// Speed → rgb color: slow=red, mid=yellow, fast=green
function speedColor(speed) {
  const t = Math.min(speed / SPEED_SCALE_MAX, 1);
  const r = Math.round(t < 0.5 ? 255 : (1 - (t - 0.5) * 2) * 255);
  const g = Math.round(t < 0.5 ? t * 2 * 255 : 255);
  return `rgb(${r},${g},0)`;
}

function arrowIcon(bearing, color) {
  return L.divIcon({
    className: '',
    html: `<div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:12px solid ${color};transform:rotate(${bearing}deg);transform-origin:center;filter:drop-shadow(0 0 2px rgba(0,0,0,.8))"></div>`,
    iconSize: [10, 12],
    iconAnchor: [5, 6],
  });
}

function playheadIcon(bearing) {
  return L.divIcon({
    className: '',
    html: `<div style="width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:18px solid white;transform:rotate(${bearing}deg);transform-origin:center;filter:drop-shadow(0 0 3px rgba(139,92,246,1)) drop-shadow(0 0 6px rgba(139,92,246,.6))"></div>`,
    iconSize: [14, 18],
    iconAnchor: [7, 9],
  });
}

/**
 * Derives the UTC epoch (seconds) of local midnight directly from GPS data.
 * Each GPS point has a UTC `timestamp` and a local time in its `filename`
 * (format: TTYYYYMMDD-HHMMSS-...), so midnight = timestamp - secondsSinceMidnight.
 * This is DST-safe and requires no timezone library.
 */
function midnightEpochFromGPS(points) {
  if (!points.length) return null;
  const pt = points[0];
  // filename: e.g. NO20260307-223845-000172F.mp4
  // local time HHMMSS is at indices 11–16
  const t = pt.filename.slice(11, 17);
  const localSec = parseInt(t.slice(0, 2), 10) * 3600
                 + parseInt(t.slice(2, 4), 10) * 60
                 + parseInt(t.slice(4, 6), 10);
  return pt.timestamp - localSec;
}

// Inner component: has access to the Leaflet map instance via useMap()
function RouteLayer({ points, currentRealSec, clips, onSeek }) {
  const map = useMap();
  const routeLayerRef = useRef(null);
  const playheadRef = useRef(null);
  const tooltipElRef = useRef(null);

  // Derived once per GPS data change — no timezone math needed
  const midnightEpoch = useMemo(() => midnightEpochFromGPS(points), [points]);

  const stateRef = useRef({ midnightEpoch, currentRealSec, clips, points, onSeek });
  useEffect(() => {
    stateRef.current = { midnightEpoch, currentRealSec, clips, points, onSeek };
  });

  // Draw route segments + bearing arrows when GPS points change
  useEffect(() => {
    if (routeLayerRef.current) {
      routeLayerRef.current.clearLayers();
    } else {
      routeLayerRef.current = L.layerGroup().addTo(map);
    }

    if (!points.length) return;

    for (let i = 0; i < points.length - 1; i++) {
      const p = points[i];
      const q = points[i + 1];
      L.polyline([[p.lat, p.lng], [q.lat, q.lng]], {
        color: speedColor(p.speed_kmh),
        weight: 3,
        opacity: 0.85,
      }).addTo(routeLayerRef.current);
    }

    // Bearing arrows every ~20 points
    for (let i = 0; i < points.length; i += 20) {
      const p = points[i];
      L.marker([p.lat, p.lng], {
        icon: arrowIcon(p.bearing_deg, speedColor(p.speed_kmh)),
        interactive: false,
      }).addTo(routeLayerRef.current);
    }

    map.fitBounds(
      L.latLngBounds(points.map((p) => [p.lat, p.lng])),
      { padding: [24, 24] }
    );
  }, [points, map]);

  // Hover tooltip: attached once, reads state via ref to avoid stale closures
  useEffect(() => {
    const container = map.getContainer();
    container.style.position = 'relative';

    const tooltip = document.createElement('div');
    tooltip.style.cssText =
      'position:absolute;z-index:9999;pointer-events:none;background:#111827;border:1px solid #374151;border-radius:8px;overflow:hidden;display:none;box-shadow:0 4px 20px rgba(0,0,0,.6);';
    container.appendChild(tooltip);
    tooltipElRef.current = tooltip;

    const onMouseMove = (e) => {
      const { midnightEpoch: me, clips: cl, points: pts } = stateRef.current;
      if (!pts.length || !cl.length) { tooltip.style.display = 'none'; return; }

      const rect = container.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      let closest = null;
      let closestDist = 30; // px threshold
      for (const pt of pts) {
        const sp = map.latLngToContainerPoint([pt.lat, pt.lng]);
        const dist = Math.hypot(sp.x - mx, sp.y - my);
        if (dist < closestDist) { closestDist = dist; closest = pt; }
      }

      if (!closest) { tooltip.style.display = 'none'; return; }

      const clip = cl.find((c) => c.filename === closest.filename);
      if (!clip) { tooltip.style.display = 'none'; return; }

      const ptRealSec = me != null ? closest.timestamp - me : closest.timestamp % 86400;
      const videoTime = Math.max(0, toVideoTime(clip, ptRealSec));
      const thumbUrl = clip.thumbnailUrl.replace(/t=[\d.]+/, `t=${videoTime.toFixed(1)}`);

      const h = Math.floor(ptRealSec / 3600);
      const min = Math.floor((ptRealSec % 3600) / 60);
      const sec = Math.floor(ptRealSec % 60);
      const timeStr = `${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;

      tooltip.innerHTML = `<img src="${thumbUrl}" style="width:180px;height:101px;object-fit:cover;display:block;"/><div style="padding:4px 8px;font-size:10px;font-family:monospace;color:#d1d5db;display:flex;justify-content:space-between;gap:12px;"><span>${timeStr}</span><span>${closest.speed_kmh.toFixed(1)} km/h</span></div>`;
      tooltip.style.display = 'block';

      const left = Math.min(mx + 12, container.offsetWidth - 188 - 8);
      const top = Math.max(8, Math.min(my - 60, container.offsetHeight - 128 - 8));
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    };

    const onMouseLeave = () => { tooltip.style.display = 'none'; };

    const onClick = (e) => {
      const { midnightEpoch: me, points: pts, onSeek: seek } = stateRef.current;
      if (!pts.length || !seek) return;

      const rect = container.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      let closest = null;
      let closestDist = 40; // px threshold for click
      for (const pt of pts) {
        const sp = map.latLngToContainerPoint([pt.lat, pt.lng]);
        const dist = Math.hypot(sp.x - mx, sp.y - my);
        if (dist < closestDist) { closestDist = dist; closest = pt; }
      }

      if (!closest) return;
      const ptRealSec = me != null ? closest.timestamp - me : closest.timestamp % 86400;
      seek(ptRealSec);
    };

    container.addEventListener('mousemove', onMouseMove);
    container.addEventListener('mouseleave', onMouseLeave);
    container.addEventListener('click', onClick);
    return () => {
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('mouseleave', onMouseLeave);
      container.removeEventListener('click', onClick);
      if (tooltip.parentNode) tooltip.parentNode.removeChild(tooltip);
    };
  }, [map]); // runs once per map mount

  // Playhead marker: update position on every frame during playback
  useEffect(() => {
    if (!points.length || midnightEpoch == null) return;

    const targetEpoch = midnightEpoch + currentRealSec;
    let best = points[0];
    let bestDiff = Math.abs(points[0].timestamp - targetEpoch);
    for (const p of points) {
      const diff = Math.abs(p.timestamp - targetEpoch);
      if (diff < bestDiff) { bestDiff = diff; best = p; }
    }

    if (playheadRef.current) {
      playheadRef.current.setLatLng([best.lat, best.lng]);
      playheadRef.current.setIcon(playheadIcon(best.bearing_deg));
    } else {
      playheadRef.current = L.marker([best.lat, best.lng], {
        icon: playheadIcon(best.bearing_deg),
        zIndexOffset: 1000,
        interactive: false,
      }).addTo(map);
    }
  }, [midnightEpoch, currentRealSec, points, map]);

  return null;
}

export default function RouteMap({ gpsData, currentRealSec, clips, timezone, selectedDate, onSeek }) {
  if (!gpsData.length) {
    return (
      <div className="h-full flex items-center justify-center text-gray-600 text-xs">
        No GPS data for this day
      </div>
    );
  }

  return (
    <div className="h-full w-full relative">
      <MapContainer
        center={[gpsData[0].lat, gpsData[0].lng]}
        zoom={13}
        style={{ height: '100%', width: '100%', background: '#111827' }}
        zoomControl
        attributionControl={false}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>'
          maxZoom={19}
        />
        <RouteLayer
          points={gpsData}
          currentRealSec={currentRealSec}
          clips={clips}
          onSeek={onSeek}
        />
      </MapContainer>

      {/* Speed gradient legend — 90% of map height, centred vertically */}
      <div className="absolute top-[5%] right-2 h-[90%] z-[1000] flex items-stretch gap-1.5 bg-gray-900/80 backdrop-blur-sm rounded px-2 py-2 border border-gray-700">
        {/* Labels */}
        <div className="flex flex-col justify-between text-right">
          {[120, 90, 60, 30, 0].map((v) => (
            <span key={v} className="text-[10px] font-mono text-gray-300 leading-none">{v}</span>
          ))}
        </div>
        {/* Gradient bar */}
        <div
          className="w-3 rounded flex-1"
          style={{ background: 'linear-gradient(to bottom, rgb(0,255,0), rgb(255,255,0), rgb(255,0,0))' }}
        />
        {/* km/h label */}
        <div className="flex items-center">
          <span
            className="text-[10px] font-mono text-gray-400"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', letterSpacing: '0.05em' }}
          >
            km/h
          </span>
        </div>
      </div>
    </div>
  );
}
