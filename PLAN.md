# Dashcam Timeline Viewer — Implementation Plan

## Overview
A local web app to view 70Mai dashcam videos from an SD card (`/Volumes/70Mai`) with synchronized front+rear playback, a color-coded timeline, and a date navigator. Works on both laptop (localhost) and phone (local Wi-Fi network).

## File Naming Convention
`{TYPE}{YYYYMMDD}-{HHMMSS}-{SEQ}{CAM}.mp4`

| Prefix | Type    |
|--------|---------|
| `NO`   | Normal  |
| `EV`   | Event   |
| `PA`   | Parking |
| `LA`   | Lapse   |

Camera suffix: `F` = Front, `B` = Back  
Clips are approximately 3 minutes each.

---

## Tech Stack

| Layer      | Tool                  | Purpose                                      |
|------------|-----------------------|----------------------------------------------|
| Backend    | Node.js + Express     | Scan SD card, serve JSON API + stream videos |
| Frontend   | React + Vite          | UI framework, fast dev server                |
| Styling    | Tailwind CSS          | Responsive layout (laptop + phone)           |
| Calendar   | react-day-picker      | Date picker with highlighted dates           |
| Dates      | date-fns              | Date parsing and formatting                  |

---

## Key Assumptions & Decisions

| Topic | Decision |
|-------|----------|
| Lapse timelapse factor | Fixed **30×** (dashcam spec). Real-world duration = `videoDuration × 30`. Max clip is 3 min = 90 min real time |
| Lapse timeline sizing | Use `ffprobe` to get actual video duration, multiply by 30 for real-world span |
| Clip List | One row per clip (Front only for thumbnail). Front+Rear are treated as a pair |
| SD card path | **Asked at startup** — user enters folder path when the app first loads |
| Timestamps | **Toronto summer time (EDT, UTC−4)** — display in local EDT |



```
Dashcam Timeline Viewer/
├── server/
│   ├── index.js          ← Express server (API + static video serving)
│   └── scanVideos.js     ← Parses SD card filenames → structured JSON
├── src/
│   ├── main.jsx
│   ├── App.jsx           ← Root component, global state
│   └── components/
│       ├── DateNavigator.jsx   ← < Mar 16, 2026 > arrows + calendar popup
│       ├── Timeline.jsx        ← Color-coded, scrubable 24h timeline bar
│       ├── VideoPlayer.jsx     ← Dual front/rear <video> elements
│       └── Controls.jsx        ← Play/Pause, ±10s, Mute, Speed
│   └── hooks/
│       └── useVideoSync.js     ← Keeps front+rear clips in sync
├── package.json
└── vite.config.js
```

---

## API Design

| Endpoint                  | Response                                                      |
|---------------------------|---------------------------------------------------------------|
| `GET /api/dates`          | `["20260301", "20260307", ...]` — all dates with footage     |
| `GET /api/videos/:date`   | Array of clip objects `{ type, cam, startTime, path, seq }` |
| `GET /videos/*`           | Streams MP4 file from SD card                                |

---

## Features

### 1. Date Navigator
- `< Mar 16, 2026 >` — arrows jump to previous/next day with footage
- Click the date → opens calendar popup
- Calendar highlights only dates that have video footage

### 2. Color-Coded Timeline
- Horizontal bar representing the full day (00:00–24:00)
- Clip segments colored by type:
  - 🔵 **Normal** — blue
  - 🔴 **Event** — red
  - 🟠 **Parking** — orange
  - 🟣 **Lapse** — purple
- Gaps (no footage) shown as **grey** and are **not clickable/seekable**
- Only segments with footage are interactive; clicking seeks to that clip
- **Lapse time scaling**: Lapse clips are timelapse at 30× speed — the file's start timestamp plus `(video duration × 30)` gives the real-world end time. The timeline segment is positioned and sized by real time, not file duration. e.g. a 1-min lapse file starting at 18:00 occupies 18:00–18:30 on the timeline. Playback speed is automatically set to 30× when a lapse clip is active so the video progresses in sync with the timeline scrubber.

### 3. Dual Video Player
- Front and Rear cameras displayed side-by-side
- **Lapse clips have Front only** — Rear panel shows a placeholder when a Lapse clip is active
- Both videos stay synchronized via `useVideoSync` hook

### 4. Playback Controls
- Play / Pause
- Jump back 10 seconds
- Jump forward 10 seconds
- Mute toggle
- Playback speed: 0.5× / 1× / 2×

### 5. Clip List Panel
- Vertical scrollable list below the timeline
- Each row shows:
  - Thumbnail (extracted from video)
  - Start time (`hh:mm:ss`)
  - Type badge (Normal / Event / Parking / Lapse)
  - Camera (Front / Rear)
- Hover/scroll to preview thumbnail
- Click a row to jump to that clip on the timeline and begin playback

### 6. Cross-device Access
Run the dev server on laptop → access from phone on same Wi-Fi:
```
http://192.168.x.x:5173
```

---

## Build Order

| # | Task                          | Notes                                              |
|---|-------------------------------|----------------------------------------------------|
| 1 | Scaffold project              | Vite + React, Tailwind, Express, react-day-picker  |
| 2 | Server: scan + API            | `/api/dates`, `/api/videos/:date`, `/videos/*`     |
| 3 | Date Navigator component      | Arrows + calendar, highlighted dates               |
| 4 | Timeline component            | Color-coded segments, click-to-seek                |
| 5 | Dual Video Player component   | Front + Rear `<video>` elements                    |
| 6 | Playback Controls component   | Play/Pause/±10s/Mute/Speed; auto 30× for lapse clips   |
| 7 | Clip List Panel component     | Thumbnails, time, type badge, click-to-seek             |
| 8 | `useVideoSync` hook           | Clip boundary transitions, seeking, lapse speed adjust  |
| 9 | App.jsx integration           | Wire all state and components together                  |
| 10 | Mobile-responsive polish     | Stack layout on small screens, touch-friendly           |

---

## Phase 2 (Future)

### GPS & Speed Extraction
- The dashcam burns speed and GPS (lat/lng) data as an overlay on the bottom of each video frame
- Use OCR or dedicated 70Mai data extraction tools to parse this per-frame data out of the video
- Store as a time-series dataset per clip: `{ timestamp, lat, lng, speed }`

### Route Map View
- Display a map (e.g. Mapbox or Leaflet + OpenStreetMap) showing the driven route for a selected day
- Color the route as a gradient based on speed (e.g. green = slow, red = fast)
- Hovering the route scrubs the timeline to the matching moment

### Location-Based Video Search
- Allow users to draw a region on the map or click a point to find all clips that passed through that area
- Results shown in the clip list panel, filterable by date range

