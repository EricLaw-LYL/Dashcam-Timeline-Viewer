Title: Timeline preview strip, playhead drag, sprite proxies, and cache cleanup

Summary

This change implements a hybrid sprite+proxy preview workflow and several UI improvements to the timeline:

- Dedicated 16:9 preview strip below the timeline; aligned colour bars
- Playhead replaced with triangular marker + vertical cut line; draggable to scrub
- Horizontal scrolling and +/- zoom controls on the timeline
- Preview thumbnails sampled by time (fixes lapse thumbnails)
- Sprite manifest support and sprite page endpoints (server)
- Non-blocking preview-proxy pipeline: /api/preview-proxy enqueues proxy generation; /api/preview-proxy/status reports readiness
- previewQueue worker to generate low-bitrate proxies in background
- precomputeScheduler to run spriteWorker periodically (configurable PRECOMPUTE_DAYS)
- cacheManager to enforce TTL and MAX_CACHE_GB cleanup
- Client prefetch: prefetch proxy for playhead clip ± neighbors while dragging/clicking

Testing

- npm run build (done) — confirmed client builds
- npm test (runs server/manifest_mapping.test.js) — tests pass
- Start dev server: npm run dev
- POST /api/config {"folderPath":"/path/to/dashcam"}
- Open UI, pick date, drag playhead; observe thumb cache at ./thumb_cache and proxy generation/status

Notes & next steps

- Proxy generation requires ffmpeg in PATH.
- /api/preview-proxy currently enqueues jobs; in heavy load consider increasing MAX_CONCURRENT_PROXIES and refining eviction policy.
- Remaining: integration tests (sprite pages + client rendering), UI polish and performance tuning.

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>
