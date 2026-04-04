import { useRef, useState, useCallback, useEffect } from 'react';
import { toVideoTime } from '../hooks/useVideoSync';

const TYPE_COLORS = {
  NO: '#3b82f6',
  EV: '#ef4444',
  PA: '#f97316',
  LA: '#a855f7',
};

function formatHMS(sec) {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function formatHM(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getRange(clips) {
  const front = clips.filter((c) => c.cam === 'F');
  if (!front.length) return { start: 0, end: 86400 };
  const start = Math.max(0, Math.min(...front.map((c) => c.startSecond)) - 600);
  const end = Math.min(86400, Math.max(...front.map((c) => c.endSecond)) + 600);
  return { start, end };
}

function TimelinePreview({ clip, sec }) {
  const videoRef = useRef(null);
  const loadedFilename = useRef(null);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !clip) return;
    const targetTime = toVideoTime(clip, sec);
    if (loadedFilename.current !== clip.filename) {
      loadedFilename.current = clip.filename;
      vid.src = clip.videoUrl;
      const seek = () => { vid.currentTime = targetTime; };
      vid.addEventListener('loadedmetadata', seek, { once: true });
    } else {
      vid.currentTime = targetTime;
    }
  }, [clip, sec]);

  if (!clip) return null;
  return (
    <video
      ref={videoRef}
      className="w-40 h-[90px] object-contain bg-black rounded-t"
      muted
      playsInline
      preload="auto"
    />
  );
}

export default function Timeline({ clips, currentRealSec, onSeek }) {
  const barRef = useRef(null);
  const [hover, setHover] = useState(null); // { pct, sec, clip } | null
  const [barWidth, setBarWidth] = useState(0);

  const frontClips = clips.filter((c) => c.cam === 'F');
  const { start, end } = getRange(clips);
  const span = end - start;

  const toPercent = (sec) => ((sec - start) / span) * 100;
  const fromPercent = (pct) => start + (pct / 100) * span;

  const getPctFromEvent = (e) => {
    const rect = barRef.current.getBoundingClientRect();
    return Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
  };

  const handleMouseMove = useCallback((e) => {
    if (!barRef.current) return;
    const pct = getPctFromEvent(e);
    const sec = fromPercent(pct);
    const clip = frontClips.find((c) => sec >= c.startSecond && sec < c.endSecond) || null;
    setHover({ pct, sec, clip });
  }, [frontClips, start, span]);

  const handleMouseLeave = () => setHover(null);

  const handleMouseDown = useCallback((e) => {
    if (!barRef.current) return;
    const seek = (me) => {
      const pct = getPctFromEvent(me);
      const sec = fromPercent(pct);
      const hit = frontClips.find((c) => sec >= c.startSecond && sec < c.endSecond);
      if (hit) onSeek(sec);
    };
    seek(e);
    const move = (me) => seek(me);
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }, [frontClips, start, span, onSeek]);

  useEffect(() => {
    if (!barRef.current) return undefined;
    const el = barRef.current;
    const update = () => setBarWidth(el.getBoundingClientRect().width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const minTickGapPx = 52;
  const pxPerHour = span > 0 && barWidth > 0 ? (barWidth * 3600) / span : 0;
  const hourSteps = [1, 2, 3, 4, 6, 8, 12, 24];
  const hourStep = hourSteps.find((s) => pxPerHour * s >= minTickGapPx) ?? 24;

  // Hour tick marks with responsive spacing
  const ticks = [];
  const startHour = Math.ceil((start / 3600) / hourStep) * hourStep;
  const endHour = Math.floor(end / 3600);
  for (let h = startHour; h <= endHour; h += hourStep) {
    const sec = h * 3600;
    if (sec >= start && sec <= end) {
      ticks.push({ sec, pct: toPercent(sec), label: String(h % 24).padStart(2, '0') });
    }
  }

  const scrubberPct = Math.max(0, Math.min(100, toPercent(currentRealSec)));

  return (
    <div className="px-3 sm:px-4 py-2 bg-gray-950 select-none">
      {/* Hour ticks */}
      <div className="relative h-4 sm:h-5 mb-1">
        {ticks.map((t) => (
          <span
            key={t.sec}
            className="absolute text-[10px] sm:text-xs text-gray-500 -translate-x-1/2"
            style={{ left: `${t.pct}%` }}
          >
            {t.label}
          </span>
        ))}
      </div>

      {/* Timeline bar */}
      <div
        ref={barRef}
        className="relative h-4 sm:h-5 bg-gray-800 rounded-full overflow-visible cursor-crosshair group"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onMouseDown={handleMouseDown}
      >
        {/* Inner bar (clips render inside, clipped) */}
        <div className="absolute inset-0 rounded-full overflow-hidden">
          {frontClips.map((clip) => (
            <div
              key={clip.filename}
              className="absolute top-0 h-full opacity-90 group-hover:opacity-100 transition-opacity"
              style={{
                left: `${toPercent(clip.startSecond)}%`,
                width: `${Math.max(0.15, toPercent(clip.endSecond) - toPercent(clip.startSecond))}%`,
                backgroundColor: TYPE_COLORS[clip.typeCode],
              }}
            />
          ))}

          {/* Playhead line */}
          <div
            className="absolute top-0 h-full w-px bg-white/60 z-10 pointer-events-none"
            style={{ left: `${scrubberPct}%` }}
          />
        </div>

        {/* Hover line (outside clip to show above rounded bar) */}
        {hover && (
          <div
            className="absolute top-0 h-full w-px bg-white/70 pointer-events-none z-20"
            style={{ left: `${hover.pct}%` }}
          />
        )}

        {/* Playhead circle (outside overflow-hidden so it's not clipped) */}
        <div
          className="absolute top-1/2 z-20 pointer-events-none -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-white shadow-lg ring-2 ring-purple-400"
          style={{ left: `${scrubberPct}%` }}
        />

        {/* Hover tooltip */}
        {hover && (
          <div
            className="absolute z-30 pointer-events-none flex flex-col items-center"
            style={{
              left: `clamp(80px, ${hover.pct}%, calc(100% - 80px))`,
              transform: 'translateX(-50%)',
              bottom: hover.clip ? 'calc(100% + 6px)' : 'calc(100% + 4px)',
            }}
          >
            {hover.clip && <TimelinePreview clip={hover.clip} sec={hover.sec} />}
            <div
              className="text-xs text-white px-2 py-1 rounded shadow-lg whitespace-nowrap font-mono"
              style={{
                backgroundColor: hover.clip ? TYPE_COLORS[hover.clip.typeCode] : '#374151',
                borderRadius: hover.clip ? '0 0 4px 4px' : '4px',
              }}
            >
              {formatHMS(hover.sec)}
              {hover.clip && ` · ${hover.clip.typeLabel}`}
            </div>
          </div>
        )}
      </div>

      {/* Current time + legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-[10px] sm:text-xs text-gray-400">
        <span className="font-mono">{formatHMS(currentRealSec)}</span>
        <span className="flex flex-wrap justify-end gap-2 sm:gap-3">
          {[
            { code: 'NO', label: 'Normal',  color: TYPE_COLORS.NO },
            { code: 'EV', label: 'Event',   color: TYPE_COLORS.EV },
            { code: 'PA', label: 'Parking', color: TYPE_COLORS.PA },
            { code: 'LA', label: 'Lapse',   color: TYPE_COLORS.LA },
          ].map(({ code, label, color }) => (
            <span key={code} className="flex items-center gap-1 whitespace-nowrap">
              <span className="inline-block w-2 h-2 rounded-sm" style={{ backgroundColor: color }} />
              {label}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}
