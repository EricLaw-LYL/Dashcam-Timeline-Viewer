import { useMemo } from 'react';

function computeStats(gpsData) {
  if (!gpsData.length) return null;
  const moving = gpsData.filter((p) => p.speed_kmh > 2);
  if (!moving.length) return null;

  const totalDistKm = moving.reduce((sum, p) => sum + p.speed_kmh / 3600, 0);
  const avgSpeed = moving.reduce((sum, p) => sum + p.speed_kmh, 0) / moving.length;
  const maxSpeed = moving.reduce((m, p) => (p.speed_kmh > m ? p.speed_kmh : m), 0);

  return { totalDistKm, avgSpeed, maxSpeed };
}

function formatDist(km) {
  if (km == null) return '—';
  return km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(km * 1000)} m`;
}

function formatSpeed(kmh) {
  if (kmh == null) return '—';
  return `${kmh.toFixed(1)} km/h`;
}

function StatRow({ label, today, allTime }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 border-b border-gray-800 last:border-b-0">
      <span className="text-[9px] font-mono text-gray-500 uppercase tracking-wider">{label}</span>
      <div className="flex items-baseline justify-between gap-2 mt-0.5">
        <div className="flex flex-col items-start min-w-0">
          <span className="text-[8px] text-indigo-400 font-mono uppercase mb-0.5">Today</span>
          <span className="text-xs font-mono text-gray-200 truncate">{today}</span>
        </div>
        <div className="flex flex-col items-end min-w-0">
          <span className="text-[8px] text-emerald-500 font-mono uppercase mb-0.5">All Time</span>
          <span className="text-xs font-mono text-gray-200 truncate">{allTime}</span>
        </div>
      </div>
    </div>
  );
}

export default function TripStats({ gpsData, allGpsData = [] }) {
  const dayStats = useMemo(() => computeStats(gpsData), [gpsData]);
  const allStats = useMemo(() => computeStats(allGpsData), [allGpsData]);

  if (!gpsData.length) {
    return (
      <div className="h-full flex items-center justify-center text-gray-600 text-xs px-4 text-center">
        No GPS data
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0 px-3 py-2 overflow-y-auto">
      <p className="text-xs text-gray-500 pb-2 font-mono uppercase tracking-wider flex-shrink-0">
        Trip Stats
      </p>
      <StatRow
        label="Distance"
        today={formatDist(dayStats?.totalDistKm)}
        allTime={formatDist(allStats?.totalDistKm)}
      />
      <StatRow
        label="Avg Speed"
        today={formatSpeed(dayStats?.avgSpeed)}
        allTime={formatSpeed(allStats?.avgSpeed)}
      />
      <StatRow
        label="Max Speed"
        today={formatSpeed(dayStats?.maxSpeed)}
        allTime={formatSpeed(allStats?.maxSpeed)}
      />
    </div>
  );
}
