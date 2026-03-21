// Utility functions for mapping between real-world time and video time.
// "real seconds" = seconds since midnight (EDT) for the selected day.

export function findClipAtTime(clips, cam, realSec) {
  let best = null;
  for (const clip of clips) {
    if (clip.cam !== cam) continue;
    if (!(clip.startSecond <= realSec && realSec < clip.endSecond)) continue;
    if (!best) {
      best = clip;
      continue;
    }
    if (clip.startSecond > best.startSecond) {
      best = clip;
      continue;
    }
    // Same start second is rare; prefer non-lapse when tied so concrete clips win.
    if (clip.startSecond === best.startSecond && !clip.isLapse && best.isLapse) {
      best = clip;
    }
  }
  return best;
}

// Convert real-world position to video playback time for a clip.
export function toVideoTime(clip, realSec) {
  const elapsed = realSec - clip.startSecond;
  return clip.isLapse ? elapsed / 30 : elapsed;
}

// Convert video playback time back to real-world position.
export function toRealSec(clip, videoTime) {
  return clip.isLapse
    ? clip.startSecond + videoTime * 30
    : clip.startSecond + videoTime;
}

// Find the next clip for a camera after the given clip ends.
export function getNextClip(clips, cam, currentClip) {
  return (
    clips
      .filter((c) => c.cam === cam && c.startSecond >= currentClip.endSecond)
      .sort((a, b) => a.startSecond - b.startSecond)[0] || null
  );
}
