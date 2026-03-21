import { execSync } from 'child_process';
import { readdirSync, existsSync } from 'fs';
import path from 'path';

const TYPE_INFO = {
  NO: { typeLabel: 'Normal',  color: '#3b82f6' },
  EV: { typeLabel: 'Event',   color: '#ef4444' },
  PA: { typeLabel: 'Parking', color: '#f97316' },
  LA: { typeLabel: 'Lapse',   color: '#a855f7' },
};

const DIRS = [
  { subdir: 'Normal/Front',  typeCode: 'NO', cam: 'F' },
  { subdir: 'Normal/Back',   typeCode: 'NO', cam: 'B' },
  { subdir: 'Event/Front',   typeCode: 'EV', cam: 'F' },
  { subdir: 'Event/Back',    typeCode: 'EV', cam: 'B' },
  { subdir: 'Parking/Front', typeCode: 'PA', cam: 'F' },
  { subdir: 'Parking/Back',  typeCode: 'PA', cam: 'B' },
  { subdir: 'Lapse/Front',   typeCode: 'LA', cam: 'F' },
];

const LAPSE_MULTIPLIER = 30;
const DEFAULT_CLIP_DURATION = 180; // 3 minutes

const durationCache = new Map();

function getVideoDuration(filePath) {
  if (durationCache.has(filePath)) return durationCache.get(filePath);
  try {
    const result = execSync(
      `ffprobe -v quiet -show_entries format=duration -of csv=p=0 "${filePath}"`,
      { encoding: 'utf8', timeout: 10000 }
    ).trim();
    const duration = parseFloat(result);
    durationCache.set(filePath, duration);
    return isNaN(duration) ? DEFAULT_CLIP_DURATION : duration;
  } catch {
    return DEFAULT_CLIP_DURATION;
  }
}

function parseFilename(filename) {
  const match = filename.match(/^(NO|EV|PA|LA)(\d{8})-(\d{6})-(\d+)([FB])\.mp4$/i);
  if (!match) return null;
  const [, typeCode, date, time, seq, cam] = match;
  return { typeCode: typeCode.toUpperCase(), date, time, seq, cam: cam.toUpperCase() };
}

// Returns seconds since midnight for "HHMMSS"
function timeToSeconds(time) {
  return parseInt(time.slice(0, 2)) * 3600 +
         parseInt(time.slice(2, 4)) * 60 +
         parseInt(time.slice(4, 6));
}

export function scanFolder(folderPath) {
  const clips = [];

  for (const { subdir, typeCode, cam } of DIRS) {
    const fullDir = path.join(folderPath, subdir);
    if (!existsSync(fullDir)) continue;

    let files;
    try {
      files = readdirSync(fullDir).filter(f => f.toLowerCase().endsWith('.mp4'));
    } catch {
      continue;
    }

    for (const filename of files) {
      const parsed = parseFilename(filename);
      if (!parsed) continue;

      const filePath = path.join(fullDir, filename);
      const isLapse = typeCode === 'LA';
      const videoDuration = isLapse ? getVideoDuration(filePath) : DEFAULT_CLIP_DURATION;
      const realDuration = isLapse ? videoDuration * LAPSE_MULTIPLIER : videoDuration;
      const startSecond = timeToSeconds(parsed.time);

      clips.push({
        typeCode,
        ...TYPE_INFO[typeCode],
        cam,
        date: parsed.date,
        time: parsed.time,
        seq: parsed.seq,
        filename,
        filePath,
        videoDuration,
        realDuration,
        startSecond,
        endSecond: startSecond + realDuration,
        isLapse,
      });
    }
  }

  return clips;
}

export function getUniqueDates(clips) {
  return [...new Set(clips.map(c => c.date))].sort();
}

export function getClipsForDate(clips, date) {
  return clips
    .filter(c => c.date === date)
    .sort((a, b) => a.startSecond - b.startSecond);
}

// Fix non-lapse clip durations using gap-to-next-clip (avoids overlap bug
// caused by hardcoded 180s when consecutive clips are closer together).
export function enrichDurations(clips) {
  const byCam = {};
  for (const clip of clips) {
    if (!byCam[clip.cam]) byCam[clip.cam] = [];
    byCam[clip.cam].push(clip);
  }
  for (const cam in byCam) {
    byCam[cam].sort((a, b) => a.startSecond - b.startSecond);
  }

  return clips.map(clip => {
    const sameCam = byCam[clip.cam];
    const idx = sameCam.findIndex(c => c.filename === clip.filename);
    const next = sameCam[idx + 1];

    if (clip.isLapse) {
      const baseRealDuration = clip.videoDuration * LAPSE_MULTIPLIER;
      const gapToNext = next ? Math.max(0, next.startSecond - clip.startSecond) : baseRealDuration;
      const realDuration = Math.min(baseRealDuration, gapToNext);

      return {
        ...clip,
        realDuration,
        endSecond: clip.startSecond + realDuration,
      };
    }

    const gapToNext = next
      ? Math.max(0, next.startSecond - clip.startSecond)
      : DEFAULT_CLIP_DURATION;
    const videoDuration = Math.min(DEFAULT_CLIP_DURATION, gapToNext);

    return {
      ...clip,
      videoDuration,
      realDuration: videoDuration,
      endSecond: clip.startSecond + videoDuration,
    };
  });
}
