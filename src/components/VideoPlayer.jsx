import { useRef, useEffect, useCallback, useState } from 'react';
import { findClipAtTime, toVideoTime, toRealSec, getNextClip } from '../hooks/useVideoSync';

function VideoPanel({ label, children }) {
  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col">
      <p
        className="text-2xl sm:text-3xl font-black tracking-widest mb-1 px-1 flex-none"
        style={{ fontFamily: "'Orbitron', sans-serif", color: '#a78bfa' }}
      >
        {label}
      </p>
      {/* flex-1 min-h-0 lets the video box shrink with the container */}
      <div className="flex-1 min-h-0 bg-gray-900 rounded-lg overflow-hidden flex items-center justify-center">
        {children}
      </div>
    </div>
  );
}

function Placeholder({ label }) {
  return (
    <div className="w-full h-full flex items-center justify-center">
      <span className="text-gray-600 text-sm">{label}</span>
    </div>
  );
}

export default function VideoPlayer({
  clips,
  currentRealSec,
  playing,
  muted,
  volume,
  speed,
  onTimeUpdate,
  onEnded,
}) {
  const frontRef = useRef(null);
  const backRef = useRef(null);
  const lastReportedSec = useRef(currentRealSec);

  // Refs kept in sync so event handlers never close over stale values
  const playingRef = useRef(playing);
  const activeBackClipRef = useRef(null);
  const frontReadyRef = useRef(false);
  const backReadyRef = useRef(false);

  const frontClips = clips.filter((c) => c.cam === 'F');
  const backClips = clips.filter((c) => c.cam === 'B');

  const frontClip = findClipAtTime(frontClips, 'F', currentRealSec);
  const backClip = findClipAtTime(backClips, 'B', currentRealSec);
  const activeBackClip = frontClip?.isLapse ? null : backClip;

  // Local src state so we only point the <video> at a proxy when it's ready
  const [frontSrc, setFrontSrc] = useState(null);
  const [backSrc, setBackSrc] = useState(null);

  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { activeBackClipRef.current = activeBackClip; }, [activeBackClip]);

  // Reset ready flags whenever a clip changes so we wait for both to reload
  useEffect(() => { frontReadyRef.current = false; }, [frontClip?.filename]);
  useEffect(() => { backReadyRef.current = false; }, [activeBackClip?.filename]);

  // Play both videos only when all required videos are ready
  const attemptSyncPlay = useCallback(() => {
    if (!playingRef.current) return;
    if (!frontReadyRef.current) return;
    if (activeBackClipRef.current && !backReadyRef.current) return;
    frontRef.current?.play().catch(() => {});
    if (activeBackClipRef.current) backRef.current?.play().catch(() => {});
  }, []);

  // Manage proxy-aware src for front clip
  useEffect(() => {
    let cancelled = false;
    let pollTimer = null;
    if (!frontClip) { setFrontSrc(null); return; }
    const filePath = new URL(frontClip.videoUrl, window.location.origin).searchParams.get('p');
    const statusUrl = `/api/preview-proxy/status?p=${encodeURIComponent(filePath)}`;
    const proxyUrl = `/api/preview-proxy?p=${encodeURIComponent(filePath)}`;

    async function init() {
      try {
        const r = await fetch(statusUrl);
        if (r.ok) {
          const js = await r.json();
          if (js.status === 'ready') {
            if (!cancelled) setFrontSrc(proxyUrl);
            if (playingRef.current) attemptSyncPlay();
            return;
          }
        }
      } catch (err) {
        // ignore
      }
      // fallback to original video and enqueue generation
      if (!cancelled) setFrontSrc(frontClip.videoUrl);
      fetch(proxyUrl).catch(() => {});

      const deadline = Date.now() + 30000; // poll up to 30s
      pollTimer = setInterval(async () => {
        if (cancelled) return;
        if (Date.now() > deadline) { clearInterval(pollTimer); pollTimer = null; return; }
        try {
          const r2 = await fetch(statusUrl);
          if (r2.ok) {
            const js2 = await r2.json();
            if (js2.status === 'ready') {
              if (!cancelled) setFrontSrc(proxyUrl);
              if (playingRef.current) attemptSyncPlay();
              clearInterval(pollTimer); pollTimer = null;
            }
          }
        } catch (e) {}
      }, 2000);
    }

    init();
    return () => { cancelled = true; if (pollTimer) clearInterval(pollTimer); };
  }, [frontClip, attemptSyncPlay]);

  // Manage proxy-aware src for back clip (similar to front)
  useEffect(() => {
    let cancelled = false;
    let pollTimer = null;
    if (!activeBackClip) { setBackSrc(null); return; }
    const filePath = new URL(activeBackClip.videoUrl, window.location.origin).searchParams.get('p');
    const statusUrl = `/api/preview-proxy/status?p=${encodeURIComponent(filePath)}`;
    const proxyUrl = `/api/preview-proxy?p=${encodeURIComponent(filePath)}`;

    async function init() {
      try {
        const r = await fetch(statusUrl);
        if (r.ok) {
          const js = await r.json();
          if (js.status === 'ready') {
            if (!cancelled) setBackSrc(proxyUrl);
            return;
          }
        }
      } catch (err) {}
      if (!cancelled) setBackSrc(activeBackClip.videoUrl);
      fetch(proxyUrl).catch(() => {});

      const deadline = Date.now() + 30000;
      pollTimer = setInterval(async () => {
        if (cancelled) return;
        if (Date.now() > deadline) { clearInterval(pollTimer); pollTimer = null; return; }
        try {
          const r2 = await fetch(statusUrl);
          if (r2.ok) {
            const js2 = await r2.json();
            if (js2.status === 'ready') {
              if (!cancelled) setBackSrc(proxyUrl);
              clearInterval(pollTimer); pollTimer = null;
            }
          }
        } catch (e) {}
      }, 2000);
    }

    init();
    return () => { cancelled = true; if (pollTimer) clearInterval(pollTimer); };
  }, [activeBackClip]);

  // Seek when currentRealSec changes externally (within same clip)
  useEffect(() => {
    const vid = frontRef.current;
    if (!vid || !frontClip) return;
    const targetVidTime = toVideoTime(frontClip, currentRealSec);
    const fromExternal = Math.abs(currentRealSec - lastReportedSec.current) > 0.3;
    if (fromExternal && Math.abs(vid.currentTime - targetVidTime) > 0.5) {
      vid.currentTime = targetVidTime;
    }
  }, [currentRealSec, frontClip]);

  useEffect(() => {
    const vid = backRef.current;
    if (!vid || !activeBackClip) return;
    const targetVidTime = toVideoTime(activeBackClip, currentRealSec);
    const fromExternal = Math.abs(currentRealSec - lastReportedSec.current) > 0.3;
    if (fromExternal && Math.abs(vid.currentTime - targetVidTime) > 0.5) {
      vid.currentTime = targetVidTime;
    }
  }, [currentRealSec, activeBackClip]);

  useEffect(() => {
    if (playing) {
      attemptSyncPlay();
    } else {
      frontRef.current?.pause();
      backRef.current?.pause();
    }
  }, [playing, activeBackClip, attemptSyncPlay]);

  useEffect(() => {
    if (frontRef.current) frontRef.current.muted = muted;
    if (backRef.current) backRef.current.muted = true;
  }, [muted]);

  useEffect(() => {
    if (frontRef.current) frontRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (frontRef.current) frontRef.current.playbackRate = speed;
    if (backRef.current) backRef.current.playbackRate = speed;
  }, [speed]);

  const handleFrontLoaded = () => {
    const vid = frontRef.current;
    if (!vid || !frontClip) return;
    vid.currentTime = toVideoTime(frontClip, currentRealSec);
    vid.volume = volume;
    vid.muted = muted;
    vid.playbackRate = speed;
    frontReadyRef.current = true;
    attemptSyncPlay();
  };

  const handleBackLoaded = () => {
    const vid = backRef.current;
    if (!vid || !activeBackClip) return;
    vid.currentTime = toVideoTime(activeBackClip, currentRealSec);
    vid.muted = true;
    vid.playbackRate = speed;
    backReadyRef.current = true;
    attemptSyncPlay();
  };

  const handleFrontTimeUpdate = () => {
    const vid = frontRef.current;
    if (!vid || !frontClip) return;
    const realSec = toRealSec(frontClip, vid.currentTime);
    lastReportedSec.current = realSec;
    onTimeUpdate(realSec);
  };

  const handleFrontEnded = () => {
    const next = getNextClip(frontClips, 'F', frontClip);
    if (next) onTimeUpdate(next.startSecond);
    else onEnded();
  };

  return (
    <div className="h-full flex flex-col sm:flex-row gap-2 px-3 py-2 bg-black min-h-0">
      <VideoPanel label="FRONT">
        {frontClip ? (
          <video
            ref={frontRef}
            key={`${frontClip.filename}-${frontSrc ? 'proxy' : 'orig'}`}
            src={frontSrc || frontClip.videoUrl}
            className="w-full h-full object-contain"
            onLoadedMetadata={handleFrontLoaded}
            onTimeUpdate={handleFrontTimeUpdate}
            onEnded={handleFrontEnded}
            onError={() => {
              // If proxy errored or wasn't usable, fallback to original source
              if (frontRef.current && frontRef.current.src !== frontClip.videoUrl) {
                try { frontRef.current.src = frontClip.videoUrl; } catch (err) {}
                setFrontSrc(frontClip.videoUrl);
              }
            }}
            playsInline
          />
        ) : (
          <Placeholder label="No footage" />
        )}
      </VideoPanel>

      <VideoPanel label="REAR">
        {activeBackClip ? (
          <video
            ref={backRef}
            key={`${activeBackClip.filename}-${backSrc ? 'proxy' : 'orig'}`}
            src={backSrc || activeBackClip.videoUrl}
            className="w-full h-full object-contain"
            onLoadedMetadata={handleBackLoaded}
            onError={() => {
              if (backRef.current && backRef.current.src !== activeBackClip.videoUrl) {
                try { backRef.current.src = activeBackClip.videoUrl; } catch (e) {}
                setBackSrc(activeBackClip.videoUrl);
              }
            }}
            playsInline
            muted
          />
        ) : (
          <Placeholder label={frontClip?.isLapse ? 'Lapse — Front only' : 'No footage'} />
        )}
      </VideoPanel>
    </div>
  );
}

