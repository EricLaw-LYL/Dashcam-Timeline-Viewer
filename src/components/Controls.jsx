export default function Controls({
  playing,
  muted,
  volume,
  speed,
  onPlay,
  onPause,
  onSkip,
  onMute,
  onVolume,
  onSpeed,
}) {
  const speeds = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 2, 4];
  const displayVolume = muted ? 0 : volume;

  const volumeIcon = displayVolume === 0 ? '🔇' : displayVolume < 0.5 ? '🔉' : '🔊';

  return (
    <div className="relative flex flex-col gap-2 px-3 sm:px-4 py-2 bg-gray-950 border-b border-gray-800 md:flex-row md:items-center md:gap-0">

      {/* Centre: skip-back | play/pause | skip-forward — absolutely centred */}
      <div className="flex items-center justify-center gap-1.5 sm:gap-2 md:absolute md:left-1/2 md:-translate-x-1/2">
        <button
          onClick={() => onSkip(-10)}
          className="text-gray-300 hover:text-white text-xs sm:text-sm font-mono px-1.5 sm:px-2 py-1 rounded hover:bg-gray-800 transition-colors"
          title="Back 10 seconds"
        >
          ↺ 10s
        </button>
        <button
          onClick={playing ? onPause : onPlay}
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-purple-600 hover:bg-purple-500 flex items-center justify-center text-white text-base sm:text-lg transition-colors shadow"
          title={playing ? 'Pause' : 'Play'}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <button
          onClick={() => onSkip(10)}
          className="text-gray-300 hover:text-white text-xs sm:text-sm font-mono px-1.5 sm:px-2 py-1 rounded hover:bg-gray-800 transition-colors"
          title="Forward 10 seconds"
        >
          10s ↻
        </button>
      </div>

      {/* Right: volume + speed */}
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 md:ml-auto md:justify-end">
        <div className="flex items-center gap-1.5">
          <button
            onClick={onMute}
            className="text-gray-300 hover:text-white text-base transition-colors"
            title={muted ? 'Unmute' : 'Mute'}
          >
            {volumeIcon}
          </button>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={displayVolume}
            onChange={(e) => onVolume(parseFloat(e.target.value))}
            className="w-16 sm:w-20 accent-purple-500 cursor-pointer"
            title={`Volume ${Math.round(displayVolume * 100)}%`}
          />
        </div>
        <div className="flex flex-wrap justify-center gap-1">
          {speeds.map((s) => (
            <button
              key={s}
              onClick={() => onSpeed(s)}
              className={`text-[10px] sm:text-xs px-1.5 sm:px-2 py-1 rounded font-mono transition-colors ${
                speed === s
                  ? 'bg-purple-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white'
              }`}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
