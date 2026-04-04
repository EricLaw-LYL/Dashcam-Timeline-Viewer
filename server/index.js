import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
import { scanFolder, getUniqueDates, getClipsForDate, enrichDurations } from './scanVideos.js';
import { parseGPS, parseAllGPS } from './parseGPS.js';

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

let folderPath = null;
let cachedClips = null;

// ── Config ──────────────────────────────────────────────────────────────────

app.get('/api/config', (_req, res) => {
  res.json({ folderPath });
});

app.post('/api/config', (req, res) => {
  const { folderPath: fp } = req.body;
  if (!fp || !fs.existsSync(fp)) {
    return res.status(400).json({ error: 'Folder not found. Please check the path.' });
  }
  folderPath = fp;
  cachedClips = null;
  res.json({ ok: true });
});

// ── Clip data ────────────────────────────────────────────────────────────────

app.get('/api/dates', (_req, res) => {
  if (!folderPath) return res.status(400).json({ error: 'No folder configured' });
  if (!cachedClips) cachedClips = scanFolder(folderPath);
  res.json(getUniqueDates(cachedClips));
});

app.get('/api/videos/:date', (req, res) => {
  if (!folderPath) return res.status(400).json({ error: 'No folder configured' });
  if (!cachedClips) cachedClips = scanFolder(folderPath);

  const clips = enrichDurations(getClipsForDate(cachedClips, req.params.date));

  // Expose server URLs instead of raw file paths
  const safe = clips.map(({ filePath, ...clip }) => ({
    ...clip,
    videoUrl: `/api/video?p=${encodeURIComponent(filePath)}`,
    thumbnailUrl: `/api/thumbnail?p=${encodeURIComponent(filePath)}&t=3`,
  }));

  res.json(safe);
});

// ── GPS data ─────────────────────────────────────────────────────────────────

app.get('/api/gps/:date', (req, res) => {
  if (!folderPath) return res.status(400).json({ error: 'No folder configured' });
  const points = parseGPS(folderPath, req.params.date);
  res.json(points);
});

app.get('/api/gps-all', (_req, res) => {
  if (!folderPath) return res.status(400).json({ error: 'No folder configured' });
  res.json(parseAllGPS(folderPath));
});

// ── Video streaming (range-request aware) ────────────────────────────────────

app.get('/api/video', (req, res) => {
  const filePath = decodeURIComponent(req.query.p || '');
  if (!filePath || !folderPath || !filePath.startsWith(folderPath)) {
    return res.status(403).send('Forbidden');
  }
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
    const start = parseInt(startStr, 10);
    const end = endStr ? parseInt(endStr, 10) : fileSize - 1;
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': 'video/mp4',
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath).pipe(res);
  }
});

// ── Thumbnails ───────────────────────────────────────────────────────────────

const thumbCache = new Map();

app.get('/api/thumbnail', (req, res) => {
  const filePath = decodeURIComponent(req.query.p || '');
  const t = parseFloat(req.query.t) || 3;

  if (!filePath || !folderPath || !filePath.startsWith(folderPath)) {
    return res.status(403).send('Forbidden');
  }
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');

  const cacheKey = `${filePath}:${t}`;
  if (thumbCache.has(cacheKey)) {
    res.set('Content-Type', 'image/jpeg');
    return res.send(thumbCache.get(cacheKey));
  }

  try {
    const buf = execSync(
      `ffmpeg -ss ${t} -i "${filePath}" -frames:v 1 -vf scale=320:-1 -f image2 -vcodec mjpeg -loglevel quiet -`,
      { timeout: 10000, maxBuffer: 5 * 1024 * 1024 }
    );
    thumbCache.set(cacheKey, buf);
    res.set('Content-Type', 'image/jpeg');
    res.send(buf);
  } catch {
    res.status(500).send('Thumbnail failed');
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`Dashcam server → http://localhost:${PORT}`);
});
