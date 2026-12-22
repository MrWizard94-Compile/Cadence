import { RhythmPattern } from './types';
import {
  DEFAULT_SOUND_FX,
  createStarterPresets,
  normalizeFx,
  normalizeTracks,
} from './rhythmEngine';

const STORAGE_KEY = 'cadence_saved_patterns_v3';
const LEGACY_KEYS = ['cadence_saved_patterns_v2', 'cadence_saved_patterns_v1'];

function upgradePattern(p: RhythmPattern): RhythmPattern {
  return {
    ...p,
    tracks: normalizeTracks(p.tracks, p.timeSignature),
    tracksB: p.tracksB ? normalizeTracks(p.tracksB, p.timeSignature) : undefined,
    fx: p.fx ? normalizeFx(p.fx) : { ...DEFAULT_SOUND_FX },
  };
}

export function loadSavedPatterns(): RhythmPattern[] {
  if (typeof window === 'undefined') return createStarterPresets();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return (parsed as RhythmPattern[]).map(upgradePattern);
      }
    }

    // Migrate any user-created patterns from earlier storage versions alongside the 12 curated presets
    const starters = createStarterPresets();
    const starterIds = new Set(starters.map((s) => s.id));
    const customPatterns: RhythmPattern[] = [];
    const seenIds = new Set<string>();

    for (const key of LEGACY_KEYS) {
      const legacyRaw = window.localStorage.getItem(key);
      if (!legacyRaw) continue;
      const legacyParsed = JSON.parse(legacyRaw);
      if (!Array.isArray(legacyParsed)) continue;
      for (const item of legacyParsed as RhythmPattern[]) {
        if (!starterIds.has(item.id) && !item.id.startsWith('preset-') && !seenIds.has(item.id)) {
          seenIds.add(item.id);
          customPatterns.push(upgradePattern(item));
        }
      }
    }

    const merged = [...customPatterns, ...starters];
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return createStarterPresets();
  }
}

export function persistSavedPatterns(patterns: RhythmPattern[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(patterns));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
