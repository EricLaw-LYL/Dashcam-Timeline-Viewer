# Dashcam Timeline Viewer

A local-first web app to browse 70Mai dashcam footage with a date picker, real-time timeline, and synced front/rear playback.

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
- Synchronized Front + Rear playback
- Lapse-aware timeline scaling (30x real-time expansion)
- Clip list with thumbnails, timestamps, and click-to-seek
- Works on laptop and phone (same Wi-Fi network)

## Tech Stack

- Frontend: React + Vite
- Styling: Tailwind CSS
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
- `GET /api/video?p=...` - range-aware MP4 streaming
- `GET /api/thumbnail?p=...&t=3` - generate thumbnail JPEG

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
└── Photo/
    └── Front/
```

## Roadmap (Phase 2)

- Extract speed and GPS (lat/lng) from burned-in overlay text
- Render route map with speed gradient
- Search/filter clips by location

## Contributing

Issues and pull requests are welcome. For feature work, please open an issue first so scope and approach can be aligned.

## License

[MIT](./LICENSE) © EricLaw-LYL
