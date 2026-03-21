import { useState, useEffect } from 'react';
import FolderPrompt from './components/FolderPrompt';
import DateNavigator from './components/DateNavigator';
import Timeline from './components/Timeline';
import VideoPlayer from './components/VideoPlayer';
import Controls from './components/Controls';
import ClipList from './components/ClipList';

export default function App() {
  const [folderPath, setFolderPath] = useState(null);
  const [dates, setDates] = useState([]);
  const [selectedDate, setSelectedDate] = useState(null);
  const [clips, setClips] = useState([]);
  const [currentRealSec, setCurrentRealSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState(1);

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
    fetch(`/api/videos/${selectedDate}`)
      .then((r) => r.json())
      .then((c) => {
        setClips(c);
        const frontClips = c.filter((cl) => cl.cam === 'F');
        if (frontClips.length) setCurrentRealSec(frontClips[0].startSecond);
      });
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

        {/* ① Video player — explicit stable height, shrinks on tiny screens */}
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

        {/* ② Playback controls */}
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

        {/* ③ Date navigator */}
        <DateNavigator
          dates={dates}
          selectedDate={selectedDate}
          onDateChange={setSelectedDate}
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

      {/* ⑤ Clip list — takes remaining space, at least 1/5 viewport */}
      <div className="relative z-0 flex-1 min-h-[20dvh] flex flex-col overflow-hidden">
        <ClipList
          clips={clips}
          currentRealSec={currentRealSec}
          onSeek={(sec) => {
            setCurrentRealSec(sec);
            setPlaying(true);
          }}
        />
      </div>
    </div>
  );
}
