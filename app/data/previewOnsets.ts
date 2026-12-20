/**
 * Measured leading silence in each song's iTunes preview, in
 * seconds — generated Dec 20, 2026 by measuring all 218 preview
 * files (10ms RMS windows, onset = first window above -45 dBFS).
 * Only songs with any leading silence are listed; everything
 * else starts at 0.
 *
 * Name That Intro starts playback at the onset, so the 0.1s
 * step is 0.1s of actual sound on every song — a handful of
 * previews (most of Hurley, Island in the Sun) open with dead
 * air, worst of all Memories at 2.42s, which made its short
 * steps literally silent.
 */
export const PREVIEW_ONSETS: Record<string, number> = {
  blue_4: 0.02,
  green_4: 0.4,
  hur_1: 2.42,
  hur_10: 0.63,
  hur_2: 0.23,
  hur_3: 0.22,
  hur_4: 0.24,
  hur_5: 0.29,
  hur_6: 1.1,
  hur_7: 0.39,
  hur_8: 0.24,
  hur_9: 0.3,
  okh_10: 0.12,
};

export function previewOnset(songId: string): number {
  return PREVIEW_ONSETS[songId] ?? 0;
}
