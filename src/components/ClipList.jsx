import { useRef, useEffect } from 'react';
import { findClipAtTime } from '../hooks/useVideoSync';

function formatTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const TYPE_COLORS = {
  NO: 'bg-blue-600',
  EV: 'bg-red-600',
  PA: 'bg-orange-500',
  LA: 'bg-purple-600',
};

export default function ClipList({ clips, currentRealSec, onSeek }) {
  const frontClips = clips
    .filter((c) => c.cam === 'F')
    .sort((a, b) => a.startSecond - b.startSecond);

  const activeClip = findClipAtTime(frontClips, 'F', currentRealSec);
  const activeRef = useRef(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeClip?.filename]);

  if (!frontClips.length) {
    return (
      <div className="min-h-[20dvh] flex items-center justify-center text-gray-600 text-sm border-t border-gray-800">
        No clips for this day
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 flex flex-col border-t border-gray-800">
      <p className="text-xs text-gray-500 px-4 py-2 font-mono uppercase tracking-wider flex-shrink-0">
        Clips — {frontClips.length} recordings
      </p>
      <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-hide divide-y divide-gray-800/60">
        {frontClips.map((clip) => {
          const isActive = activeClip?.filename === clip.filename;
          return (
            <button
              key={clip.filename}
              ref={isActive ? activeRef : null}
              onClick={() => onSeek(clip.startSecond)}
              className={`w-full min-w-0 flex items-center gap-3 px-4 py-2 text-left transition-colors ${
                isActive ? 'bg-gray-800' : 'hover:bg-gray-900'
              }`}
            >
              {/* Thumbnail */}
              <div className="w-24 h-14 flex-shrink-0 rounded-md overflow-hidden bg-gray-800">
                <img
                  src={clip.thumbnailUrl}
                  alt=""
                  className="w-full h-full object-cover"
                  loading="lazy"
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
              </div>

              {/* Info */}
              <div className="flex flex-col gap-1.5 min-w-0">
                <span className="text-white font-mono text-sm tracking-wide">
                  {formatTime(clip.startSecond)}
                </span>
                <span
                  className={`text-xs text-white px-2 py-0.5 rounded font-semibold w-fit ${
                    TYPE_COLORS[clip.typeCode] ?? 'bg-gray-600'
                  }`}
                >
                  {clip.typeLabel}{clip.isLapse ? ' ×30' : ''}
                </span>
              </div>

              {isActive && (
                <span className="ml-auto text-purple-400 text-xs font-semibold">▶ NOW</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
