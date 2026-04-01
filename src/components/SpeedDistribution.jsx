import { useMemo } from 'react';
import {
  ComposedChart, Bar, Line,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from 'recharts';

const BIN_WIDTH = 10; // km/h

function silvermanBandwidth(values) {
  const n = values.length;
  if (n < 2) return 1;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(n * 0.25)];
  const q3 = sorted[Math.floor(n * 0.75)];
  const s = Math.min(std, (q3 - q1) / 1.34);
  return 1.06 * s * Math.pow(n, -0.2);
}

function gaussianKDE(values, bandwidth, points) {
  return points.map((x) => {
    const density = values.reduce((sum, xi) => {
      const z = (x - xi) / bandwidth;
      return sum + Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    }, 0);
    return density / (values.length * bandwidth);
  });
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

export default function SpeedDistribution({ gpsData }) {
  const movingPoints = useMemo(
    () => gpsData.filter((p) => p.speed_kmh > 2),
    [gpsData]
  );

  const chartData = useMemo(() => {
    if (movingPoints.length < 2) return [];

    const maxSpeed = Math.max(...movingPoints.map((p) => p.speed_kmh));
    const NUM_BINS = Math.ceil(maxSpeed / BIN_WIDTH) + 1;

    // Fixed 10 km/h bins starting at 0
    const bins = Array.from({ length: NUM_BINS }, (_, i) => ({
      x: i * BIN_WIDTH,          // bin start: 0, 10, 20, …
      xCenter: i * BIN_WIDTH + BIN_WIDTH / 2,
      count: 0,
      timeSec: 0,                 // GPS points ≈ 1 s each
      distanceKm: 0,
    }));

    for (const p of movingPoints) {
      const idx = Math.min(Math.floor(p.speed_kmh / BIN_WIDTH), NUM_BINS - 1);
      bins[idx].count++;
      bins[idx].timeSec += 1;
      bins[idx].distanceKm += p.speed_kmh / 3600; // km in 1 s
    }

    const total = movingPoints.length;
    const speeds = movingPoints.map((p) => p.speed_kmh);
    const bw = silvermanBandwidth(speeds);
    const centers = bins.map((b) => b.xCenter);
    const kde = gaussianKDE(speeds, bw, centers);

    return bins.map((b, i) => ({
      ...b,
      pct: (b.count / total) * 100,
      kde: kde[i] * BIN_WIDTH * 100,  // scale to % units
    }));
  }, [movingPoints]);

  const xTicks = useMemo(
    () => chartData.map((d) => d.x),
    [chartData]
  );

  if (!gpsData.length) {
    return (
      <div className="h-full flex items-center justify-center text-gray-600 text-xs px-4 text-center">
        No GPS data for this day
      </div>
    );
  }

  if (!movingPoints.length || chartData.length === 0) {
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
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 4, right: 8, bottom: 20, left: 0 }}>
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
              width={36}
            />
            <Tooltip
              contentStyle={{ backgroundColor: '#111827', border: '1px solid #374151', borderRadius: 6, fontSize: 11 }}
              labelStyle={{ color: '#d1d5db', fontWeight: 600, marginBottom: 4 }}
              labelFormatter={(v) => `${v}–${v + BIN_WIDTH} km/h`}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0]?.payload;
                return (
                  <div style={{ backgroundColor: '#111827', border: '1px solid #374151', borderRadius: 6, padding: '8px 10px', fontSize: 11 }}>
                    <p style={{ color: '#d1d5db', fontWeight: 600, marginBottom: 4 }}>{label}–{label + BIN_WIDTH} km/h</p>
                    <p style={{ color: '#818cf8' }}>Readings: {d.pct.toFixed(1)}%</p>
                    <p style={{ color: '#9ca3af' }}>Time: {formatTime(d.timeSec)}</p>
                    <p style={{ color: '#9ca3af' }}>Distance: {formatDist(d.distanceKm)}</p>
                  </div>
                );
              }}
            />
            <Bar dataKey="pct" fill="#4f46e5" opacity={0.7} radius={[2, 2, 0, 0]} isAnimationActive={false} />
            <Line
              dataKey="kde"
              stroke="#f59e0b"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
