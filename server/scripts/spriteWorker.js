#!/usr/bin/env node
import { execFileSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { scanFolder, getUniqueDates } from '../scanVideos.js';

function usage() {
  console.log('Usage: node spriteWorker.js --folder <path> [--days 3] [--sample 2] [--w 320] [--h 180] [--tiles 10]');
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--folder') out.folder = argv[++i];
    else if (a === '--days') out.days = parseInt(argv[++i], 10);
    else if (a === '--sample') out.sample = parseInt(argv[++i], 10);
    else if (a === '--w') out.w = parseInt(argv[++i], 10);
    else if (a === '--h') out.h = parseInt(argv[++i], 10);
    else if (a === '--tiles') out.tiles = parseInt(argv[++i], 10);
  }
  return out;
}

(async function main() {
  const argv = parseArgs(process.argv.slice(2));
  if (!argv.folder) { usage(); process.exit(2); }
  const folder = path.resolve(argv.folder);
  if (!fs.existsSync(folder)) { console.error('Folder not found'); process.exit(1); }

  const days = argv.days || 3;
  const sample = argv.sample || 2;
  const w = argv.w || 320;
  const h = argv.h || 180;
  const tiles = argv.tiles || 10;

  const clips = scanFolder(folder);
  const dates = getUniqueDates(clips);
  if (!dates.length) { console.log('No dates found'); return; }

  // Precompute latest `days` dates (most recent)
  const toProcess = dates.slice(-days);
  console.log('Precompute sprite sheets for dates:', toProcess.join(', '));

  for (const d of toProcess) {
    console.log('Processing', d);
    try {
      execFileSync('node', [path.join(process.cwd(), 'server', 'scripts', 'generate-sprites.js'), '--folder', folder, '--date', d, '--sample', String(sample), '--w', String(w), '--h', String(h), '--tiles', String(tiles)], { stdio: 'inherit', timeout: 20 * 60 * 1000 });
    } catch (err) {
      console.error('Failed to generate sprites for', d, err?.message || err);
    }
  }

  console.log('Done.');
})();
