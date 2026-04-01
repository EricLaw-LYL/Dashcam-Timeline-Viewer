import { useState, useEffect, useRef } from 'react';
import FolderPrompt from './components/FolderPrompt';
import DateNavigator from './components/DateNavigator';
import Timeline from './components/Timeline';
import VideoPlayer from './components/VideoPlayer';
import Controls from './components/Controls';
import SpeedDistribution from './components/SpeedDistribution';
import RouteMap from './components/RouteMap';
import ClipList from './components/ClipList';

const TIMEZONES = [
  'America/Toronto',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Vancouver',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Australia/Sydney',
];

export default function App() {
  const [folderPath, setFolderPath] = useState(null);
  const [dates, setDates] = useState([]);
  const [selectedDate, setSelectedDate] = useState(null);
  const [clips, setClips] = useState([]);
  const [gpsData, setGpsData] = useState([]);
  const [currentRealSec, setCurrentRealSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [timezone, setTimezone] = useState('America/Toronto');
  const [tzOpen, setTzOpen] = useState(false);
  const tzRef = useRef(null);

  useEffect(() => {
    if (!tzOpen) return;
    const handler = (e) => {
      if (tzRef.current && !tzRef.current.contains(e.target)) setTzOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [tzOpen]);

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

      {/* Top section — flex column capped at 4/5 viewport; video shrinks to fit */}
      <div className="relative z-10 shrink min-h-0 max-h-[80dvh] flex flex-col overflow-visible">

        {/* ① Date navigator + timezone selector */}
        <div className="flex items-center gap-2 pr-2">
          <div className="flex-1 min-w-0">
            <DateNavigator
              dates={dates}
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
            />
          </div>
          {/* Timezone picker */}
          <div className="relative flex-shrink-0" ref={tzRef}>
            <button
              onClick={() => setTzOpen((o) => !o)}
              className="text-[10px] font-mono text-gray-400 hover:text-white px-2 py-1 rounded bg-gray-800 hover:bg-gray-700 transition-colors whitespace-nowrap"
            >
              🌐 {timezone.split('/')[1] ?? timezone}
            </button>
            {tzOpen && (
              <div className="absolute right-0 top-full mt-1 z-50 bg-gray-900 border border-gray-700 rounded shadow-xl overflow-hidden">
                {TIMEZONES.map((tz) => (
                  <button
                    key={tz}
                    onClick={() => { setTimezone(tz); setTzOpen(false); }}
                    className={`block w-full text-left px-3 py-1.5 text-xs font-mono hover:bg-gray-700 whitespace-nowrap ${tz === timezone ? 'text-purple-400' : 'text-gray-300'}`}
                  >
                    {tz}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ② Video player — explicit stable height, shrinks on tiny screens */}
        <div className="h-[45dvh] shrink overflow-hidden">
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
          onSeek={(sec) => {
            setCurrentRealSec(sec);
            setPlaying(true);
          }}
        />

      </div>

      {/* ⑤ Bottom panel — Clip List | Speed Distribution | Route Map */}
      <div className="relative z-0 flex-1 min-h-[20dvh] flex flex-col sm:flex-row overflow-hidden border-t border-gray-800">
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
          <SpeedDistribution gpsData={gpsData} />
        </div>
        <div className="flex-1 min-h-0">
          <RouteMap
            gpsData={gpsData}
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
