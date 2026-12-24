export const SAVE_STORAGE_KEY = 'yangmingbao_save_v1';

export type BattleRank = 'S' | 'A' | 'B' | 'C';

export interface LevelRecord {
  rank: BattleRank;
  bestTimeSec: number;
  intelCollected: boolean;
}

export interface EndlessBestSave {
  bestSurvivalSeconds: number;
  bestKills: number;
  bestWave: number;
}

export interface SaveSettings {
  isMuted: boolean;
}

export interface GameSaveData {
  unlockedLevel: number;
  levelRecords: Record<number, LevelRecord>;
  endlessBest: EndlessBestSave;
  settings: SaveSettings;
}

const RANK_PRIORITY: Record<BattleRank, number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

function isValidRank(value: unknown): value is BattleRank {
  return value === 'S' || value === 'A' || value === 'B' || value === 'C';
}

export function getDefaultSave(): GameSaveData {
  return {
    unlockedLevel: 1,
    levelRecords: {},
    endlessBest: {
      bestSurvivalSeconds: 0,
      bestKills: 0,
      bestWave: 1,
    },
    settings: {
      isMuted: false,
    },
  };
}

function sanitizeSaveData(raw: unknown): GameSaveData {
  const defaults = getDefaultSave();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;

  // unlockedLevel: integer clamped between 1 and 6 (Level 7 endless is always open)
  let unlockedLevel = defaults.unlockedLevel;
  if (typeof obj.unlockedLevel === 'number' && Number.isFinite(obj.unlockedLevel)) {
    unlockedLevel = Math.max(1, Math.min(6, Math.floor(obj.unlockedLevel)));
  }

  // levelRecords: validate each level entry safely
  const levelRecords: Record<number, LevelRecord> = {};
  if (obj.levelRecords && typeof obj.levelRecords === 'object') {
    const rawRecords = obj.levelRecords as Record<string, unknown>;
    for (const [key, val] of Object.entries(rawRecords)) {
      const lvlId = Number(key);
      if (!Number.isInteger(lvlId) || lvlId < 1 || lvlId > 6) continue;
      if (!val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      if (!isValidRank(rec.rank)) continue;
      const bestTimeSec =
        typeof rec.bestTimeSec === 'number' && Number.isFinite(rec.bestTimeSec) && rec.bestTimeSec >= 0
          ? Math.round(rec.bestTimeSec)
          : 0;
      const intelCollected = typeof rec.intelCollected === 'boolean' ? rec.intelCollected : false;
      levelRecords[lvlId] = {
        rank: rec.rank,
        bestTimeSec,
        intelCollected,
      };
    }
  }

  // endlessBest: validate numeric fields with defaults
  const rawEndless =
    obj.endlessBest && typeof obj.endlessBest === 'object'
      ? (obj.endlessBest as Record<string, unknown>)
      : {};
  const bestSurvivalSeconds =
    typeof rawEndless.bestSurvivalSeconds === 'number' &&
    Number.isFinite(rawEndless.bestSurvivalSeconds) &&
    rawEndless.bestSurvivalSeconds >= 0
      ? Math.round(rawEndless.bestSurvivalSeconds)
      : defaults.endlessBest.bestSurvivalSeconds;
  const bestKills =
    typeof rawEndless.bestKills === 'number' &&
    Number.isFinite(rawEndless.bestKills) &&
    rawEndless.bestKills >= 0
      ? Math.floor(rawEndless.bestKills)
      : defaults.endlessBest.bestKills;
  const bestWave =
    typeof rawEndless.bestWave === 'number' &&
    Number.isFinite(rawEndless.bestWave) &&
    rawEndless.bestWave >= 1
      ? Math.floor(rawEndless.bestWave)
      : defaults.endlessBest.bestWave;

  // settings: validate mute flag
  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Record<string, unknown>)
      : {};
  const isMuted =
    typeof rawSettings.isMuted === 'boolean' ? rawSettings.isMuted : defaults.settings.isMuted;

  return {
    unlockedLevel,
    levelRecords,
    endlessBest: {
      bestSurvivalSeconds,
      bestKills,
      bestWave,
    },
    settings: {
      isMuted,
    },
  };
}

export function loadSave(): GameSaveData {
  if (typeof window === 'undefined') {
    return getDefaultSave();
  }
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) {
      return getDefaultSave();
    }
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSaveData(parsed);
  } catch {
    return getDefaultSave();
  }
}

export function writeSave(data: GameSaveData): void {
  if (typeof window === 'undefined') return;
  try {
    const sanitized = sanitizeSaveData(data);
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore private-mode / quota / disabled-storage errors gracefully
  }
}

export function resetSave(): GameSaveData {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SAVE_STORAGE_KEY);
      window.localStorage.removeItem('ym_endless_best_v1');
      window.localStorage.removeItem('ym_next_mission_bonus');
    } catch {
      // Ignore storage access errors
    }
  }
  return getDefaultSave();
}

export function isLevelUnlockedInSave(levelId: number, save: GameSaveData): boolean {
  if (levelId === 7) return true;
  return levelId <= save.unlockedLevel;
}

export function recordLevelVictory(
  levelId: number,
  rank: BattleRank,
  clearTimeSec: number,
  intelCollected: boolean
): GameSaveData {
  const current = loadSave();
  const safeTime = Math.max(0, Math.round(clearTimeSec));

  // Unlock next campaign chapter (up to Level 6)
  if (levelId >= 1 && levelId <= 6) {
    current.unlockedLevel = Math.max(current.unlockedLevel, Math.min(6, levelId + 1));

    const prev = current.levelRecords[levelId];
    if (!prev) {
      current.levelRecords[levelId] = {
        rank,
        bestTimeSec: safeTime,
        intelCollected,
      };
    } else {
      const betterRank =
        RANK_PRIORITY[rank] > RANK_PRIORITY[prev.rank] ? rank : prev.rank;
      const betterTime =
        prev.bestTimeSec > 0 ? Math.min(prev.bestTimeSec, safeTime) : safeTime;
      current.levelRecords[levelId] = {
        rank: betterRank,
        bestTimeSec: betterTime,
        intelCollected: prev.intelCollected || intelCollected,
      };
    }
  }

  writeSave(current);
  return current;
}

export function recordEndlessResult(
  survivalSeconds: number,
  kills: number,
  wave: number
): { save: GameSaveData; isNewRecord: boolean } {
  const current = loadSave();
  const safeSec = Math.max(0, Math.round(survivalSeconds));
  const safeKills = Math.max(0, Math.floor(kills));
  const safeWave = Math.max(1, Math.floor(wave));

  const prev = current.endlessBest;
  const isNewRecord =
    safeSec > prev.bestSurvivalSeconds ||
    safeKills > prev.bestKills ||
    safeWave > prev.bestWave;

  if (isNewRecord) {
    current.endlessBest = {
      bestSurvivalSeconds: Math.max(prev.bestSurvivalSeconds, safeSec),
      bestKills: Math.max(prev.bestKills, safeKills),
      bestWave: Math.max(prev.bestWave, safeWave),
    };
    writeSave(current);
  }

  return { save: current, isNewRecord };
}

export function saveMuteSetting(isMuted: boolean): GameSaveData {
  const current = loadSave();
  current.settings.isMuted = isMuted;
  writeSave(current);
  return current;
}
