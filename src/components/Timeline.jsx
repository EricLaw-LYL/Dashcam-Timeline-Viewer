import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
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

function getRange(clips) {
  const front = clips.filter((c) => c.cam === 'F');
  if (!front.length) return { start: 0, end: 86400 };
  const start = Math.max(0, Math.min(...front.map((c) => c.startSecond)) - 600);
  const end = Math.min(86400, Math.max(...front.map((c) => c.endSecond)) + 600);
  return { start, end };
}

function TimelinePreview({ clip, sec }) {
  if (!clip) return null;
  const t = toVideoTime(clip, sec);
  const base = clip.thumbnailUrl ? clip.thumbnailUrl.replace(/t=[\d.]+/, `t=${t.toFixed(1)}`) : '';
  const dpi = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
  const w = Math.min(1024, Math.max(64, Math.round(160 * dpi)));
  const thumbUrl = base ? (base.match(/[?&]w=\d+/) ? base.replace(/([?&])w=\d+/, `$1w=${w}`) : `${base}&w=${w}`) : '';
  return (
    <img
      src={thumbUrl}
      alt=""
      className="w-28 h-10 sm:w-36 sm:h-12 object-cover bg-black rounded-t"
      loading="eager"
      decoding="async"
    />
  );
}

export default function Timeline({ clips, currentRealSec, onSeek, selectedDate }) {
  const barRef = useRef(null);
  const [hover, setHover] = useState(null); // { pct, sec, clip } | null
  const [barWidth, setBarWidth] = useState(0);
  const [manifest, setManifest] = useState(null);

  const frontClips = clips.filter((c) => c.cam === 'F');
  const { start: baseStart, end: baseEnd } = getRange(clips);
  const baseSpan = Math.max(1, baseEnd - baseStart);

  // Zoom (1 = full range). zoom > 1 zooms in (smaller visible span)
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef(null);

  // Visible window derived from base range, centered on currentRealSec when possible
  const viewSpan = Math.max(1, baseSpan / Math.max(1e-6, zoom));
  const centerSec = Math.min(Math.max(currentRealSec || (baseStart + baseEnd) / 2, baseStart), baseEnd);
  const viewStart = Math.max(baseStart, Math.min(baseEnd - viewSpan, centerSec - viewSpan / 2));
  const viewEnd = viewStart + viewSpan;

  const toPercent = (sec) => ((sec - viewStart) / viewSpan) * 100;
  const fromPercent = (pct) => viewStart + (pct / 100) * viewSpan;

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
  }, [frontClips, viewStart, viewSpan]);

  const handleMouseLeave = () => setHover(null);

  // Small client-side proxy status cache with polling and LRU semantics
  const proxyCacheRef = useRef(new Map()); // filePath -> { status, timer }
  useEffect(() => {
    return () => {
      // cleanup timers on unmount
      for (const v of proxyCacheRef.current.values()) {
        if (v.timer) clearInterval(v.timer);
      }
      proxyCacheRef.current.clear();
    };
  }, []);

  const prefetchProxy = useCallback((clip) => {
    if (!clip || !clip.proxyUrl) return;
    let filePath;
    try {
      filePath = new URL(clip.videoUrl, window.location.origin).searchParams.get('p');
    } catch (e) { return; }
    if (!filePath) return;

    const existing = proxyCacheRef.current.get(filePath);
    if (existing) {
      if (existing.status === 'ready' || existing.status === 'generating') return;
    }

    // mark as generating and enqueue
    const entry = { status: 'generating', timer: null };
    proxyCacheRef.current.set(filePath, entry);
    // enqueue generation
    fetch(`/api/preview-proxy?p=${encodeURIComponent(filePath)}`).catch(() => {});

    // poll status
    const deadline = Date.now() + 30000; // 30s timeout
    entry.timer = setInterval(async () => {
      try {
        if (Date.now() > deadline) {
          clearInterval(entry.timer);
          entry.timer = null;
          entry.status = 'missing';
          return;
        }
        const r = await fetch(`/api/preview-proxy/status?p=${encodeURIComponent(filePath)}`);
        if (!r.ok) return;
        const j = await r.json();
        if (j.status === 'ready') {
          clearInterval(entry.timer);
          entry.timer = null;
          entry.status = 'ready';
        }
      } catch (err) {
        // ignore transient errors
      }
    }, 1500);
  }, []);

  const handleMouseDown = useCallback((e) => {
    if (!barRef.current) return;
    const seek = (me) => {
      const pct = getPctFromEvent(me);
      const sec = fromPercent(pct);
      const hit = frontClips.find((c) => sec >= c.startSecond && sec < c.endSecond);
      if (hit) {
        prefetchProxy(hit);
        onSeek(sec);
      }
    };
    seek(e);
    const move = (me) => seek(me);
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }, [frontClips, fromPercent, getPctFromEvent, onSeek, prefetchProxy]);

  const draggingRef = useRef(false);
  const startPlayheadDrag = useCallback((e) => {
    e.stopPropagation();
    e.preventDefault();
    // prefetch proxy for initial position and neighbors
    try {
      const initPct = getPctFromEvent(e);
      const initSec = fromPercent(initPct);
      const initClip = frontClips.find((c) => initSec >= c.startSecond && initSec < c.endSecond);
      if (initClip) {
        prefetchProxy(initClip);
        const idx = frontClips.findIndex((c) => c.filename === initClip.filename);
        if (idx >= 0) {
          const prev = frontClips[idx - 1];
          const next = frontClips[idx + 1];
          if (prev) prefetchProxy(prev);
          if (next) prefetchProxy(next);
        }
      }
    } catch (err) {}

    draggingRef.current = true;
    const move = (me) => {
      if (!barRef.current) return;
      const rect = barRef.current.getBoundingClientRect();
      const pct = Math.max(0, Math.min(100, ((me.clientX - rect.left) / rect.width) * 100));
      const sec = fromPercent(pct);
      if (onSeek) onSeek(sec);
    };
    const up = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }, [fromPercent, onSeek, getPctFromEvent, frontClips, prefetchProxy]);

  useEffect(() => {
    if (!barRef.current) return undefined;
    const el = barRef.current;
    const update = () => setBarWidth(el.getBoundingClientRect().width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Keep the playhead centered in the visible scroller when zooming or when current time changes
  useEffect(() => {
    if (!scrollRef.current || !barRef.current) return;
    try {
      const container = scrollRef.current;
      const content = barRef.current;
      const sec = Math.min(Math.max(currentRealSec || (viewStart + viewEnd) / 2, viewStart), viewEnd);
      const leftPx = ((sec - viewStart) / viewSpan) * content.clientWidth;
      container.scrollLeft = Math.max(0, leftPx - container.clientWidth / 2);
    } catch (err) {
      // ignore
    }
  }, [zoom, barWidth, viewStart, viewSpan, currentRealSec]);

  // Fetch sprite manifest for selected date (if available)
  useEffect(() => {
    let mounted = true;
    if (!selectedDate) { setManifest(null); return; }
    fetch(`/api/sprites/${selectedDate}/manifest.json`).then((r) => {
      if (!mounted) return;
      if (!r.ok) { setManifest(null); return; }
      r.json().then((m) => { if (mounted) setManifest(m); }).catch(() => { if (mounted) setManifest(null); });
    }).catch(() => { if (mounted) setManifest(null); });
    return () => { mounted = false; };
  }, [selectedDate]);

  // Build a sampled, merged set of preview thumbnails to limit parallel loads.
  const previewItems = useMemo(() => {
    if (!barWidth || !frontClips.length || baseSpan <= 0) return [];
    const samplePx = 40; // aim for one thumbnail per ~40px
    const sampleCount = Math.min(Math.max(8, Math.floor(barWidth / samplePx)), 120);
    const perPct = 100 / sampleCount;
    const items = [];
    for (let i = 0; i < sampleCount; i++) {
      const leftPct = i * perPct;
      const midPct = leftPct + perPct / 2;
      const sec = fromPercent(midPct);
      const clip = frontClips.find((c) => sec >= c.startSecond && sec < c.endSecond);
      if (!clip) continue;
      const t = toVideoTime(clip, sec);
      items.push({ clip, leftPct, widthPct: perPct, t });
    }
    // Merge adjacent samples that point to the same clip to avoid duplicate requests
    const merged = [];
    for (const it of items) {
      if (!merged.length) merged.push({ ...it });
      else {
        const last = merged[merged.length - 1];
        if (last.clip.filename === it.clip.filename) {
          last.widthPct += it.widthPct;
        } else merged.push({ ...it });
      }
    }
    return merged;
  }, [barWidth, frontClips, viewStart, viewSpan]);

  const minTickGapPx = 52;
  const pxPerHour = viewSpan > 0 && barWidth > 0 ? (barWidth * 3600) / viewSpan : 0;
  const hourSteps = [1, 2, 3, 4, 6, 8, 12, 24];
  const hourStep = hourSteps.find((s) => pxPerHour * s >= minTickGapPx) ?? 24;

  // Hour tick marks with responsive spacing (within visible window)
  const ticks = [];
  const startHour = Math.ceil((viewStart / 3600) / hourStep) * hourStep;
  const endHour = Math.floor(viewEnd / 3600);
  for (let h = startHour; h <= endHour; h += hourStep) {
    const sec = h * 3600;
    if (sec >= viewStart && sec <= viewEnd) {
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

      {/* Timeline bar + preview (scrollable + zoomable) */}
      <div className="relative">
        {/* Zoom controls */}
        <div className="absolute right-2 top-0 z-40 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.25, +(z / 1.25).toFixed(2)))}
            className="bg-gray-700 text-white text-sm px-2 py-0.5 rounded"
            title="Zoom out"
          >-</button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(8, +(z * 1.25).toFixed(2)))}
            className="bg-gray-700 text-white text-sm px-2 py-0.5 rounded"
            title="Zoom in"
          >+</button>
        </div>

        {/* Scroll container holds both timeline and preview so playhead can cut across them */}
        <div ref={scrollRef} className="overflow-x-auto">
          <div
            ref={barRef}
            className="relative"
            style={{ width: `${Math.max(100, zoom * 100)}%` }}
          >
            {/* Timeline bar */}
            <div
              className="relative h-4 sm:h-5 bg-gray-800 rounded-full overflow-visible cursor-crosshair group"
              onMouseMove={handleMouseMove}
              onMouseLeave={handleMouseLeave}
              onMouseDown={handleMouseDown}
            >
              <div className="absolute inset-0 rounded-full overflow-hidden">
                {frontClips.map((clip) => (
                  <div
                    key={clip.filename}
                    className="absolute top-1/2 -translate-y-1/2 h-2 sm:h-3 opacity-90 group-hover:opacity-100 transition-opacity"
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

            {/* Dedicated preview strip below the timeline (inside scroll content) */}
            <div className="mt-2 h-12 sm:h-14 bg-gray-900 rounded overflow-hidden relative">
              <div className="relative h-full">
                {manifest && manifest.frames && manifest.frames.length ? (
                  manifest.frames.map((f, idx) => {
                    const leftPx = Math.round(((f.realSec - viewStart) / viewSpan) * barWidth);
                    const widthPx = Math.max(2, Math.round((manifest.sampleIntervalSec / viewSpan) * barWidth));
                    const pageIndex = typeof f.page === 'number' ? f.page : Math.floor(f.sampleIndex / (manifest.tilesPerPage || 1));
                    const tileIndex = typeof f.tileIndex === 'number' ? f.tileIndex : (f.sampleIndex % (manifest.tilesPerPage || 1));
                    const page = manifest.pages && manifest.pages[pageIndex] ? manifest.pages[pageIndex] : null;
                    const pageFile = page ? page.file : null;
                    const pageUrl = pageFile ? `/api/sprites/${selectedDate}/pages/${pageFile}` : `/api/sprites/${selectedDate}/frames/${f.file}`;
                    const columns = page ? page.columns : 1;
                    const bgSize = `${columns * widthPx}px auto`;
                    const bgPosX = `-${tileIndex * widthPx}px`;
                    return (
                      <div
                        key={`m-${idx}`}
                        className="absolute top-0 left-0 h-full bg-no-repeat bg-cover"
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                          backgroundImage: `url("${pageUrl}")`,
                          backgroundPosition: `${bgPosX} 0`,
                          backgroundSize: bgSize,
                        }}
                      />
                    );
                  })
                ) : (
                  previewItems.map((item, idx) => {
                    // request a width close to the rendered pixel width to reduce bytes
                    const base = item.clip.thumbnailUrl ? item.clip.thumbnailUrl.replace(/t=[\\d.]+/, `t=${item.t.toFixed(1)}`) : '';
                    const widthPx = Math.max(48, Math.round((item.widthPct / 100) * barWidth));
                    const dpi = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
                    const w = Math.min(1024, Math.max(64, Math.round(widthPx * dpi)));
                    const thumbUrl = base ? (base.match(/[?&]w=\\d+/) ? base.replace(/([?&])w=\\d+/, `$1w=${w}`) : `${base}&w=${w}`) : '';
                    return (
                      <img
                        key={`${item.clip.filename}-${idx}`}
                        src={thumbUrl}
                        alt=""
                        className="absolute top-0 left-0 h-full object-cover"
                        style={{ left: `${item.leftPct}%`, width: `${item.widthPct}%` }}
                        loading="lazy"
                        decoding="async"
                      />
                    );
                  })
                )}
              </div>
            </div>

            {/* Playhead (cuts across timeline and preview strip) - placed inside content so it scrolls */}
            <div
              onMouseDown={startPlayheadDrag}
              className="absolute z-50 pointer-events-auto -translate-x-1/2 flex flex-col items-center"
              style={{ left: `${scrubberPct}%`, top: 0, height: '100%' }}
            >
              <div style={{ width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderBottom: '10px solid #ef4444' }} />
              <div style={{ width: '2px', background: '#ef4444', flex: 1, minHeight: '1px' }} />
            </div>
          </div>
        </div>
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
