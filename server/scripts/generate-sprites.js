#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { scanFolder, getClipsForDate } from '../scanVideos.js';

function usage() {
  console.log(`Usage: node generate-sprites.js --folder <path-to-dashcam-root> --date YYYYMMDD [--sample 2] [--w 320] [--h 180] [--tiles 10]`);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--folder') out.folder = argv[++i];
    else if (a === '--date') out.date = argv[++i];
    else if (a === '--sample') out.sample = parseInt(argv[++i], 10);
    else if (a === '--w') out.w = parseInt(argv[++i], 10);
    else if (a === '--h') out.h = parseInt(argv[++i], 10);
    else if (a === '--tiles') out.tiles = parseInt(argv[++i], 10);
  }
  return out;
}

(async function main() {
  const argv = parseArgs(process.argv.slice(2));
  if (!argv.folder || !argv.date) {
    usage();
    process.exit(2);
  }

  const folderPath = path.resolve(argv.folder);
  if (!fs.existsSync(folderPath)) {
    console.error('Folder not found:', folderPath);
    process.exit(1);
  }

  const date = argv.date;
  const sampleInterval = argv.sample || 2;
  const tileW = argv.w || 320;
  const tileH = argv.h || 180;
  const tilesPerPage = argv.tiles || 10;

  const outDir = path.join(process.cwd(), 'thumb_cache', 'daily', date);
  const framesDir = path.join(outDir, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });

  console.log('Scanning clips...');
  const clipsAll = scanFolder(folderPath);
  const clips = getClipsForDate(clipsAll, date).filter((c) => c.cam === 'F');
  if (!clips.length) {
    console.error('No front-camera clips found for date', date);
    process.exit(1);
  }

  const startSec = Math.min(...clips.map((c) => c.startSecond));
  const endSec = Math.max(...clips.map((c) => c.endSecond));

  console.log(`Generating thumbnails for ${date}: ${Math.round((endSec - startSec) / 3600)}h span, sample ${sampleInterval}s`);

  const frames = [];
  let idx = 0;

  for (let sec = startSec; sec < endSec; sec += sampleInterval) {
    const mid = sec + sampleInterval / 2;
    // find clip containing this real-world second
    const clip = clips.find((c) => mid >= c.startSecond && mid < c.endSecond);
    if (!clip) continue;

    const elapsed = mid - clip.startSecond;
    const videoTime = clip.isLapse ? elapsed / 30 : elapsed;

    const outFile = path.join(framesDir, `frame-${String(idx).padStart(6, '0')}.jpg`);

    try {
      // Extract a single frame using ffmpeg. Scale to tileW width and crop center to tileW x tileH.
      const vf = `scale=${tileW}:-1,crop=${tileW}:${tileH}`;
      execFileSync('ffmpeg', ['-ss', String(videoTime), '-i', clip.filePath, '-frames:v', '1', '-vf', vf, '-q:v', '3', '-y', outFile], { stdio: 'ignore', timeout: 30000, maxBuffer: 50 * 1024 * 1024 });
      frames.push({ sampleIndex: idx, realSec: Math.round(mid), clipFilename: clip.filename, file: path.join('frames', path.basename(outFile)) });
      if (idx % 50 === 0) console.log(`  frames: ${idx}`);
      idx += 1;
    } catch (err) {
      console.error('  failed to extract frame at', mid, 'from', clip.filename, err?.message || err);
      // continue; skip this sample
    }
  }

  // Pack frames into sprite pages to reduce HTTP requests
  const totalFrames = frames.length;
  const pages = [];
  if (totalFrames > 0) {
    const pageCount = Math.ceil(totalFrames / tilesPerPage);
    for (let pi = 0; pi < pageCount; pi++) {
      const start = pi * tilesPerPage;
      const count = Math.min(tilesPerPage, totalFrames - start);
      const outPage = path.join(outDir, `page-${pi}.jpg`);
      try {
        console.log(`Packing page ${pi} (samples ${start}..${start + count - 1})`);
        // Use ffmpeg to read the numbered frames and output a tiled page (count x 1)
        execFileSync('ffmpeg', ['-start_number', String(start), '-i', path.join(framesDir, 'frame-%06d.jpg'), '-frames:v', String(count), '-vf', `tile=${count}x1`, '-q:v', '3', '-y', outPage], { stdio: 'ignore', timeout: 120000, maxBuffer: 200 * 1024 * 1024 });
        pages.push({ file: path.basename(outPage), startSample: start, count, columns: count });
      } catch (err) {
        console.error('  failed to pack page', pi, err?.message || err);
      }
    }

    // Annotate frames with page/tile indices
    for (let i = 0; i < frames.length; i++) {
      const pageIndex = Math.floor(i / tilesPerPage);
      const tileIndex = i % tilesPerPage;
      frames[i].page = pageIndex;
      frames[i].tileIndex = tileIndex;
    }
  }

  const manifest = {
    date,
    sampleIntervalSec: sampleInterval,
    tile: { w: tileW, h: tileH },
    tilesPerPage,
    pages,
    frames,
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('Wrote manifest with', frames.length, 'frames and', pages.length, 'pages to', path.join(outDir, 'manifest.json'));
  console.log('Done.');
})();
