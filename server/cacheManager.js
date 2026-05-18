import fs from 'fs';
import path from 'path';

const THUMB_CACHE_DIR = path.join(process.cwd(), 'thumb_cache');

function getAllFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir);
  for (const e of entries) {
    const p = path.join(dir, e);
    let stat;
    try { stat = fs.statSync(p); } catch (err) { continue; }
    if (stat.isFile()) out.push({ path: p, size: stat.size, mtime: stat.mtimeMs });
    else if (stat.isDirectory()) getAllFiles(p, out);
  }
  return out;
}

function cleanupOnce() {
  try {
    const maxGb = Math.max(0, parseFloat(process.env.MAX_CACHE_GB || '10'));
    const maxBytes = maxGb * 1024 * 1024 * 1024;
    const ttlDays = Math.max(0, parseInt(process.env.CACHE_TTL_DAYS || '60', 10));
    const ttlMs = ttlDays * 24 * 60 * 60 * 1000;

    if (!fs.existsSync(THUMB_CACHE_DIR)) return;

    let files = getAllFiles(THUMB_CACHE_DIR);
    const now = Date.now();

    // Remove files older than TTL first
    let removed = 0;
    if (ttlDays > 0) {
      for (const f of files) {
        if (now - f.mtime > ttlMs) {
          try { fs.unlinkSync(f.path); removed++; } catch (e) {}
        }
      }
      // refresh file list
      files = getAllFiles(THUMB_CACHE_DIR);
    }

    // Enforce max size
    let total = files.reduce((s, f) => s + f.size, 0);
    if (maxBytes > 0 && total > maxBytes) {
      files.sort((a, b) => a.mtime - b.mtime);
      for (const f of files) {
        if (total <= maxBytes) break;
        try { fs.unlinkSync(f.path); total -= f.size; removed++; } catch (e) {}
      }
    }

    if (removed) console.log(`cacheManager: removed ${removed} files, remaining size ${Math.round(total / 1024)} KB`);
  } catch (err) {
    console.error('cacheManager cleanup error', err);
  }
}

export function scheduleCacheCleanup(intervalMs = 1000 * 60 * 60 * 6) {
  // run at startup then on interval (default every 6h)
  cleanupOnce();
  setInterval(cleanupOnce, intervalMs);
}
