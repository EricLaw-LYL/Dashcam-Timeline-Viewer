import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const THUMB_CACHE_DIR = path.join(process.cwd(), 'thumb_cache');
const PROXY_DIR = path.join(THUMB_CACHE_DIR, 'proxy');
if (!fs.existsSync(PROXY_DIR)) fs.mkdirSync(PROXY_DIR, { recursive: true });

const MAX_CONCURRENT = Math.max(1, parseInt(process.env.MAX_CONCURRENT_PROXIES || '1', 10));

const queue = [];
const jobs = new Map(); // key -> job
let runningCount = 0;

function keyFor(filePath) {
  return encodeURIComponent(filePath);
}
function proxyPath(filePath) {
  return path.join(PROXY_DIR, `${keyFor(filePath)}.mp4`);
}

function enqueue(filePath) {
  const key = keyFor(filePath);
  const proxyFile = proxyPath(filePath);

  // If already produced, return done
  if (fs.existsSync(proxyFile)) {
    const job = { status: 'done', filePath, proxyFile, finishedAt: Date.now() };
    jobs.set(key, job);
    return job;
  }

  if (jobs.has(key)) return jobs.get(key);

  const job = { status: 'queued', filePath, proxyFile, createdAt: Date.now(), startedAt: null, finishedAt: null, error: null };
  jobs.set(key, job);
  queue.push(job);
  processQueue();
  return job;
}

function getStatus(filePath) {
  const key = keyFor(filePath);
  const p = proxyPath(filePath);
  if (fs.existsSync(p)) return { status: 'done', proxyFile: p };
  if (jobs.has(key)) return jobs.get(key);
  return { status: 'missing' };
}

function processQueue() {
  // Start as many jobs as allowed by MAX_CONCURRENT
  while (runningCount < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    if (!job) break;

    // If the file got produced meanwhile, mark done
    if (fs.existsSync(job.proxyFile)) {
      job.status = 'done';
      job.finishedAt = Date.now();
      continue;
    }

    runningCount++;
    job.status = 'running';
    job.startedAt = Date.now();

    const args = [
      '-y',
      '-i', job.filePath,
      '-c:v', 'libx264',
      '-b:v', '600k',
      '-vf', 'scale=640:-1',
      '-g', '30',
      '-keyint_min', '30',
      '-sc_threshold', '0',
      '-preset', 'veryfast',
      '-movflags', '+faststart',
      job.proxyFile,
    ];

    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });

    child.stderr.on('data', (d) => {
      // Optional: parse progress output here for future improvements
      // const s = String(d);
    });

    child.on('error', (err) => {
      job.status = 'error';
      job.error = String(err);
      job.finishedAt = Date.now();
      try { if (fs.existsSync(job.proxyFile)) fs.unlinkSync(job.proxyFile); } catch (e) {}
      runningCount--;
      // Continue processing remaining jobs
      setImmediate(processQueue);
    });

    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(job.proxyFile)) {
        job.status = 'done';
      } else {
        job.status = 'error';
        job.error = `exit:${code}`;
        try { if (fs.existsSync(job.proxyFile)) fs.unlinkSync(job.proxyFile); } catch (e) {}
      }
      job.finishedAt = Date.now();
      runningCount--;
      setImmediate(processQueue);
    });
  }
}

export default { enqueue, getStatus, _queue: queue, _jobs: jobs, processQueue };
