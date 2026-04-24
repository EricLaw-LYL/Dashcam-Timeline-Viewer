import { useMemo } from 'react';
import {
  BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';

const BIN_WIDTH = 10; // km/h

function buildBins(points) {
  const moving = points.filter((p) => p.speed_kmh > 2);
  if (moving.length < 2) return { bins: [], total: 0 };
  const maxSpeed = moving.reduce((m, p) => (p.speed_kmh > m ? p.speed_kmh : m), 0);
  const NUM_BINS = Math.ceil(maxSpeed / BIN_WIDTH) + 1;
  const bins = Array.from({ length: NUM_BINS }, (_, i) => ({
    x: i * BIN_WIDTH,
    count: 0,
    timeSec: 0,
    distanceKm: 0,
  }));
  for (const p of moving) {
    const idx = Math.min(Math.floor(p.speed_kmh / BIN_WIDTH), NUM_BINS - 1);
    bins[idx].count++;
    bins[idx].timeSec += 1;
    bins[idx].distanceKm += p.speed_kmh / 3600;
  }
  return { bins, total: moving.length };
}

function formatTime(seconds) {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function formatDist(km) {
  return km >= 1 ? `${km.toFixed(2)} km` : `${Math.round(km * 1000)} m`;
}

export default function SpeedDistribution({ gpsData, allGpsData = [] }) {
  const chartData = useMemo(() => {
    const { bins: dayBins, total: dayTotal } = buildBins(gpsData);
    const { bins: allBins, total: allTotal } = buildBins(allGpsData);

    const numBins = Math.max(dayBins.length, allBins.length);
    if (numBins === 0) return [];

    return Array.from({ length: numBins }, (_, i) => {
      const d = dayBins[i];
      const a = allBins[i];
      return {
        x: i * BIN_WIDTH,
        dayPct: d && dayTotal ? (d.count / dayTotal) * 100 : 0,
        allPct: a && allTotal ? (a.count / allTotal) * 100 : 0,
        dayTimeSec: d?.timeSec ?? 0,
        dayDistKm: d?.distanceKm ?? 0,
        allTimeSec: a?.timeSec ?? 0,
        allDistKm: a?.distanceKm ?? 0,
      };
    });
  }, [gpsData, allGpsData]);

  const xTicks = useMemo(() => chartData.map((d) => d.x), [chartData]);

  if (!gpsData.length) {
    return (
      <div className="h-full flex items-center justify-center text-gray-600 text-xs px-4 text-center">
        No GPS data for this day
      </div>
    );
  }

  if (chartData.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-gray-600 text-xs px-4 text-center">
        No moving data (&gt;2 km/h)
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0 px-2 py-2">
      <p className="text-xs text-gray-500 px-4 py-2 font-mono uppercase tracking-wider flex-shrink-0">
        Speed Distribution (Moving Only, &gt;2 km/h)
      </p>
      <div className="flex-1 min-h-0 outline-none">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 20, left: 0 }} barCategoryGap="20%" barGap={2}>
            <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
            <XAxis
              dataKey="x"
              type="number"
              domain={[0, (dataMax) => Math.ceil(dataMax / BIN_WIDTH) * BIN_WIDTH]}
              ticks={xTicks}
              tickFormatter={(v) => `${v}`}
              tick={{ fill: '#9ca3af', fontSize: 10 }}
              label={{ value: 'km/h', position: 'insideBottomRight', offset: -4, fill: '#6b7280', fontSize: 10 }}
              stroke="#4b5563"
            />
            <YAxis
              tickFormatter={(v) => `${v.toFixed(0)}%`}
              tick={{ fill: '#9ca3af', fontSize: 10 }}
              stroke="#4b5563"
              width={48}
              label={{ value: '% of Time', angle: -90, position: 'insideLeft', offset: 12, fill: '#6b7280', fontSize: 10 }}
            />
            <Tooltip
              contentStyle={{ backgroundColor: '#111827', border: '1px solid #374151', borderRadius: 6, fontSize: 11 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload;
                return (
                  <div style={{ backgroundColor: '#111827', border: '1px solid #374151', borderRadius: 6, padding: '8px 10px', fontSize: 11, fontFamily: 'monospace' }}>
                    <p style={{ color: '#d1d5db', fontWeight: 600, marginBottom: 6 }}>{label}–{label + BIN_WIDTH} km/h</p>
                    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '1%' }} />
                          <th style={{ color: '#9ca3af', fontWeight: 500, paddingBottom: 3, paddingLeft: 8, textAlign: 'right' }}>Share</th>
                          <th style={{ color: '#9ca3af', fontWeight: 500, paddingBottom: 3, paddingLeft: 12, textAlign: 'right' }}>Time</th>
                          <th style={{ color: '#9ca3af', fontWeight: 500, paddingBottom: 3, paddingLeft: 12, textAlign: 'right' }}>Dist</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td style={{ color: '#818cf8', whiteSpace: 'nowrap' }}>Today</td>
                          <td style={{ color: '#d1d5db', textAlign: 'right', paddingLeft: 8 }}>{d.dayPct.toFixed(1)}%</td>
                          <td style={{ color: '#d1d5db', textAlign: 'right', paddingLeft: 12 }}>{formatTime(d.dayTimeSec)}</td>
                          <td style={{ color: '#d1d5db', textAlign: 'right', paddingLeft: 12 }}>{formatDist(d.dayDistKm)}</td>
                        </tr>
                        {allGpsData.length > 0 && (
                          <tr>
                            <td style={{ color: '#34d399', whiteSpace: 'nowrap' }}>All Time</td>
                            <td style={{ color: '#d1d5db', textAlign: 'right', paddingLeft: 8 }}>{d.allPct.toFixed(1)}%</td>
                            <td style={{ color: '#d1d5db', textAlign: 'right', paddingLeft: 12 }}>{formatTime(d.allTimeSec)}</td>
                            <td style={{ color: '#d1d5db', textAlign: 'right', paddingLeft: 12 }}>{formatDist(d.allDistKm)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              }}
            />
            <Legend
              verticalAlign="top"
              align="right"
              iconType="square"
              iconSize={8}
              wrapperStyle={{ fontSize: 10, color: '#9ca3af', paddingBottom: 4 }}
            />
            <Bar dataKey="allPct" name="All Time" fill="#059669" opacity={0.55} radius={[2, 2, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="dayPct" name="Today" fill="#4f46e5" opacity={0.85} radius={[2, 2, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

