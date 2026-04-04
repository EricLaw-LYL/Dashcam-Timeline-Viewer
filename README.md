# Dashcam Timeline Viewer

A local-first web app to browse 70Mai dashcam footage with a date picker, real-time timeline, GPS route map, speed analytics, and synced front/rear playback.

## Demo

[![Dashcam Timeline Viewer Demo](https://img.youtube.com/vi/xC1PG2rTfbc/maxresdefault.jpg)](https://www.youtube.com/watch?v=xC1PG2rTfbc)

## Screenshots

### Folder Setup
![Select folder prompt](<Screenshot/Select folder.png>)

### Main View
![Main app view](<Screenshot/App view.png>)

### Calendar Date Picker
![Calendar popup](<Screenshot/Calendar.png>)

## Features

- Date navigation with calendar highlighting for days that have footage
- Color-coded timeline by recording type: Normal, Event, Parking, Lapse
- Synchronized Front + Rear playback (both videos start together after loading)
- Lapse-aware timeline scaling (30x real-time expansion)
- Clip list with thumbnails, timestamps, and click-to-seek
- GPS route map with speed-gradient polyline and interactive hover tooltip
- Speed distribution histogram — compare today vs. all-time
- Trip stats — distance, average speed, and max speed for today and all-time
- UTC timezone selector with +/− stepper (auto-detects system timezone on load)
- Works on laptop and phone (same Wi-Fi network)

## Tech Stack

- Frontend: React + Vite
- Styling: Tailwind CSS
- Charts: Recharts
- Map: Leaflet
- Backend: Express (Node.js)
- Utilities: `react-day-picker`, `date-fns`
- Media tooling: `ffmpeg`, `ffprobe`

## Requirements

- Node.js 20+
- `ffmpeg` and `ffprobe` in your `PATH`
- A dashcam footage folder (example: `/Volumes/70Mai`)

## Quick Start

```bash
npm install
npm run dev
```

App URLs:

- Frontend: `http://localhost:5173`
- API server: `http://localhost:3001`

When prompted, enter your dashcam folder path.

## Use on Phone (same network)

```bash
npm run dev:host
```

Then open `http://<your-laptop-ip>:5173` on your phone.

## Scripts

- `npm run dev` - start frontend + backend locally
- `npm run dev:host` - start frontend in LAN mode + backend
- `npm run server` - backend only
- `npm run build` - production build
- `npm run lint` - lint project
- `npm run preview` - preview production build

## Supported Filename Format

`{TYPE}{YYYYMMDD}-{HHMMSS}-{SEQ}{CAM}.mp4`

- Type: `NO`, `EV`, `PA`, `LA`
- Camera: `F` (Front), `B` (Rear)

Example: `NO20260307-223845-000172F.mp4`

## Timeline Rules

### Normal/Event/Parking

- Timeline span follows video duration (typically around 3 minutes)

### Lapse (Timelapse)

- Lapse clips are interpreted as 30x timelapse
- Real-world span is computed as:

`real end = start timestamp + (video duration × 30)`

Example: a 1-minute lapse clip starting at `18:00` appears on timeline as `18:00-18:30`.

## API Overview

- `GET /api/config` - get selected footage folder
- `POST /api/config` - set footage folder
- `GET /api/dates` - list dates that contain clips
- `GET /api/videos/:date` - list clips for a date (includes `videoUrl` and `thumbnailUrl`)
- `GET /api/gps/:date` - GPS points for a specific date
- `GET /api/gps-all` - GPS points across all dates
- `GET /api/video?p=...` - range-aware MP4 streaming
- `GET /api/thumbnail?p=...&t=3` - generate thumbnail JPEG

## Compatibility

This app was built and tested against the **70Mai A800S** (2-channel: front + rear). The folder layout and GPS format are specific to that model.

It may work with other 70Mai models or dashcams from other brands, but you might need to adjust the expected folder structure or filename parsing in `server/scanVideos.js`. 3-channel models (front, interior, rear) would also need changes to the video player layout.

## Dashcam Folder Structure

```text
/Volumes/70Mai/
├── Event/
│   ├── Front/    # EV...F.mp4
│   └── Back/     # EV...B.mp4
├── Normal/
│   ├── Front/    # NO...F.mp4
│   └── Back/     # NO...B.mp4
├── Parking/
│   ├── Front/    # PA...F.mp4
│   └── Back/     # PA...B.mp4
├── Lapse/
│   └── Front/    # LA...F.mp4 (front-only timelapse)
├── GPSData*.txt  # GPS track files (parsed for route & speed data)
└── Photo/
    └── Front/
```

## Contributing

Issues and pull requests are welcome. For feature work, please open an issue first so scope and approach can be aligned.

## License

[MIT](./LICENSE) © EricLaw-LYL
