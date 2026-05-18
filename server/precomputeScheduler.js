import { spawn } from 'child_process';
import path from 'path';

let intervalId = null;
let lastSpawn = 0;

export function start(folder, opts = {}) {
  const days = opts.days || process.env.PRECOMPUTE_DAYS || '3';
  const intervalMs = parseInt(process.env.PRECOMPUTE_INTERVAL_MS || String(opts.intervalMs || 1000 * 60 * 60 * 6), 10);
  const script = path.join(process.cwd(), 'server', 'scripts', 'spriteWorker.js');

  function spawnOnce() {
    const now = Date.now();
    if (now - lastSpawn < 10000) return; // avoid thrash
    lastSpawn = now;
    try {
      const child = spawn('node', [script, '--folder', folder, '--days', String(days)], { detached: true, stdio: 'ignore' });
      child.unref();
      console.log('precomputeScheduler: spawned spriteWorker for', folder, 'days=', days);
    } catch (err) {
      console.error('precomputeScheduler spawn failed', err);
    }
  }

  // run immediately then on interval
  spawnOnce();
  if (intervalId) clearInterval(intervalId);
  intervalId = setInterval(spawnOnce, intervalMs);
  return { stop: () => { if (intervalId) clearInterval(intervalId); intervalId = null; } };
}

export function stop() { if (intervalId) { clearInterval(intervalId); intervalId = null; } }
