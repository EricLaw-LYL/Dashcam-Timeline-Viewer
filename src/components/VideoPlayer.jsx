import { useRef, useEffect, useCallback } from 'react';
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
            key={frontClip.filename}
            src={frontClip.videoUrl}
            className="w-full h-full object-contain"
            onLoadedMetadata={handleFrontLoaded}
            onTimeUpdate={handleFrontTimeUpdate}
            onEnded={handleFrontEnded}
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
            key={activeBackClip.filename}
            src={activeBackClip.videoUrl}
            className="w-full h-full object-contain"
            onLoadedMetadata={handleBackLoaded}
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

