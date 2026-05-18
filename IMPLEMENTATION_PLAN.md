Hybrid Implementation Plan: Sprite + Proxy (Editor-like Scrubbing)

Overview

Goal
Make timeline scrubbing feel smooth and immediate by:
- Rendering timeline preview thumbnails instantly (sprite sheets + manifest)
- Providing low-bitrate "proxy" clips for near-editor scrubbing in the active region

This hybrid approach gives fast visual feedback (sprites) and responsive playback when the user actually scrubs/playbacks a clip (proxies).

Progress status (updated 2026-05-18):
- Client: timeline preview strip, draggable playhead, 16:9 thumbnails, horizontal scroll + zoom, playhead drag-to-scrub, and thumbnail sampling fixes implemented.
- Client: proxy prefetch with in-memory status cache (LRU-style) and neighbor prefetch when dragging/clicking implemented.
- Server: preview proxy endpoint is non-blocking; previewQueue worker implemented to generate proxies in background; precomputeScheduler added to periodically run spriteWorker; cacheManager scheduled to cleanup old/oversized cache entries.
- Remaining work: end-to-end integration tests, refine cache eviction policies (MAX_CACHE_GB), and UI polish (spacing, zoom sensitivity).


Where files live
- Sprite pages + manifest: ./thumb_cache/daily/{YYYYMMDD}/manifest.json and page-<N>.jpg
- Proxies: ./thumb_cache/proxy/{clipFilename}.mp4

Manifest schema (example)

{
  "date": "20260517",
  "sampleIntervalSec": 2,
  "tile": { "w": 320, "h": 180 },
  "tilesPerPage": 10,
  "pages": [
    { "file": "page-0.jpg", "startSample": 0, "count": 100 },
    { "file": "page-1.jpg", "startSample": 100, "count": 100 }
  ]
}

Mapping time -> tile
- dayStart = local midnight epoch for that date
- sampleIndex = Math.round((realSec - dayStart) / sampleIntervalSec)
- pageIndex = Math.floor(sampleIndex / tilesPerPage)
- tileIndex = sampleIndex % tilesPerPage
- tile pixel X = tileIndex * tile.w

Sprite generation (per-day)

1. Choose sampleIntervalSec (default 2s). Compute total samples across the day or by concatenating per-clip samples.
2. For each sample time (realSec) find clip that contains it and compute videoTime = toVideoTime(clip, realSec).
3. Extract frame with ffmpeg (example):
   ffmpeg -ss ${videoTime} -i "${filePath}" -frames:v 1 -vf "scale=${tileW}:-1, crop=${tileW}:${tileH}" -q:v 3 frame-%06d.jpg
   (Alternative: extract frames to folder then use ImageMagick/ffmpeg to pack pages: montage or ffmpeg -pattern_type glob -i 'frames/*.jpg' -tile 10x -geometry +0+0 page-0.jpg)
4. Pack frames into pages (page size = tilesPerPage tiles per page). Write manifest.json linking pages and sample ranges.

Important: ensure frames are produced as 16:9 tiles (tile.w x tile.h). Use center-crop to maintain composition.

Proxy generation (per-clip, on-demand)

- Create a low-bitrate, low-res proxy to enable frequent-keyframe seeking and small bytes to download:
  ffmpeg -i in.mp4 -c:v libx264 -b:v 600k -vf "scale=640:-1" -g 30 -keyint_min 30 -sc_threshold 0 -preset veryfast -movflags +faststart proxy.mp4
- Generate proxies on-demand and cache to ./thumb_cache/proxy/. Proxies are smaller and faster to seek.

Server endpoints

- GET /api/sprites/:date/manifest.json -> serve manifest if exists (200) or 404 if missing
- GET /api/sprites/:date/page-:n.jpg -> serve sprite page image
- GET /api/preview-proxy?p=... -> serve cached proxy with range support (same range logic as /api/video)
- /api/thumbnail (fallback) remains for on-demand single-frame extraction

Background worker

- Implement server/scripts/spriteWorker.js to:
  * Build a queue of precompute jobs for days
  * Respect PRECOMPUTE_DAYS (default 3) and MAX_CONCURRENT_JOBS
  * Prioritize current day, then neighbors
  * Persist partial output safely (tmp -> rename)

Client changes (timeline)

1. On day load: fetch /api/sprites/:date/manifest.json. If exists, render preview strip using CSS background-image + background-position per page to avoid per-frame requests.
2. Map realSec -> page/tile using manifest; render tile by setting container element background-image to page URL and background-position to show tile.
3. Playhead: render vertical playhead line that spans both timeline bar and preview strip (z-index above both). Make it draggable: mousedown start drag, move -> onSeek, mouseup stop.
4. Prefetch: keep manifest in memory; prefetch proxies for the clip under the playhead and +/-1 clip when user starts drag or playback.
5. Thumbnails must be 16:9 and sampled by time (midpoint of sample window) — fix lapse clips by sampling according to toVideoTime(clip, realSec), not first frame.
6. Keep existing horizontal scroll + zoom UI; ensure content is backed by sprite pages so panning is image-only.

Acceptance criteria

- Timeline preview renders from sprites with minimal network (≤1 page request per ~3200px) and perceived instant response when panning.
- Scrubbing to a clip that has a proxy loaded responds within ~200-400ms on LAN.
- All preview tiles are 16:9, lapse clips sampled by time, and long lapse thumbnails are fixed.

Testing

- Unit test: manifest mapping functions that compute page/tile from realSec
- Integration: generate sprites for a sample day and verify UI renders pages and tile positions
- Stress: test precompute worker with concurrent jobs and cache eviction

Todos (high-level)

- sprite-manifest: Define manifest schema and mapping
- sprite-generator: Script to extract frames and compose sprite pages
- sprite-endpoint: Serve manifest and pages from ./thumb_cache/daily/{date}
- background-worker: queue + precompute policy for latest N days
- proxy-generator: on-demand proxy creation for a clip
- proxy-endpoint: serve proxy with range support
- client-sprite-consumer: client changes to render sprites and tile mapping
- client-proxy-prefetch: prefetch proxies for active clip(s)
- thumbnail-16-9: ensure generated thumbnails are 16:9 and sampled by time
- playhead-drag: make playhead draggable and autoscroll while dragging
- timeline-css-fix: ensure consistent bar heights and alignment
- zoom-scroll-ui: finalize +/- zoom UI and scrollbar behaviour

Config knobs

- PRECOMPUTE_DAYS=3
- SAMPLE_INTERVAL_SEC=2
- TILE_W=320
- TILE_H=180
- TILES_PER_PAGE=10
- MAX_CONCURRENT_JOBS=2
- MAX_CACHE_GB=10

Next steps

1. Review plan and confirm PRECOMPUTE_DAYS and resource limits
2. Implement sprite-manifest & sprite-generator (server)
3. Implement client-sprite-consumer and timeline UI fixes
4. Optionally implement proxy-generator for hot regions


