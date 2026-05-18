import { useState, useEffect, useMemo, useRef } from 'react';
import FolderPrompt from './components/FolderPrompt';
import DateNavigator from './components/DateNavigator';
import Timeline from './components/Timeline';
import VideoPlayer from './components/VideoPlayer';
import Controls from './components/Controls';
import SpeedDistribution from './components/SpeedDistribution';
import RouteMap from './components/RouteMap';
import ClipList from './components/ClipList';
import TripStats from './components/TripStats';

// UTC offsets from -12 to +14; Etc/GMT signs are inverted from display convention
const UTC_OFFSETS = Array.from({ length: 27 }, (_, i) => {
  const offset = i - 12; // -12 to +14
  const label = offset === 0 ? 'UTC+0' : offset > 0 ? `UTC+${offset}` : `UTC${offset}`;
  const iana = offset === 0 ? 'Etc/GMT' : offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${Math.abs(offset)}`;
  return { label, iana };
});

const detectSystemTimezone = () => {
  const offsetMin = -new Date().getTimezoneOffset(); // minutes east of UTC
  const offsetHr = Math.round(offsetMin / 60);
  if (offsetHr === 0) return 'Etc/GMT';
  if (offsetHr > 0) return `Etc/GMT-${offsetHr}`;
  return `Etc/GMT+${Math.abs(offsetHr)}`;
};

const DEMO_SPEED_CAP = 100; // km/h

function capSpeed(points) {
  return points.map((p) =>
    p.speed_kmh > DEMO_SPEED_CAP ? { ...p, speed_kmh: DEMO_SPEED_CAP } : p
  );
}

export default function App() {
  const [folderPath, setFolderPath] = useState(null);
  const [dates, setDates] = useState([]);
  const [selectedDate, setSelectedDate] = useState(null);
  const [clips, setClips] = useState([]);
  const [gpsData, setGpsData] = useState([]);
  const [allGpsData, setAllGpsData] = useState([]);
  const [currentRealSec, setCurrentRealSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [timezone, setTimezone] = useState(detectSystemTimezone);
  const [demoMode, setDemoMode] = useState(false);
  const [topHeightVh, setTopHeightVh] = useState(58);
  const isDragging = useRef(false);

  const handleDividerMouseDown = (e) => {
    e.preventDefault();
    isDragging.current = true;
    const onMove = (ev) => {
      if (!isDragging.current) return;
      const clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
      const vh = (clientY / window.innerHeight) * 100;
      setTopHeightVh(Math.min(85, Math.max(20, vh)));
    };
    const onUp = () => {
      isDragging.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
  };

  // Console API: setDemoMode(true/false)
  useEffect(() => {
    window.setDemoMode = (val) => setDemoMode(!!val);
    return () => { delete window.setDemoMode; };
  }, []);

  const displayGpsData = useMemo(
    () => (demoMode ? capSpeed(gpsData) : gpsData),
    [demoMode, gpsData]
  );
  const displayAllGpsData = useMemo(
    () => (demoMode ? capSpeed(allGpsData) : allGpsData),
    [demoMode, allGpsData]
  );

  const handleFolderSet = async (path) => {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderPath: path }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    setFolderPath(path);
  };

  useEffect(() => {
    if (!folderPath) return;
    fetch('/api/dates')
      .then((r) => r.json())
      .then((d) => {
        setDates(d);
        if (d.length) setSelectedDate(d[d.length - 1]);
      });
    fetch('/api/gps-all')
      .then((r) => r.json())
      .then(setAllGpsData)
      .catch(() => setAllGpsData([]));
  }, [folderPath]);

  useEffect(() => {
    if (!selectedDate) return;
    setPlaying(false);
    setClips([]);
    setGpsData([]);
    fetch(`/api/videos/${selectedDate}`)
      .then((r) => r.json())
      .then((c) => {
        setClips(c);
        const frontClips = c.filter((cl) => cl.cam === 'F');
        if (frontClips.length) setCurrentRealSec(frontClips[0].startSecond);
      });
    fetch(`/api/gps/${selectedDate}`)
      .then((r) => r.json())
      .then(setGpsData)
      .catch(() => setGpsData([]));
  }, [selectedDate]);

  const handleVolumeChange = (v) => {
    setVolume(v);
    if (v === 0) setMuted(true);
    else if (muted) setMuted(false);
  };

  if (!folderPath) return <FolderPrompt onSubmit={handleFolderSet} />;

  return (
    // h-[100dvh] fills the viewport on both desktop and mobile
    <div className="h-[100dvh] bg-gray-950 text-white flex flex-col overflow-hidden">

      {/* Top section — height controlled by drag divider */}
      <div className="relative z-10 flex flex-col overflow-visible shrink-0" style={{ height: `${topHeightVh}dvh` }}>

        {/* ① Date navigator + timezone selector */}
        <div className="flex items-center gap-2 pr-2">
          <div className="flex-1 min-w-0">
            <DateNavigator
              dates={dates}
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
            />
          </div>
          {/* Timezone stepper */}
          {(() => {
            const idx = UTC_OFFSETS.findIndex((o) => o.iana === timezone);
            const label = UTC_OFFSETS[idx]?.label ?? timezone;
            const step = (dir) => {
              const next = Math.max(0, Math.min(UTC_OFFSETS.length - 1, idx + dir));
              setTimezone(UTC_OFFSETS[next].iana);
            };
            const handleInput = (e) => {
              const raw = e.target.value.trim();
              const match = raw.match(/^UTC([+-]\d+)$|^UTC\+?0$/i);
              if (!match) return;
              const parsed = parseInt(raw.replace(/^UTC\+?/i, '') || '0', 10);
              const found = UTC_OFFSETS.find((o) => {
                const off = o.iana === 'Etc/GMT' ? 0 : parseInt(o.iana.replace('Etc/GMT', ''), 10) * -1;
                return off === parsed;
              });
              if (found) setTimezone(found.iana);
            };
            return (
              <div className="flex items-center gap-0.5 bg-gray-800 rounded px-1 py-0.5">
                <span className="text-[10px] text-gray-500 font-mono mr-0.5">🌐</span>
                <button
                  onClick={() => step(-1)}
                  disabled={idx <= 0}
                  className="text-gray-400 hover:text-white disabled:opacity-30 px-1 text-sm leading-none"
                >−</button>
                <input
                  type="text"
                  value={label}
                  onChange={handleInput}
                  className="w-14 text-center text-[10px] font-mono text-gray-200 bg-transparent outline-none"
                />
                <button
                  onClick={() => step(1)}
                  disabled={idx >= UTC_OFFSETS.length - 1}
                  className="text-gray-400 hover:text-white disabled:opacity-30 px-1 text-sm leading-none"
                >+</button>
              </div>
            );
          })()}
          {/* Demo mode badge */}
          {demoMode && (
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-red-600 text-white tracking-widest flex-shrink-0">
              DEMO
            </span>
          )}
        </div>

        {/* ② Video player — grows to fill remaining space in top section */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <VideoPlayer
            clips={clips}
            currentRealSec={currentRealSec}
            playing={playing}
            muted={muted}
            volume={volume}
            speed={speed}
            onTimeUpdate={setCurrentRealSec}
            onEnded={() => setPlaying(false)}
          />
        </div>

        {/* ③ Playback controls */}
        <Controls
          playing={playing}
          muted={muted}
          volume={volume}
          speed={speed}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onSkip={(delta) => setCurrentRealSec((s) => Math.max(0, s + delta))}
          onMute={() => setMuted((m) => !m)}
          onVolume={handleVolumeChange}
          onSpeed={setSpeed}
        />

        {/* ④ Timeline */}
        <Timeline
          clips={clips}
          currentRealSec={currentRealSec}
          selectedDate={selectedDate}
          onSeek={(sec) => {
            setCurrentRealSec(sec);
            setPlaying(true);
          }}
        />

      </div>

      {/* Drag divider */}
      <div
        onMouseDown={handleDividerMouseDown}
        onTouchStart={handleDividerMouseDown}
        className="relative z-20 h-2 bg-gray-800 hover:bg-indigo-500 cursor-row-resize flex items-center justify-center shrink-0 transition-colors group"
        title="Drag to resize"
      >
        <div className="w-10 h-1 rounded-full bg-gray-600 group-hover:bg-indigo-300 transition-colors" />
      </div>

      {/* ⑤ Bottom panel — Clip List | Speed Distribution | Trip Stats | Route Map */}
      <div className="relative z-0 flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden border-t border-gray-800">
        <div className="h-40 sm:h-auto sm:w-[22%] border-b sm:border-b-0 sm:border-r border-gray-800 flex-shrink-0 overflow-hidden">
          <ClipList
            clips={clips}
            currentRealSec={currentRealSec}
            onSeek={(sec) => {
              setCurrentRealSec(sec);
              setPlaying(true);
            }}
          />
        </div>
        <div className="h-40 sm:h-auto sm:w-[28%] border-b sm:border-b-0 sm:border-r border-gray-800 flex-shrink-0">
          <SpeedDistribution gpsData={displayGpsData} allGpsData={displayAllGpsData} />
        </div>
        <div className="h-40 sm:h-auto sm:w-[14%] border-b sm:border-b-0 sm:border-r border-gray-800 flex-shrink-0">
          <TripStats gpsData={displayGpsData} allGpsData={displayAllGpsData} />
        </div>
        <div className="flex-1 min-h-0">
          <RouteMap
            gpsData={displayGpsData}
            currentRealSec={currentRealSec}
            clips={clips}
            timezone={timezone}
            selectedDate={selectedDate}
            onSeek={(sec) => {
              setCurrentRealSec(sec);
              setPlaying(true);
            }}
          />
        </div>
      </div>
    </div>
  );
}
