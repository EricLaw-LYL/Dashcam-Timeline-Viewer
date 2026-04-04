import { readdirSync, readFileSync, existsSync } from 'fs';
import path from 'path';

const COLUMNS = [
  'timestamp', 'status', 'lat', 'lng',
  'bearing_centideg', 'speed_cm_s',
  'accel_x', 'accel_y', 'accel_z',
  'filename', 'flag1', 'flag2', 'flag3',
];

function readGPSFiles(folderPath) {
  if (!existsSync(folderPath)) return [];
  let gpsFiles;
  try {
    gpsFiles = readdirSync(folderPath)
      .filter((f) => /^GPSData.*\.txt$/i.test(f))
      .map((f) => path.join(folderPath, f));
  } catch {
    return [];
  }
  return gpsFiles;
}

function parseRows(gpsFiles, datePredicate) {
  const points = [];
  for (const filePath of gpsFiles) {
    let lines;
    try {
      lines = readFileSync(filePath, 'utf8').split('\n');
    } catch {
      continue;
    }
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('$')) continue;
      const parts = line.split(',');
      if (parts.length !== COLUMNS.length) continue;
      const row = {};
      for (let i = 0; i < COLUMNS.length; i++) row[COLUMNS[i]] = parts[i].trim();
      if (row.status !== 'A') continue;
      if (datePredicate && !datePredicate(row.filename.slice(2, 10))) continue;

      const timestamp = parseInt(row.timestamp, 10);
      const lat = parseFloat(row.lat);
      const lng = parseFloat(row.lng);
      const bearing_deg = parseFloat(row.bearing_centideg) / 100;
      const speed_kmh = (parseFloat(row.speed_cm_s) / 100) * 3.6;
      if (isNaN(timestamp) || isNaN(lat) || isNaN(lng) || isNaN(bearing_deg) || isNaN(speed_kmh)) continue;
      points.push({ timestamp, lat, lng, bearing_deg, speed_kmh, filename: row.filename });
    }
  }
  points.sort((a, b) => a.timestamp - b.timestamp);
  return points;
}

/**
 * Parse GPS points for a specific date (YYYYMMDD).
 * Each point: { timestamp, lat, lng, bearing_deg, speed_kmh, filename }
 */
export function parseGPS(folderPath, date) {
  const files = readGPSFiles(folderPath);
  if (!files.length) return [];
  return parseRows(files, (fileDate) => fileDate === date);
}

/**
 * Parse all GPS points across every date.
 * Each point: { timestamp, lat, lng, bearing_deg, speed_kmh, filename }
 */
export function parseAllGPS(folderPath) {
  const files = readGPSFiles(folderPath);
  if (!files.length) return [];
  return parseRows(files, null);
}
