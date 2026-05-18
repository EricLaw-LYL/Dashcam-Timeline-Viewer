import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
import { scanFolder, getUniqueDates, getClipsForDate, enrichDurations } from './scanVideos.js';
import { parseGPS, parseAllGPS } from './parseGPS.js';
import previewQueue from './previewQueue.js';
import { scheduleCacheCleanup } from './cacheManager.js';
import { start as startPrecomputeScheduler } from './precomputeScheduler.js';

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

let folderPath = null;
let cachedClips = null;

// Allow pre-configured folder via env (useful for demo/hosted deployments)
if (process.env.FOLDER_PATH) {
  folderPath = process.env.FOLDER_PATH;
  cachedClips = null;
  console.log('Starting with configured folder from FOLDER_PATH');
  const precomputeOnStart = process.env.PRECOMPUTE_ON_START || 'false';
  if (precomputeOnStart === '1' || precomputeOnStart === 'true') {
    try {
      startPrecomputeScheduler(folderPath, { days: process.env.PRECOMPUTE_DAYS || '3' });
      console.log('Started precompute scheduler at startup');
    } catch (err) {
      console.error('Failed to start precompute scheduler at startup', err);
    }
  }
}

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

  // Optionally trigger background precompute worker when config is set
  try {
    const precomputeOnConfig = process.env.PRECOMPUTE_ON_CONFIG || 'false';
    if (precomputeOnConfig === '1' || precomputeOnConfig === 'true') {
      startPrecomputeScheduler(folderPath, { days: process.env.PRECOMPUTE_DAYS || '3' });
      console.log('Started precompute scheduler (config trigger)');
    }
  } catch (err) {
    console.error('Failed to start precompute scheduler', err);
  }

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
    proxyUrl: `/api/preview-proxy?p=${encodeURIComponent(filePath)}`,
    thumbnailUrl: `/api/thumbnail?p=${encodeURIComponent(filePath)}&t=3&w=320`,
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
const THUMB_CACHE_DIR = path.join(process.cwd(), 'thumb_cache');
if (!fs.existsSync(THUMB_CACHE_DIR)) fs.mkdirSync(THUMB_CACHE_DIR, { recursive: true });
// start periodic cache cleanup (removes old/oversized thumbnails & proxies)
scheduleCacheCleanup();

app.get('/api/thumbnail', (req, res) => {
  const filePath = decodeURIComponent(req.query.p || '');
  const t = parseFloat(req.query.t) || 3;
  const w = parseInt(req.query.w, 10) || 320;

  if (!filePath || !folderPath || !filePath.startsWith(folderPath)) {
    return res.status(403).send('Forbidden');
  }
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');

  const cacheKey = `${filePath}:${t}:${w}`;
  const cacheFilename = path.join(THUMB_CACHE_DIR, encodeURIComponent(cacheKey) + '.jpg');

  // Serve from disk cache if present
  if (fs.existsSync(cacheFilename)) {
    res.set('Content-Type', 'image/jpeg');
    return fs.createReadStream(cacheFilename).pipe(res);
  }

  // Serve from in-memory cache if available
  if (thumbCache.has(cacheKey)) {
    res.set('Content-Type', 'image/jpeg');
    return res.send(thumbCache.get(cacheKey));
  }

  try {
    const tileH = Math.max(1, Math.round((w * 9) / 16));
    const vf = `scale=${w}:-1,crop=${w}:${tileH}`;
    const buf = execSync(
      `ffmpeg -ss ${t} -i "${filePath}" -frames:v 1 -vf "${vf}" -f image2 -vcodec mjpeg -loglevel quiet -`,
      { timeout: 15000, maxBuffer: 20 * 1024 * 1024 }
    );

    // Attempt to persist to disk atomically
    try {
      const tmpFile = cacheFilename + '.tmp';
      fs.writeFileSync(tmpFile, buf);
      fs.renameSync(tmpFile, cacheFilename);
    } catch (writeErr) {
      // ignore write errors and continue (still send the buffer)
      console.error('thumb cache write failed', writeErr);
    }

    thumbCache.set(cacheKey, buf);
    res.set('Content-Type', 'image/jpeg');
    res.send(buf);
  } catch (err) {
    console.error('thumbnail error', err);
    res.status(500).send('Thumbnail failed');
  }
});

// Sprites / precomputed preview assets
app.get('/api/sprites/:date/manifest.json', (req, res) => {
  const date = req.params.date;
  const dir = path.join(THUMB_CACHE_DIR, 'daily', date);
  const mf = path.join(dir, 'manifest.json');
  if (!fs.existsSync(mf)) return res.status(404).json({ error: 'No manifest' });
  return res.sendFile(mf);
});

app.get('/api/sprites/:date/frames/:name', (req, res) => {
  const date = req.params.date;
  const name = req.params.name;
  const dir = path.join(THUMB_CACHE_DIR, 'daily', date, 'frames');
  const filePath = path.join(dir, name);
  if (!filePath.startsWith(dir) || !fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Content-Type', 'image/jpeg');
  return res.sendFile(filePath);
});

app.get('/api/sprites/:date/pages/:name', (req, res) => {
  const date = req.params.date;
  const name = req.params.name;
  const dir = path.join(THUMB_CACHE_DIR, 'daily', date);
  const filePath = path.join(dir, name);
  if (!filePath.startsWith(dir) || !fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.set('Content-Type', 'image/jpeg');
  return res.sendFile(filePath);
});

// Preview proxy (on-demand, non-blocking)
app.get('/api/preview-proxy', (req, res) => {
  const filePath = decodeURIComponent(req.query.p || '');
  if (!filePath || !folderPath || !filePath.startsWith(folderPath)) {
    return res.status(403).send('Forbidden');
  }
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');

  const proxyDir = path.join(THUMB_CACHE_DIR, 'proxy');
  if (!fs.existsSync(proxyDir)) fs.mkdirSync(proxyDir, { recursive: true });
  const proxyFile = path.join(proxyDir, `${encodeURIComponent(filePath)}.mp4`);

  // If proxy already exists, serve with range support
  if (fs.existsSync(proxyFile)) {
    const stat = fs.statSync(proxyFile);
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
      return fs.createReadStream(proxyFile, { start, end }).pipe(res);
    }

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
    });
    return fs.createReadStream(proxyFile).pipe(res);
  }

  // Not yet available — enqueue generation and respond 202
  const job = previewQueue.enqueue(filePath);
  return res.status(202).json({ status: job.status });
});

// Proxy status endpoint
app.get('/api/preview-proxy/status', (req, res) => {
  const filePath = decodeURIComponent(req.query.p || '');
  if (!filePath || !folderPath || !filePath.startsWith(folderPath)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const st = previewQueue.getStatus(filePath);
  if (st.status === 'done') return res.json({ status: 'ready', url: `/api/preview-proxy?p=${encodeURIComponent(filePath)}` });
  return res.json({ status: st.status || 'missing', error: st.error || null });
});

// ── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`Dashcam server → http://localhost:${PORT}`);
});
