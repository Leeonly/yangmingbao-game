import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Eye,
  FileText,
  Flag,
  Flame,
  HeartPulse,
  LayoutGrid,
  Lock,
  Music,
  Pause,
  Plane,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Smartphone,
  Sword,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
  ZapOff,
} from 'lucide-react';
import { MobileControls } from './components/MobileControls';
import { GameEngine, VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from './game/engine';
import {
  DEFAULT_LEVEL_ID,
  getLevelById,
  getNextLevel,
  instantiateObjectives,
  LEVELS,
} from './game/levels';
import { GameRenderer } from './game/renderer';
import type { HudSnapshot, LevelConfig } from './game/types';
import {
  isLevelUnlockedInSave,
  loadSave,
  recordLevelVictory,
  resetSave,
  type GameSaveData,
} from './save';

const DEFAULT_LEVEL = getLevelById(DEFAULT_LEVEL_ID);

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface BattleReport {
  score: number;
  grade: 'S' | 'A' | 'B' | 'C' | '败';
  title: string;
}

function computeBattleReport(hud: HudSnapshot): BattleReport {
  const titles = hud.gradeTitles ?? {
    S: '夜袭奇兵',
    A: '神出鬼没',
    B: '绝地突围',
    C: '死里逃生',
  };

  if (hud.totalReconPoints > 0) {
    const isWin = hud.phase === 'VICTORY';
    const baseScore = isWin ? 2400 : hud.markedReconPoints * 450;
    const timeBonus = isWin
      ? Math.max(0, Math.round((160 - hud.elapsedTime) * 10))
      : 0;
    const hpBonus = hud.hp * 400;
    const intelBonus = hud.coreIntelStolen ? 1500 : 0;
    const stealthBonus =
      hud.alarmCount === 0 ? 1000 : -Math.max(0, hud.alarmCount) * 350;
    const silentBonus = hud.silentKills * 120;

    const score = Math.max(
      0,
      baseScore + timeBonus + hpBonus + intelBonus + stealthBonus + silentBonus
    );

    if (!isWin) {
      return { score, grade: '败', title: '侦察受挫' };
    }
    if (score >= 5200) return { score, grade: 'S', title: titles.S };
    if (score >= 3900) return { score, grade: 'A', title: titles.A };
    if (score >= 2800) return { score, grade: 'B', title: titles.B };
    return { score, grade: 'C', title: titles.C };
  }

  if (hud.isRiverLevel) {
    const isWin = hud.phase === 'VICTORY';
    const baseScore = isWin ? 2400 : hud.sentriesEliminated * 450;
    const timeBonus = isWin
      ? Math.max(0, Math.round((180 - hud.elapsedTime) * 10))
      : 0;
    const silentBonus = hud.silentKills * 280;
    const counterBonus = hud.counterKills * 250;
    const hpBonus = hud.hp * 350;
    const intelBonus = hud.coreIntelStolen ? 1500 : 0;
    const stealthBonus =
      hud.alarmCount === 0 ? 900 : -Math.max(0, hud.alarmCount) * 320;

    const score = Math.max(
      0,
      baseScore + timeBonus + silentBonus + counterBonus + hpBonus + intelBonus + stealthBonus
    );

    if (!isWin) {
      return { score, grade: '败', title: '渡河受挫' };
    }
    if (score >= 5300) return { score, grade: 'S', title: titles.S };
    if (score >= 4000) return { score, grade: 'A', title: titles.A };
    if (score >= 2900) return { score, grade: 'B', title: titles.B };
    return { score, grade: 'C', title: titles.C };
  }

  if (hud.isWireTrenchLevel) {
    const isWin = hud.phase === 'VICTORY';
    const baseScore = isWin
      ? 2300
      : hud.destroyedBunkers * 650 + (hud.wireBreachesCut > 0 ? 250 : 0);
    const timeBonus = isWin
      ? Math.max(0, Math.round((190 - hud.elapsedTime) * 10))
      : 0;
    const silentBonus = hud.silentKills * 220;
    const combatKills = Math.max(0, hud.totalKills - hud.silentKills);
    const combatBonus = combatKills * 70;
    const counterBonus = hud.counterKills * 250;
    const hpBonus = hud.hp * 350;
    const intelBonus = hud.coreIntelStolen ? 1500 : 0;
    const powerBonus = hud.generatorDestroyed ? 400 : 0;
    const alarmAdjust =
      hud.alarmCount <= 1 ? 300 : -Math.max(0, hud.alarmCount - 2) * 260;

    const score = Math.max(
      0,
      baseScore +
        timeBonus +
        silentBonus +
        combatBonus +
        counterBonus +
        hpBonus +
        intelBonus +
        powerBonus +
        alarmAdjust
    );

    if (!isWin) {
      return { score, grade: '败', title: '破障受挫' };
    }
    if (score >= 5300) return { score, grade: 'S', title: titles.S };
    if (score >= 4000) return { score, grade: 'A', title: titles.A };
    if (score >= 2900) return { score, grade: 'B', title: titles.B };
    return { score, grade: 'C', title: titles.C };
  }

  if (hud.isDefenseLevel) {
    const isWin = hud.phase === 'VICTORY';
    const heldSec = Math.max(0, Math.round(hud.defenseDuration - hud.defenseCountdown));
    const baseScore = isWin ? 2400 : heldSec * 14;
    const killBonus = hud.totalKills * 65;
    const hpBonus = hud.hp * 350;
    const breachAdjust =
      hud.defenseBreaches === 0 && isWin ? 700 : -hud.defenseBreaches * 180;
    const bridgeBonus = hud.bridgeDestroyed ? 350 : 0;
    const intelBonus = hud.coreIntelStolen ? 1500 : 0;

    const score = Math.max(
      0,
      baseScore + killBonus + hpBonus + breachAdjust + bridgeBonus + intelBonus
    );

    if (!isWin) {
      return { score, grade: '败', title: '阻击失守' };
    }
    if (score >= 5400) return { score, grade: 'S', title: titles.S };
    if (score >= 4100) return { score, grade: 'A', title: titles.A };
    if (score >= 3000) return { score, grade: 'B', title: titles.B };
    return { score, grade: 'C', title: titles.C };
  }

  if (hud.isEscortLevel) {
    const isWin = hud.phase === 'VICTORY';
    const baseScore = isWin ? 2500 : Math.round(hud.breakoutProgressPct * 12);
    const timeBonus = isWin
      ? Math.max(0, Math.round((150 - hud.elapsedTime) * 10))
      : 0;
    const hpBonus = hud.hp * 350;
    const allyHpBonus = hud.allyHp * 260;
    const killBonus = hud.totalKills * 55;
    const perfectAllyBonus = isWin && hud.allyHp >= hud.allyMaxHp ? 600 : 0;
    const intelBonus = hud.coreIntelStolen ? 1500 : 0;

    const score = Math.max(
      0,
      baseScore + timeBonus + hpBonus + allyHpBonus + killBonus + perfectAllyBonus + intelBonus
    );

    if (!isWin) {
      return { score, grade: '败', title: '突围受挫' };
    }
    if (score >= 5500) return { score, grade: 'S', title: titles.S };
    if (score >= 4200) return { score, grade: 'A', title: titles.A };
    if (score >= 3100) return { score, grade: 'B', title: titles.B };
    return { score, grade: 'C', title: titles.C };
  }

  const baseScore = hud.phase === 'VICTORY' ? 2000 : hud.destroyedAircraft * 350;
  const timeBonus =
    hud.phase === 'VICTORY' ? Math.max(0, Math.round((180 - hud.elapsedTime) * 10)) : 0;
  const silentBonus = hud.silentKills * 220;
  const combatKills = Math.max(0, hud.totalKills - hud.silentKills);
  const combatBonus = combatKills * 70;
  const counterBonus = hud.counterKills * 250;
  const hpBonus = hud.hp * 350;
  const intelBonus = hud.coreIntelStolen ? 1500 : 0;
  const decapBonus = hud.decapitationChallengeCompleted ? 800 : 0;
  const ghostBonus = hud.ghostChallengeCompleted ? 600 : 0;
  const alarmAdjust =
    hud.alarmCount === 0 ? 300 : -Math.max(0, hud.alarmCount - 1) * 280;

  const score = Math.max(
    0,
    baseScore +
      timeBonus +
      silentBonus +
      combatBonus +
      counterBonus +
      hpBonus +
      intelBonus +
      decapBonus +
      ghostBonus +
      alarmAdjust
  );

  if (hud.phase !== 'VICTORY') {
    return { score, grade: '败', title: '行动受挫' };
  }
  if (score >= 5400) return { score, grade: 'S', title: titles.S };
  if (score >= 4100) return { score, grade: 'A', title: titles.A };
  if (score >= 3000) return { score, grade: 'B', title: titles.B };
  return { score, grade: 'C', title: titles.C };
}

export default function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const [saveData, setSaveData] = useState<GameSaveData>(() => loadSave());
  const [showPrologue, setShowPrologue] = useState(true);
  const showPrologueRef = useRef(true);
  showPrologueRef.current = showPrologue;
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const showResetConfirmRef = useRef(false);
  showResetConfirmRef.current = showResetConfirm;

  // Strictly default to desktop mode unless genuine mobile touch screen ((pointer: coarse) + (hover: none) + mobile viewport)
  // Never use ontouchstart or maxTouchPoints which false-positive on desktop browsers and touch-enabled laptops
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const hasNoHover = window.matchMedia('(hover: none)').matches;
    const shortEdge = Math.min(window.innerWidth, window.innerHeight);
    const longEdge = Math.max(window.innerWidth, window.innerHeight);
    return isCoarsePointer && hasNoHover && shortEdge <= 640 && longEdge <= 1024;
  });
  const isTouchDeviceRef = useRef(isTouchDevice);
  isTouchDeviceRef.current = isTouchDevice;
  const lastTouchTimeRef = useRef<number>(0);
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth;
  });
  const [portraitDismissed, setPortraitDismissed] = useState(false);

  const [hud, setHud] = useState<HudSnapshot>({
    phase: 'TITLE',
    levelId: DEFAULT_LEVEL.id,
    levelChapterLabel: DEFAULT_LEVEL.chapterLabel,
    levelTitle: DEFAULT_LEVEL.title,
    levelSubtitle: DEFAULT_LEVEL.subtitle,
    telegramCode: DEFAULT_LEVEL.dialogue.telegramCode,
    telegramSubtitle: null,
    openingTipActive: false,
    radioLine: null,
    victoryClosingLine: DEFAULT_LEVEL.dialogue.victoryClosing,
    defeatClosingLine: DEFAULT_LEVEL.dialogue.defeatClosing,
    alertStatus: 'STEALTH',
    hp: 3,
    maxHp: 3,
    explosivesLeft: DEFAULT_LEVEL.aircraft.length,
    totalAircraft: DEFAULT_LEVEL.aircraft.length,
    destroyedAircraft: 0,
    armedAircraft: 0,
    totalReconPoints: DEFAULT_LEVEL.reconPoints?.length ?? 0,
    markedReconPoints: 0,
    sentryTargetTotal: DEFAULT_LEVEL.terrainStyle === 'river_crossing' ? DEFAULT_LEVEL.enemies.length : 0,
    sentriesEliminated: 0,
    totalBunkers: DEFAULT_LEVEL.bunkers?.length ?? 0,
    destroyedBunkers: 0,
    wireBreachesCut: 0,
    combatMode:
      DEFAULT_LEVEL.combatMode ??
      (DEFAULT_LEVEL.allowShooting === false ? 'recon_only' : 'firearm'),
    allowShooting: DEFAULT_LEVEL.allowShooting ?? true,
    inSorghum: false,
    inWater: false,
    isRiverLevel: DEFAULT_LEVEL.terrainStyle === 'river_crossing',
    isWireTrenchLevel: DEFAULT_LEVEL.terrainStyle === 'wire_trench',
    isDefenseLevel: DEFAULT_LEVEL.terrainStyle === 'roadblock_defense',
    defenseCountdown: DEFAULT_LEVEL.defenseDuration ?? 0,
    defenseDuration: DEFAULT_LEVEL.defenseDuration ?? 0,
    defenseWave: 1,
    defenseBreaches: 0,
    defenseMaxBreaches: DEFAULT_LEVEL.defenseMaxBreaches ?? 5,
    grenadesLeft: DEFAULT_LEVEL.playerMaxGrenades ?? 0,
    maxGrenades: DEFAULT_LEVEL.playerMaxGrenades ?? 0,
    magAmmo: DEFAULT_LEVEL.playerMagSize ?? 8,
    magSize: DEFAULT_LEVEL.playerMagSize ?? 8,
    ammoReserve: DEFAULT_LEVEL.playerStartAmmo ?? 24,
    isReloading: false,
    reloadProgress: 0,
    hasFirearm: (DEFAULT_LEVEL.combatMode ?? 'firearm') === 'firearm',
    activeWeaponMode: 'firearm',
    assassinationReady: false,
    capturedWeapon: false,
    weaponToastText: null,
    bridgeDestroyed: false,
    courierSpawned: false,
    courierKilled: false,
    ammoDepotReady: false,
    ammoDepotCooldown: 0,
    isEscortLevel: DEFAULT_LEVEL.terrainStyle === 'fire_breakout',
    allyName: DEFAULT_LEVEL.woundedAllySpawn?.name ?? '',
    allyHp: DEFAULT_LEVEL.woundedAllySpawn?.maxHp ?? 0,
    allyMaxHp: DEFAULT_LEVEL.woundedAllySpawn?.maxHp ?? 0,
    allyLagging: false,
    allyBoostActive: false,
    allyInExtraction: false,
    playerInExtraction: false,
    breakoutProgressPct: 0,
    campaignSummary: DEFAULT_LEVEL.dialogue.campaignSummary,
    extractionSignalSent: false,
    coreIntelLabel: DEFAULT_LEVEL.coreIntelBox.label,
    gradeTitles: DEFAULT_LEVEL.dialogue.gradeTitles,
    aliveEnemies: DEFAULT_LEVEL.enemies.length,
    maxEnemiesCap: DEFAULT_LEVEL.reinforcements.maxAliveEnemies,
    reinforcementIncoming: false,
    reinforcementGateLabel: null,
    objectives: instantiateObjectives(DEFAULT_LEVEL),
    powerOutageLeft: 0,
    generatorDestroyed: false,
    extractionCountdown: DEFAULT_LEVEL.extractionTimeLimit,
    extractionCountdownActive: false,
    northBreachOpen: false,
    ghostChallengeCompleted: false,
    decapitationChallengeCompleted: false,
    coreIntelStolen: false,
    nextStageBonusSaved: false,
    alarmCount: 0,
    counterKills: 0,
    intelBannerText: null,
    defeatReason: null,
    elapsedTime: 0,
    silentKills: 0,
    totalKills: 0,
    chainExplosions: 0,
    extractionReady: false,
    rollReadyRatio: 1,
    rollCooldownLeft: 0,
    interactPrompt: null,
    rapidFireLeft: 0,
    playerNearTopLeft: true,
    alarmFlash: 0,
    muted: saveData.settings.isMuted,
    bgmMuted: saveData.settings.isMuted,
    hasDefenseBridge: false,
    defenseBridgeHp: 0,
    defenseBridgeMaxHp: 100,
    armoredTruckActive: false,
    armoredTruckHp: 0,
    armoredTruckMaxHp: 100,
    armoredTruckDestroyed: false,
    allyKneeling: false,
    hasFireFront: false,
    fireFrontX: -100,
    riverHoldActive: false,
    riverHoldCountdown: 0,
    riverHoldDuration: 0,
    isEndlessLevel: false,
    endlessWave: 1,
    endlessBest: {
      bestTime: saveData.endlessBest.bestSurvivalSeconds,
      bestKills: saveData.endlessBest.bestKills,
      bestWave: saveData.endlessBest.bestWave,
    },
    endlessNewRecord: false,
  });

  // Title screen view toggle (6-chapter campaign selector vs tactical/enemy guide) & chapter notices
  const [titleTab, setTitleTab] = useState<'chapters' | 'guide'>('chapters');
  const [chapterNotice, setChapterNotice] = useState<string | null>(null);
  const [debriefNotice, setDebriefNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const flashNotice = useCallback((setter: (msg: string | null) => void, message: string) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setter(message);
    noticeTimerRef.current = window.setTimeout(() => {
      setter(null);
      noticeTimerRef.current = null;
    }, 3200);
  }, []);

  // Collapsible Mission HUD state: manual pin + auto-expand pulse on start (4s) & updates (3s)
  const [hudPinnedOpen, setHudPinnedOpen] = useState(false);
  const [hudAutoOpen, setHudAutoOpen] = useState(false);
  const [hudHighlight, setHudHighlight] = useState(false);
  const autoCollapseTimerRef = useRef<number | null>(null);
  const prevObjSigRef = useRef<string>('');
  const prevPhaseRef = useRef<HudSnapshot['phase']>('TITLE');

  const triggerHudAutoExpand = useCallback((durationMs: number, withHighlight: boolean) => {
    if (autoCollapseTimerRef.current !== null) {
      window.clearTimeout(autoCollapseTimerRef.current);
    }
    setHudAutoOpen(true);
    setHudHighlight(withHighlight);
    autoCollapseTimerRef.current = window.setTimeout(() => {
      setHudAutoOpen(false);
      setHudHighlight(false);
      autoCollapseTimerRef.current = null;
    }, durationMs);
  }, []);

  const handleToggleHud = useCallback(() => {
    if (hudPinnedOpen || hudAutoOpen) {
      if (autoCollapseTimerRef.current !== null) {
        window.clearTimeout(autoCollapseTimerRef.current);
        autoCollapseTimerRef.current = null;
      }
      setHudPinnedOpen(false);
      setHudAutoOpen(false);
      setHudHighlight(false);
    } else {
      setHudPinnedOpen(true);
    }
  }, [hudPinnedOpen, hudAutoOpen]);

  // Keep a ref so the window keydown listener always sees the latest toggle handler
  const toggleHudRef = useRef(handleToggleHud);
  toggleHudRef.current = handleToggleHud;

  const handleStartLevel = useCallback(
    (levelId: number) => {
      setChapterNotice(null);
      setDebriefNotice(null);
      setHudPinnedOpen(false);
      triggerHudAutoExpand(4000, false);
      engineRef.current?.startGame(levelId);
    },
    [triggerHudAutoExpand]
  );

  const handleSelectChapter = useCallback(
    (level: LevelConfig) => {
      if (!level.playable) {
        flashNotice(setChapterNotice, '该章节暂未开放');
        return;
      }
      if (isLevelUnlockedInSave(level.id, saveData)) {
        handleStartLevel(level.id);
      } else {
        flashNotice(
          setChapterNotice,
          `尚未解锁：请先通关第 ${Math.max(1, level.id - 1)} 关后开放本章节`
        );
      }
    },
    [flashNotice, handleStartLevel, saveData]
  );

  const handleConfirmResetProgress = useCallback(() => {
    const fresh = resetSave();
    setSaveData(fresh);
    setShowResetConfirm(false);
    engineRef.current?.syncFromResetSave();
    flashNotice(setChapterNotice, '已清空本地存档，进度已重置为第 1 关。');
  }, [flashNotice]);

  const handleRestart = useCallback(() => {
    setDebriefNotice(null);
    setHudPinnedOpen(false);
    triggerHudAutoExpand(4000, false);
    engineRef.current?.startGame();
  }, [triggerHudAutoExpand]);

  const handleReturnToChapters = useCallback(() => {
    setChapterNotice(null);
    setDebriefNotice(null);
    setTitleTab('chapters');
    setSaveData(loadSave());
    engineRef.current?.returnToTitle();
  }, []);

  const handleNextLevel = useCallback(() => {
    const res = engineRef.current?.advanceToNextLevel();
    if (res?.started) {
      setDebriefNotice(null);
      setHudPinnedOpen(false);
      triggerHudAutoExpand(4000, false);
    } else if (res?.nextLevel) {
      flashNotice(
        setDebriefNotice,
        `${res.nextLevel.chapterLabel}【${res.nextLevel.title}】即将开放，敬请期待！`
      );
    } else {
      flashNotice(setDebriefNotice, '已是本战役最终章！');
    }
  }, [flashNotice, triggerHudAutoExpand]);

  const restartRef = useRef(handleRestart);
  restartRef.current = handleRestart;

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
    setSaveData(loadSave());
  }, []);

  const handleToggleBgmMute = useCallback(() => {
    engineRef.current?.toggleBgmMute();
  }, []);

  const handleDismissOpeningTip = useCallback(() => {
    engineRef.current?.dismissOpeningTip();
  }, []);

  const handleDismissPrologue = useCallback(() => {
    engineRef.current?.unlockAudio();
    setShowPrologue(false);
  }, []);

  // Auto-save campaign victory records (L1-L6) & sync endless best records (L7) on phase transition
  const lastSavedPhaseRef = useRef<HudSnapshot['phase']>('TITLE');
  useEffect(() => {
    const prev = lastSavedPhaseRef.current;
    if (hud.phase === 'VICTORY' && prev !== 'VICTORY' && !hud.isEndlessLevel) {
      const report = computeBattleReport(hud);
      if (report.grade !== '败') {
        const clearTimeSec = hud.isDefenseLevel
          ? Math.max(0, hud.defenseDuration - hud.defenseCountdown)
          : hud.elapsedTime;
        const updated = recordLevelVictory(
          hud.levelId,
          report.grade,
          clearTimeSec,
          hud.coreIntelStolen
        );
        setSaveData(updated);
      }
    } else if (hud.phase === 'DEFEAT' && prev !== 'DEFEAT' && hud.isEndlessLevel) {
      setSaveData(loadSave());
    }
    lastSavedPhaseRef.current = hud.phase;
  }, [hud]);

  // Auto-expand for 4s on entering PLAYING, or 3s with highlight whenever any objective status changes
  useEffect(() => {
    const objSig = hud.objectives
      .map(
        (o) =>
          `${o.id}:${o.id === 'obj_hold_line' || o.id === 'obj_endless_survive' ? 0 : o.current}:${o.completed ? 1 : 0}:${o.locked ? 1 : 0}:${o.id === 'obj_officer' ? (o.badgeText ?? '') : ''}`
      )
      .join('|');

    if (hud.phase === 'PLAYING' && prevPhaseRef.current !== 'PLAYING' && prevPhaseRef.current !== 'PAUSED') {
      prevObjSigRef.current = objSig;
      setHudPinnedOpen(false);
      triggerHudAutoExpand(4000, false);
    } else if (hud.phase === 'PLAYING' && prevObjSigRef.current && prevObjSigRef.current !== objSig) {
      prevObjSigRef.current = objSig;
      triggerHudAutoExpand(3000, true);
    } else if (!prevObjSigRef.current) {
      prevObjSigRef.current = objSig;
    }

    prevPhaseRef.current = hud.phase;
  }, [hud.phase, hud.objectives, triggerHudAutoExpand]);

  useEffect(() => {
    const checkViewport = () => {
      const portrait = window.innerHeight > window.innerWidth;
      setIsPortrait(portrait);
      if (!portrait) {
        setPortraitDismissed(false);
      }
    };

    const activateTouchMode = () => {
      lastTouchTimeRef.current = performance.now();
      if (!isTouchDeviceRef.current) {
        isTouchDeviceRef.current = true;
        setIsTouchDevice(true);
      }
      if (engineRef.current) {
        engineRef.current.input.touchActive = true;
      }
    };

    const switchToDesktopMouseMode = () => {
      if (isTouchDeviceRef.current) {
        isTouchDeviceRef.current = false;
        setIsTouchDevice(false);
        if (engineRef.current) {
          engineRef.current.resetTouchInputs();
          engineRef.current.input.touchActive = false;
        }
      } else if (engineRef.current?.input.touchActive) {
        engineRef.current.input.touchActive = false;
      }
    };

    const onNativeTouchStart = () => {
      activateTouchMode();
    };

    const onNativeTouchEnd = () => {
      lastTouchTimeRef.current = performance.now();
    };

    const onGlobalPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        activateTouchMode();
      } else if (e.pointerType === 'mouse') {
        // Ignore synthetic mouse events emitted immediately after a genuine touch tap
        if (performance.now() - lastTouchTimeRef.current < 700) return;
        switchToDesktopMouseMode();
      }
    };

    const onGlobalPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        lastTouchTimeRef.current = performance.now();
      }
    };

    const onGlobalPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        lastTouchTimeRef.current = performance.now();
        return;
      }
      if (e.pointerType !== 'mouse' || !isTouchDeviceRef.current) return;
      if (performance.now() - lastTouchTimeRef.current < 700) return;
      if (Math.abs(e.movementX) > 1 || Math.abs(e.movementY) > 1 || e.buttons > 0) {
        switchToDesktopMouseMode();
      }
    };

    checkViewport();
    window.addEventListener('resize', checkViewport);
    window.addEventListener('orientationchange', checkViewport);
    window.addEventListener('touchstart', onNativeTouchStart, { capture: true, passive: true });
    window.addEventListener('touchend', onNativeTouchEnd, { capture: true, passive: true });
    window.addEventListener('pointerdown', onGlobalPointerDown, { capture: true, passive: true });
    window.addEventListener('pointerup', onGlobalPointerUp, { capture: true, passive: true });
    window.addEventListener('pointermove', onGlobalPointerMove, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', checkViewport);
      window.removeEventListener('orientationchange', checkViewport);
      window.removeEventListener('touchstart', onNativeTouchStart, { capture: true });
      window.removeEventListener('touchend', onNativeTouchEnd, { capture: true });
      window.removeEventListener('pointerdown', onGlobalPointerDown, { capture: true });
      window.removeEventListener('pointerup', onGlobalPointerUp, { capture: true });
      window.removeEventListener('pointermove', onGlobalPointerMove, { capture: true });
    };
  }, []);

  useEffect(() => {
    return () => {
      if (autoCollapseTimerRef.current !== null) {
        window.clearTimeout(autoCollapseTimerRef.current);
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const syncCanvasViewport = useCallback(() => {
    const container = stageRef.current;
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!container || !canvas || !engine) return;
    const cw = Math.max(1, container.clientWidth);
    const ch = Math.max(1, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(cw * dpr));
    const targetH = Math.max(1, Math.round(ch * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    engine.setViewportSize(cw, ch, isTouchDeviceRef.current);
  }, []);

  useEffect(() => {
    syncCanvasViewport();
  }, [isTouchDevice, hud.levelId, syncCanvasViewport]);

  useEffect(() => {
    const engine = new GameEngine((snapshot) => {
      setHud(snapshot);
    });
    const renderer = new GameRenderer();
    engineRef.current = engine;
    rendererRef.current = renderer;

    // Immediately match dynamic DPR resolution and aspect-preserving camera to container
    syncCanvasViewport();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      resizeObserver = new ResizeObserver(() => {
        syncCanvasViewport();
      });
      resizeObserver.observe(stageRef.current);
    }
    const onResizeSync = () => syncCanvasViewport();
    window.addEventListener('resize', onResizeSync);
    window.addEventListener('orientationchange', onResizeSync);

    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;

      engine.update(dt);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderer.render(ctx, engine);
        }
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const isSpace = code === 'Space' || e.key === ' ';

      // Unlock Web Audio Context on first user keystroke (strict browser autoplay compliance)
      engine.unlockAudio();

      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        isSpace
      ) {
        e.preventDefault();
      }

      if (code === 'KeyW' || code === 'ArrowUp') engine.input.up = true;
      if (code === 'KeyS' || code === 'ArrowDown') engine.input.down = true;
      if (code === 'KeyA' || code === 'ArrowLeft') engine.input.left = true;
      if (code === 'KeyD' || code === 'ArrowRight') engine.input.right = true;

      if (code === 'KeyE') {
        if (!e.repeat && !engine.input.eHeld) {
          engine.input.eJustPressed = true;
        }
        engine.input.eHeld = true;
      }

      if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight') {
        engine.input.crouchHeld = true;
      }

      if (
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        (isSpace && engine.phase === 'PLAYING' && !engine.openingTipActive)
      ) {
        if (!e.repeat) {
          engine.input.shiftJustPressed = true;
        }
      }

      if ((code === 'KeyG' || code === 'KeyQ') && !e.repeat) {
        engine.input.grenadeJustPressed = true;
      }

      if (code === 'Tab') {
        e.preventDefault();
        if (!e.repeat && (engine.phase === 'PLAYING' || engine.phase === 'PAUSED')) {
          toggleHudRef.current();
        }
      }

      if (code === 'Escape' && !e.repeat) {
        if (showPrologueRef.current) {
          setShowPrologue(false);
          return;
        }
        engine.togglePause();
      }

      if (code === 'KeyM' && !e.repeat) {
        engine.toggleMute();
        setSaveData(loadSave());
      }

      if (code === 'KeyR' && !e.repeat) {
        if (showPrologueRef.current) return;
        if (engine.phase === 'PLAYING') {
          engine.input.reloadJustPressed = true;
        } else if (engine.phase === 'VICTORY' || engine.phase === 'DEFEAT') {
          restartRef.current();
        }
      }

      if ((code === 'Enter' || isSpace) && !e.repeat) {
        if (showResetConfirmRef.current) return;
        if (showPrologueRef.current) {
          setShowPrologue(false);
          return;
        }
        if (engine.phase === 'PLAYING' && engine.openingTipActive) {
          engine.dismissOpeningTip();
          return;
        }
        if (engine.phase === 'TITLE' || engine.phase === 'VICTORY' || engine.phase === 'DEFEAT') {
          restartRef.current();
        } else if (engine.phase === 'PAUSED') {
          engine.togglePause();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') engine.input.up = false;
      if (code === 'KeyS' || code === 'ArrowDown') engine.input.down = false;
      if (code === 'KeyA' || code === 'ArrowLeft') engine.input.left = false;
      if (code === 'KeyD' || code === 'ArrowRight') engine.input.right = false;
      if (code === 'KeyE') engine.input.eHeld = false;
      if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight') {
        engine.input.crouchHeld = false;
      }
    };

    const onBlur = () => {
      engine.input.up = false;
      engine.input.down = false;
      engine.input.left = false;
      engine.input.right = false;
      engine.input.eHeld = false;
      engine.input.crouchHeld = false;
      engine.input.mouseDown = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResizeSync);
      window.removeEventListener('orientationchange', onResizeSync);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [syncCanvasViewport]);

  const updateMousePos = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((clientX - rect.left) / rect.width) * engine.viewWidth;
    const sy = ((clientY - rect.top) / rect.height) * engine.viewHeight;
    engine.input.touchActive = false;
    engine.input.mouseScreenX = sx;
    engine.input.mouseScreenY = sy;
    engine.input.mouseX = sx + engine.cameraX;
    engine.input.mouseY = sy + engine.cameraY;
  };

  const remainingAircraft = hud.totalAircraft - hud.destroyedAircraft;
  const isAlert = hud.alertStatus === 'ALERT';

  return (
    <div className="fixed inset-0 w-[100dvw] h-[100dvh] bg-black text-slate-100 flex flex-col select-none overflow-hidden">
      {/* Desktop Top Header Bar (Hidden on mobile touch devices so canvas fills 100% of phone screen) */}
      {!isTouchDevice && (
      <header className="safe-area-header min-h-12 shrink-0 px-3 sm:px-4 lg:px-6 border-b border-slate-800/80 bg-[#0e1520] flex items-center justify-between gap-2 sm:gap-6 z-40">
        {/* Top-Left HUD: Health (3 blocks) + Current Status */}
        <div className="flex items-center gap-5 shrink-0">
          <div className="flex items-center gap-2.5" aria-label={`血量 ${hud.hp} / ${hud.maxHp}`}>
            <span className="text-xs font-medium text-slate-400 whitespace-nowrap">血量</span>
            <div className="flex items-center gap-1">
              {Array.from({ length: hud.maxHp }).map((_, idx) => {
                const filled = idx < hud.hp;
                return (
                  <span
                    key={idx}
                    className={`w-5 h-3 border transition-colors duration-150 ${
                      filled
                        ? hud.hp === 1
                          ? 'bg-red-500 border-red-300'
                          : 'bg-sky-400 border-sky-200'
                        : 'bg-slate-800/90 border-slate-700'
                    }`}
                  />
                );
              })}
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-200 whitespace-nowrap">
              {hud.hp}/{hud.maxHp}
            </span>
          </div>

          <span className="text-slate-700" aria-hidden="true">
            |
          </span>

          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="text-xs text-slate-400">状态</span>
            <span
              className={`text-xs font-semibold tracking-wide ${
                hud.isEndlessLevel && hud.phase === 'PLAYING'
                  ? 'text-red-400'
                  : hud.isEscortLevel && hud.phase === 'PLAYING'
                    ? hud.riverHoldActive || hud.allyKneeling || hud.allyLagging || hud.allyHp <= 2
                      ? 'text-red-400'
                      : 'text-orange-400'
                    : hud.isDefenseLevel && hud.phase === 'PLAYING'
                      ? hud.armoredTruckActive ||
                        (hud.hasDefenseBridge && hud.defenseBridgeHp <= 40) ||
                        hud.defenseCountdown <= 15 ||
                        hud.defenseBreaches >= 3
                        ? 'text-red-400'
                        : 'text-orange-400'
                      : isAlert
                        ? 'text-red-400'
                        : hud.inWater && hud.phase === 'PLAYING'
                          ? 'text-sky-300'
                          : hud.inSorghum && hud.phase === 'PLAYING'
                            ? 'text-lime-300'
                            : 'text-emerald-400'
              }`}
            >
              {hud.isEndlessLevel && hud.phase === 'PLAYING'
                ? `无尽死战 · 第${hud.endlessWave}波`
                : hud.isEscortLevel && hud.phase === 'PLAYING'
                  ? hud.riverHoldActive
                    ? `河岸死守 · ${Math.ceil(hud.riverHoldCountdown)}s`
                    : hud.allyKneeling
                      ? '战友半跪！按E拉起'
                      : hud.allyLagging
                        ? '战友掉队！'
                        : `火海突围 · ${hud.breakoutProgressPct}%`
                  : hud.isDefenseLevel && hud.phase === 'PLAYING'
                    ? hud.armoredTruckActive
                      ? '装甲卡车来袭！'
                      : `阻击战 · 第${hud.defenseWave}波`
                    : isAlert
                      ? hud.totalReconPoints > 0 || hud.isRiverLevel
                        ? '敌军搜捕中'
                        : '警报已触发'
                      : hud.inWater && hud.phase === 'PLAYING'
                        ? '涉水潜行'
                        : hud.inSorghum && hud.phase === 'PLAYING'
                          ? hud.isRiverLevel
                            ? '芦苇隐蔽'
                            : '高粱地隐蔽'
                          : '潜行中'}
            </span>
          </div>

          {hud.powerOutageLeft > 0 && hud.phase === 'PLAYING' && (
            <>
              <span className="text-slate-700" aria-hidden="true">
                |
              </span>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300 whitespace-nowrap">
                <ZapOff className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  {hud.isWireTrenchLevel
                    ? '外围探照灯已熄灭'
                    : `探照灯断电 ${Math.ceil(hud.powerOutageLeft)}s`}
                </span>
              </div>
            </>
          )}

          {hud.rapidFireLeft > 0 && hud.phase === 'PLAYING' && (
            <>
              <span className="text-slate-700" aria-hidden="true">
                |
              </span>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300 whitespace-nowrap">
                <Zap className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  射速提升 {Math.ceil(hud.rapidFireLeft)}s
                </span>
              </div>
            </>
          )}
        </div>

        {/* Center: Game Title & Active Chapter / Inline Keybind Reference */}
        <div className="hidden md:flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-bold tracking-wider text-slate-100 whitespace-nowrap shrink-0">
            夜袭阳明堡
          </h1>
          <span className="text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="text-xs font-semibold text-amber-300/95 whitespace-nowrap shrink-0">
            {hud.levelChapterLabel}：{hud.levelTitle}
          </span>
          <span className="text-slate-700 hidden lg:inline" aria-hidden="true">
            ·
          </span>
          <p className="text-xs text-slate-400 truncate hidden lg:block">
            {hud.isEndlessLevel
              ? 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 点油桶 · Shift/空格 翻滚 · M 静音'
              : hud.isEscortLevel
                ? 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 拉起/扶战友 · Shift/空格 翻滚 · M 静音'
                : hud.isDefenseLevel
                  ? 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 补给/炸油桶/贴炸装甲车 · Shift/空格 翻滚'
                  : hud.combatMode === 'stealth_blade'
                    ? 'WASD 移动 · E 绕后暗杀/发绿光信号 · 左键 近战防身 · Shift/空格 翻滚 · M 静音'
                    : hud.combatMode === 'recon_only'
                      ? 'WASD 移动 · E 按住标记/摸哨/窃密 · Shift/空格 翻滚 · 严禁鸣枪 · M 静音'
                      : hud.isWireTrenchLevel
                        ? 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 剪网/断电/炸碉堡 · Shift/空格 翻滚'
                        : 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 交互/暗杀/装药 · Shift/空格 翻滚'}
          </p>
        </div>

        {/* Right: Timer & Working Controls (minimum 44x44px hit area on touch devices) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-400 mr-2 hidden sm:inline">
            {formatTime(hud.elapsedTime)}
          </span>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`${
              isTouchDevice
                ? 'min-w-[44px] min-h-[44px] px-2.5 justify-center'
                : 'px-2.5 py-1.5'
            } text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700/80 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer`}
            title={hud.muted ? '开启音效' : '静音'}
            aria-label={hud.muted ? '开启音效' : '静音'}
          >
            {hud.muted ? <VolumeX className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <Volume2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
            <span className="hidden sm:inline">{hud.muted ? '已静音' : '音效'}</span>
          </button>

          {hud.phase === 'PLAYING' || hud.phase === 'PAUSED' ? (
            <button
              type="button"
              onClick={handleTogglePause}
              className={`${
                isTouchDevice
                  ? 'min-w-[44px] min-h-[44px] px-2.5 justify-center'
                  : 'px-2.5 py-1.5'
              } text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700/80 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer`}
              aria-label={hud.phase === 'PAUSED' ? '继续' : '暂停'}
            >
              {hud.phase === 'PAUSED' ? (
                <Play className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              ) : (
                <Pause className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              )}
              <span className={isTouchDevice ? 'hidden sm:inline' : ''}>
                {hud.phase === 'PAUSED' ? '继续' : '暂停'}
              </span>
            </button>
          ) : null}

          {hud.phase !== 'TITLE' ? (
            <button
              type="button"
              onClick={handleRestart}
              className={`${
                isTouchDevice
                  ? 'min-w-[44px] min-h-[44px] px-2.5 justify-center'
                  : 'px-2.5 py-1.5'
              } text-xs font-medium text-amber-200 hover:text-white bg-amber-900/40 hover:bg-amber-800/60 border border-amber-700/60 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer`}
              aria-label="重开"
            >
              <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className={isTouchDevice ? 'hidden sm:inline' : ''}>重开</span>
            </button>
          ) : null}
        </div>
      </header>
      )}

      {/* Compact Floating Top-Edge Mobile HUD (keeps center battlefield 100% clear on landscape phones) */}
      {isTouchDevice && (
        <div className="safe-area-mobile-top fixed top-0 left-0 right-0 z-40 pointer-events-none flex items-start justify-between gap-1.5">
          {/* Top-Left Compact Status Pill: HP + Tactical Status + Ammo/Timer */}
          <div className="pointer-events-none flex items-center gap-1.5 bg-[#0b111b]/72 border border-slate-700/75 rounded-sm px-2 py-1 backdrop-blur-[2px] text-[10px] leading-none whitespace-nowrap">
            <div className="flex items-center gap-0.5" aria-label={`血量 ${hud.hp} / ${hud.maxHp}`}>
              {Array.from({ length: hud.maxHp }).map((_, idx) => {
                const filled = idx < hud.hp;
                return (
                  <span
                    key={idx}
                    className={`w-3 h-2 border ${
                      filled
                        ? hud.hp === 1
                          ? 'bg-red-500 border-red-300'
                          : 'bg-sky-400 border-sky-200'
                        : 'bg-slate-800/90 border-slate-600'
                    }`}
                  />
                );
              })}
            </div>
            <span className="font-mono tabular-nums font-bold text-slate-100">
              {hud.hp}/{hud.maxHp}
            </span>
            <span className="text-slate-600">|</span>
            <span
              className={`font-semibold ${
                hud.isEndlessLevel && hud.phase === 'PLAYING'
                  ? 'text-red-400'
                  : isAlert
                    ? 'text-red-400'
                    : hud.inWater && hud.phase === 'PLAYING'
                      ? 'text-sky-300'
                      : hud.inSorghum && hud.phase === 'PLAYING'
                        ? 'text-lime-300'
                        : 'text-emerald-400'
              }`}
            >
              {hud.isEndlessLevel && hud.phase === 'PLAYING'
                ? `第${hud.endlessWave}波`
                : hud.isDefenseLevel && hud.phase === 'PLAYING'
                  ? `${Math.ceil(hud.defenseCountdown)}s`
                  : hud.isEscortLevel && hud.phase === 'PLAYING'
                    ? hud.riverHoldActive
                      ? `死守${Math.ceil(hud.riverHoldCountdown)}s`
                      : `${hud.breakoutProgressPct}%`
                    : isAlert
                      ? '警报'
                      : hud.inWater
                        ? '涉水'
                        : hud.inSorghum
                          ? '隐蔽'
                          : '潜行'}
            </span>
            {hud.phase === 'PLAYING' && hud.hasFirearm && (
              <>
                <span className="text-slate-600">|</span>
                <span
                  className={`font-mono tabular-nums font-bold ${
                    hud.isReloading
                      ? 'text-amber-300'
                      : hud.magAmmo === 0
                        ? 'text-red-400'
                        : 'text-slate-100'
                  }`}
                >
                  {hud.isReloading ? '换弹' : `${hud.magAmmo}/${hud.ammoReserve}`}
                </span>
              </>
            )}
            <span className="text-slate-600 hidden xs:inline">|</span>
            <span className="font-mono tabular-nums text-slate-300 hidden xs:inline">
              {formatTime(hud.elapsedTime)}
            </span>
          </div>

          {/* Top-Right Compact Corner Buttons (44x44px hit targets hugging safe-area corner) */}
          <div className="pointer-events-auto flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleBgmMute}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-sm bg-[#0b111b]/72 active:bg-slate-700/85 border border-slate-700/75 text-slate-200 cursor-pointer"
              aria-label={hud.bgmMuted ? '开启背景音乐' : '静音背景音乐'}
              title={hud.bgmMuted ? '背景音乐已静音（点击开启）' : '背景音乐播放中（点击静音）'}
            >
              {hud.bgmMuted ? (
                <span className="relative flex items-center justify-center">
                  <Music className="w-4 h-4 text-slate-400 opacity-75" />
                  <span className="absolute w-4 h-[1.5px] bg-red-400 rotate-45" />
                </span>
              ) : (
                <Music className="w-4 h-4 text-amber-300" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-sm bg-[#0b111b]/72 active:bg-slate-700/85 border border-slate-700/75 text-slate-200 cursor-pointer"
              aria-label={hud.muted ? '开启音效' : '静音'}
            >
              {hud.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
            </button>

            {(hud.phase === 'PLAYING' || hud.phase === 'PAUSED') && (
              <button
                type="button"
                onClick={handleTogglePause}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-sm bg-[#0b111b]/72 active:bg-slate-700/85 border border-slate-700/75 text-slate-200 cursor-pointer"
                aria-label={hud.phase === 'PAUSED' ? '继续' : '暂停'}
              >
                {hud.phase === 'PAUSED' ? (
                  <Play className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Pause className="w-4 h-4" />
                )}
              </button>
            )}

            {hud.phase !== 'TITLE' && (
              <button
                type="button"
                onClick={handleRestart}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-sm bg-amber-950/70 active:bg-amber-800/80 border border-amber-700/70 text-amber-200 cursor-pointer"
                aria-label="重开"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Full-Bleed Airfield Canvas Stage (zero black bars on mobile landscape & desktop) */}
      <main className="flex-1 min-h-0 w-full h-full relative overflow-hidden p-0 m-0 bg-black">
        <div ref={stageRef} className="relative w-full h-full overflow-hidden bg-black">
            <canvas
              ref={canvasRef}
              width={VIEWPORT_WIDTH}
              height={VIEWPORT_HEIGHT}
              onMouseMove={(e) => {
                if (performance.now() - lastTouchTimeRef.current < 700) return;
                updateMousePos(e.clientX, e.clientY);
              }}
              onMouseDown={(e) => {
                if (performance.now() - lastTouchTimeRef.current < 700) return;
                engineRef.current?.unlockAudio();
                if (e.button === 0) {
                  updateMousePos(e.clientX, e.clientY);
                  if (engineRef.current) {
                    engineRef.current.input.mouseDown = true;
                  }
                } else if (e.button === 2) {
                  updateMousePos(e.clientX, e.clientY);
                  if (engineRef.current) {
                    engineRef.current.input.grenadeJustPressed = true;
                  }
                }
              }}
              onMouseUp={(e) => {
                if (performance.now() - lastTouchTimeRef.current < 700) return;
                if (e.button === 0 && engineRef.current) {
                  engineRef.current.input.mouseDown = false;
                }
              }}
              onMouseLeave={() => {
                if (engineRef.current) {
                  engineRef.current.input.mouseDown = false;
                }
              }}
              onContextMenu={(e) => e.preventDefault()}
              className={`pixel-canvas w-full h-full block ${
                hud.phase === 'PLAYING' ? 'cursor-none' : 'cursor-default'
              }`}
            />

            {/* Top-Left Collapsible, Ultra-Light Mission HUD (auto-fades to 0.25 when player approaches top-left) */}
            {(hud.phase === 'PLAYING' || hud.phase === 'PAUSED') && (() => {
              const isExpanded = hudPinnedOpen || hudAutoOpen;
              const fadeOpacity =
                hud.playerNearTopLeft && !hudHighlight && !(hudAutoOpen && hud.elapsedTime < 4.2)
                  ? 'opacity-25'
                  : 'opacity-100';

              const renderObjIcon = (id: string, isExtractActive: boolean) => {
                if (id === 'obj_recon_marks') {
                  return <Camera className="w-2.5 h-2.5 shrink-0 text-sky-300" />;
                }
                if (id === 'obj_eliminate_sentries') {
                  return <Crosshair className="w-2.5 h-2.5 shrink-0 text-sky-300" />;
                }
                if (id === 'obj_intel_optional') {
                  return <FileText className="w-2.5 h-2.5 shrink-0 text-amber-300" />;
                }
                if (id === 'obj_cut_wire') {
                  return <Zap className="w-2.5 h-2.5 shrink-0 text-amber-300" />;
                }
                if (id === 'obj_destroy_bunkers') {
                  return <AlertTriangle className="w-2.5 h-2.5 shrink-0 text-orange-400" />;
                }
                if (id === 'obj_generator') {
                  return <ZapOff className="w-2.5 h-2.5 shrink-0 text-sky-300" />;
                }
                if (id === 'obj_destroy_planes') {
                  return <Plane className="w-2.5 h-2.5 shrink-0 text-amber-300" />;
                }
                if (id === 'obj_hold_line' || id === 'obj_protect_bridge') {
                  return <Shield className="w-2.5 h-2.5 shrink-0 text-orange-400" />;
                }
                if (id === 'obj_blast_roadblock' || id === 'obj_endless_survive') {
                  return <Flame className="w-2.5 h-2.5 shrink-0 text-red-400" />;
                }
                if (id === 'obj_armored_truck') {
                  return <AlertTriangle className="w-2.5 h-2.5 shrink-0 text-red-400" />;
                }
                if (id === 'obj_escort_ally') {
                  return <HeartPulse className="w-2.5 h-2.5 shrink-0 text-emerald-300" />;
                }
                if (id === 'obj_officer') {
                  return <Crosshair className="w-2.5 h-2.5 shrink-0 text-red-400" />;
                }
                if (hud.isEscortLevel) {
                  return (
                    <Flag
                      className={`w-2.5 h-2.5 shrink-0 ${
                        isExtractActive ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    />
                  );
                }
                return (
                  <ArrowUpLeft
                    className={`w-2.5 h-2.5 shrink-0 ${
                      isExtractActive ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  />
                );
              };

              return (
                <div
                  className={`pointer-events-none absolute rounded-sm px-2 py-1 transition-opacity duration-200 ${fadeOpacity} ${
                    hudHighlight
                      ? 'bg-[rgba(15,23,42,0.72)] ring-1 ring-amber-400/70'
                      : 'bg-[rgba(15,23,42,0.45)]'
                  }`}
                  style={
                    isTouchDevice
                      ? {
                          left: 'max(8px, env(safe-area-inset-left, 0px))',
                          top: 'calc(max(4px, env(safe-area-inset-top, 0px)) + 30px)',
                        }
                      : { left: '10px', top: '10px' }
                  }
                >
                  {!isExpanded ? (
                    /* Compact single-line collapsed summary */
                    <div className="flex items-center gap-1.5 text-[10px] leading-none whitespace-nowrap">
                      {hud.totalReconPoints > 0 ? (
                        <>
                          <Camera className="w-3 h-3 shrink-0 text-sky-300" />
                          <span className="font-mono tabular-nums font-semibold text-slate-100">
                            标记 {hud.markedReconPoints}/{hud.totalReconPoints}
                          </span>
                          <span className="text-slate-400/70">|</span>
                          {hud.extractionReady ? (
                            <span className="font-semibold text-emerald-300">
                              撤回左下集合点
                            </span>
                          ) : isAlert ? (
                            <span className="font-semibold text-red-300">
                              甩脱搜捕
                            </span>
                          ) : hud.inSorghum ? (
                            <span className="font-semibold text-lime-300">
                              高粱地隐蔽
                            </span>
                          ) : (
                            <span className="text-slate-200">
                              潜行侦察
                            </span>
                          )}
                        </>
                      ) : hud.isRiverLevel ? (
                        <>
                          <Crosshair className="w-3 h-3 shrink-0 text-sky-300" />
                          <span className="font-mono tabular-nums font-semibold text-slate-100">
                            暗哨 {hud.sentriesEliminated}/{hud.sentryTargetTotal}
                          </span>
                          <span className="text-slate-400/70">|</span>
                          {hud.extractionReady ? (
                            <span className="font-semibold text-emerald-300">
                              北岸按E发信号
                            </span>
                          ) : isAlert ? (
                            <span className="font-semibold text-red-300">
                              甩脱追捕
                            </span>
                          ) : hud.inWater ? (
                            <span className="font-semibold text-sky-300">
                              涉水潜行
                            </span>
                          ) : hud.inSorghum ? (
                            <span className="font-semibold text-lime-300">
                              芦苇隐蔽
                            </span>
                          ) : (
                            <span className="text-slate-200">
                              暗夜摸哨
                            </span>
                          )}
                        </>
                      ) : hud.isWireTrenchLevel ? (
                        <>
                          <AlertTriangle className="w-3 h-3 shrink-0 text-orange-400" />
                          <span className="font-mono tabular-nums font-semibold text-slate-100">
                            碉堡 {hud.destroyedBunkers}/{hud.totalBunkers}
                          </span>
                          <span className="text-slate-400/70">|</span>
                          {hud.extractionReady ? (
                            <span className="font-semibold text-emerald-300">
                              突入北侧入口
                            </span>
                          ) : hud.wireBreachesCut === 0 ? (
                            <span className="font-semibold text-amber-300">
                              先剪铁丝网
                            </span>
                          ) : !hud.generatorDestroyed ? (
                            <span className="font-semibold text-sky-300">
                              切断探照灯
                            </span>
                          ) : (
                            <span className="font-semibold text-orange-300">
                              绕后炸碉堡
                            </span>
                          )}
                        </>
                      ) : hud.isEndlessLevel ? (
                        <>
                          <Flame className="w-3 h-3 shrink-0 text-red-400" />
                          <span className="font-mono tabular-nums font-semibold text-amber-200">
                            第{hud.endlessWave}波
                          </span>
                          <span className="text-slate-400/70">|</span>
                          <span className="font-mono tabular-nums font-semibold text-red-300">
                            歼敌 {hud.totalKills}
                          </span>
                          <span className="text-slate-400/70">|</span>
                          <span className="font-mono tabular-nums text-slate-200">
                            坚守 {formatTime(hud.elapsedTime)}
                          </span>
                        </>
                      ) : hud.isDefenseLevel ? (
                        <>
                          <Shield className="w-3 h-3 shrink-0 text-orange-400" />
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              hud.defenseCountdown <= 15 ? 'text-red-300' : 'text-amber-200'
                            }`}
                          >
                            坚守 {Math.ceil(hud.defenseCountdown)}s
                          </span>
                          {hud.hasDefenseBridge && (
                            <>
                              <span className="text-slate-400/70">|</span>
                              <span
                                className={`font-mono tabular-nums font-semibold ${
                                  hud.defenseBridgeHp <= 35
                                    ? 'text-red-300'
                                    : hud.defenseBridgeHp <= 65
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                }`}
                              >
                                木桥 {Math.round(hud.defenseBridgeHp)}%
                              </span>
                            </>
                          )}
                          {hud.armoredTruckActive ? (
                            <>
                              <span className="text-slate-400/70">|</span>
                              <span className="font-semibold text-red-300">装甲车!</span>
                            </>
                          ) : (
                            <>
                              <span className="text-slate-400/70">|</span>
                              <span
                                className={`font-mono tabular-nums font-semibold ${
                                  hud.defenseBreaches >= 3
                                    ? 'text-red-300'
                                    : hud.defenseBreaches > 0
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                }`}
                              >
                                突破 {hud.defenseBreaches}/{hud.defenseMaxBreaches}
                              </span>
                            </>
                          )}
                        </>
                      ) : hud.isEscortLevel ? (
                        <>
                          <HeartPulse className="w-3 h-3 shrink-0 text-emerald-300" />
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              hud.allyHp <= 2 ? 'text-red-300' : 'text-sky-200'
                            }`}
                          >
                            {hud.allyName} {hud.allyHp}/{hud.allyMaxHp}
                          </span>
                          <span className="text-slate-400/70">|</span>
                          {hud.riverHoldActive ? (
                            <span className="font-mono tabular-nums font-semibold text-red-300">
                              河岸死守 {Math.ceil(hud.riverHoldCountdown)}s
                            </span>
                          ) : (
                            <>
                              <span className="font-mono tabular-nums font-semibold text-amber-200">
                                突围 {hud.breakoutProgressPct}%
                              </span>
                              <span className="text-slate-400/70">|</span>
                              <span
                                className={`font-semibold ${
                                  hud.allyKneeling
                                    ? 'text-amber-300'
                                    : hud.allyLagging
                                      ? 'text-amber-300'
                                      : hud.playerInExtraction && !hud.allyInExtraction
                                        ? 'text-sky-300'
                                        : 'text-emerald-300'
                                }`}
                              >
                                {hud.allyKneeling
                                  ? '半跪按E拉起!'
                                  : hud.allyLagging
                                    ? '战友掉队!'
                                    : hud.playerInExtraction && !hud.allyInExtraction
                                      ? '等战友入区'
                                      : '向东归队'}
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <Plane className="w-3 h-3 shrink-0 text-amber-300" />
                          <span className="font-mono tabular-nums font-semibold text-slate-100">
                            敌机 {hud.destroyedAircraft}/{hud.totalAircraft}
                          </span>
                          <span className="text-slate-400/70">|</span>
                          {hud.extractionCountdownActive ? (
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                hud.extractionCountdown <= 15 ? 'text-red-300' : 'text-emerald-300'
                              }`}
                            >
                              倒计时 {Math.ceil(hud.extractionCountdown)}s
                            </span>
                          ) : hud.powerOutageLeft > 0 ? (
                            <span className="font-mono tabular-nums font-semibold text-sky-300">
                              断电 {Math.ceil(hud.powerOutageLeft)}s
                            </span>
                          ) : (
                            <span className="font-mono tabular-nums text-slate-300">
                              倒计时 {Math.ceil(hud.extractionCountdown)}s
                            </span>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleHud();
                        }}
                        className="pointer-events-auto ml-1 px-1 py-0.5 text-[9px] text-amber-200/90 hover:text-white bg-slate-800/60 hover:bg-slate-700/80 rounded-sm flex items-center gap-0.5 cursor-pointer"
                        title="按 Tab 展开任务清单"
                      >
                        <span>Tab展开</span>
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ) : (
                    /* Compact icon-driven expanded checklist */
                    <div className="flex flex-col gap-1 min-w-[144px]">
                      <div className="flex items-center justify-between gap-2 text-[10px] leading-none pb-0.5 border-b border-slate-500/25">
                        <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                          <span>任务</span>
                          {hud.ghostChallengeCompleted && (
                            <span className="text-[9px] text-sky-300">★幽灵</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleHud();
                          }}
                          className="pointer-events-auto px-1 py-0.5 text-[9px] text-slate-300 hover:text-white bg-slate-800/55 hover:bg-slate-700/80 rounded-sm flex items-center gap-0.5 cursor-pointer"
                          title="按 Tab 收起任务清单"
                        >
                          <span>收起</span>
                          <ChevronUp className="w-2.5 h-2.5" />
                        </button>
                      </div>

                      <ul className="flex flex-col gap-0.5">
                        {hud.objectives.map((obj) => {
                          const isExtractActive =
                            obj.type === 'reach' && !obj.locked && !obj.completed;
                          const isExtractUrgent =
                            isExtractActive &&
                            hud.extractionCountdownActive &&
                            hud.extractionCountdown <= 15;
                          return (
                            <li
                              key={obj.id}
                              className="flex items-center gap-1.5 text-[10px] leading-tight whitespace-nowrap"
                            >
                              {obj.completed ? (
                                <span className="w-3 h-3 shrink-0 flex items-center justify-center bg-emerald-500/25 border border-emerald-400/80 text-emerald-300">
                                  <Check className="w-2 h-2" strokeWidth={3} />
                                </span>
                              ) : obj.locked ? (
                                <span className="w-3 h-3 shrink-0 flex items-center justify-center bg-slate-900/50 border border-slate-500/60 text-slate-400">
                                  <Lock className="w-2 h-2" />
                                </span>
                              ) : isExtractActive ? (
                                <span className="w-3 h-3 shrink-0 flex items-center justify-center bg-emerald-500/30 border border-emerald-400 text-emerald-300">
                                  <ArrowUpLeft className="w-2.5 h-2.5" strokeWidth={3} />
                                </span>
                              ) : (
                                <span className="w-3 h-3 shrink-0 border border-slate-400/75 bg-slate-900/40" />
                              )}

                              {renderObjIcon(obj.id, isExtractActive)}

                              <span
                                className={
                                  obj.completed
                                    ? 'text-emerald-300/80 line-through'
                                    : obj.locked
                                      ? 'text-slate-400'
                                      : isExtractActive
                                        ? 'text-emerald-300 font-semibold'
                                        : obj.optional
                                          ? 'text-slate-200'
                                          : 'text-slate-50 font-medium'
                                }
                              >
                                {obj.title}
                              </span>

                              {obj.target > 1 ? (
                                <span
                                  className={`ml-auto pl-2 font-mono tabular-nums text-[10px] shrink-0 ${
                                    obj.completed
                                      ? 'text-emerald-400'
                                      : 'text-amber-300 font-semibold'
                                  }`}
                                >
                                  {obj.current}/{obj.target}
                                </span>
                              ) : obj.badgeText ? (
                                <span
                                  className={`ml-auto pl-2 font-mono tabular-nums text-[9px] shrink-0 ${
                                    isExtractUrgent
                                      ? 'text-red-400 font-bold'
                                      : isExtractActive
                                        ? 'text-emerald-300 font-semibold'
                                        : obj.id === 'obj_generator'
                                          ? 'text-sky-300 font-semibold'
                                          : obj.id === 'obj_officer'
                                            ? 'text-emerald-300 font-semibold'
                                            : 'text-slate-400'
                                  }`}
                                >
                                  {obj.badgeText}
                                </span>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Top-Right Minimalist Independent BGM Mute Toggle (desktop; mobile uses top-right bar) */}
            {!isTouchDevice && (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleBgmMute();
                }}
                aria-label={hud.bgmMuted ? '开启背景音乐' : '关闭背景音乐'}
                title={hud.bgmMuted ? '背景音乐已静音（点击开启）' : '背景音乐播放中（点击静音）'}
                className={`pointer-events-auto absolute right-[10px] top-[10px] z-30 w-8 h-8 rounded-sm border flex items-center justify-center transition-colors cursor-pointer ${
                  hud.bgmMuted
                    ? 'bg-[rgba(15,23,42,0.62)] border-slate-600/70 text-slate-400 hover:text-slate-200'
                    : 'bg-[rgba(15,23,42,0.58)] border-amber-400/50 text-amber-300 hover:text-amber-200 hover:bg-[rgba(15,23,42,0.78)]'
                }`}
              >
                {hud.bgmMuted ? (
                  <span className="relative flex items-center justify-center">
                    <Music className="w-3.5 h-3.5 opacity-65" />
                    <span className="absolute w-4 h-[1.5px] bg-red-400 rotate-45" />
                  </span>
                ) : (
                  <Music className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            {/* Phase 3 Active 60-Second Extraction Countdown Banner */}
            {hud.phase === 'PLAYING' && hud.extractionCountdownActive && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 px-3 sm:px-4 py-1 sm:py-1.5 border backdrop-blur-[2px] flex items-center gap-2 text-[11px] sm:text-xs font-semibold ${
                  isTouchDevice ? 'top-[max(4px,env(safe-area-inset-top))] scale-[0.84] origin-top' : 'top-2.5'
                } ${
                  hud.extractionCountdown <= 15
                    ? 'bg-red-950/90 border-red-400 text-red-100'
                    : 'bg-[#0f1724]/90 border-emerald-400/90 text-emerald-200'
                }`}
              >
                <ArrowUpLeft className="w-4 h-4 shrink-0 text-emerald-300" />
                <span>北侧铁丝网缺口已开 · 限时撤离</span>
                <span
                  className={`font-mono tabular-nums text-sm font-bold ${
                    hud.extractionCountdown <= 15 ? 'text-red-300' : 'text-amber-300'
                  }`}
                >
                  {formatTime(Math.ceil(hud.extractionCountdown))}
                </span>
              </div>
            )}

            {/* Level 5 Active 90-Second Roadblock Defense + Bridge Durability + Armored Truck Banner */}
            {hud.phase === 'PLAYING' && hud.isDefenseLevel && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 ${
                  isTouchDevice ? 'top-[max(4px,env(safe-area-inset-top))] scale-[0.78] origin-top' : 'top-2.5 gap-1.5'
                }`}
              >
                <div
                  className={`px-3.5 py-1.5 border backdrop-blur-[2px] flex items-center gap-2.5 text-xs font-semibold whitespace-nowrap ${
                    (hud.hasDefenseBridge && hud.defenseBridgeHp <= 35) ||
                    hud.defenseCountdown <= 15 ||
                    hud.defenseBreaches >= 3
                      ? 'bg-red-950/90 border-red-400 text-red-100'
                      : 'bg-[#1a130b]/90 border-orange-400/85 text-amber-100'
                  }`}
                >
                  <Shield
                    className={`w-4 h-4 shrink-0 ${
                      (hud.hasDefenseBridge && hud.defenseBridgeHp <= 35) ||
                      hud.defenseCountdown <= 15
                        ? 'text-red-300'
                        : 'text-orange-400'
                    }`}
                  />
                  <span>第 {hud.defenseWave}/3 波 · 坚守</span>
                  <span
                    className={`font-mono tabular-nums text-sm font-bold ${
                      hud.defenseCountdown <= 15 ? 'text-red-300' : 'text-amber-300'
                    }`}
                  >
                    {formatTime(Math.ceil(hud.defenseCountdown))}
                  </span>
                  {hud.hasDefenseBridge && (
                    <>
                      <span className="text-slate-500">|</span>
                      <span className="text-slate-200">撤离木桥</span>
                      <div className="w-16 h-2 bg-slate-800 border border-slate-600 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${
                            hud.defenseBridgeHp <= 35
                              ? 'bg-red-500'
                              : hud.defenseBridgeHp <= 65
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                          }`}
                          style={{
                            width: `${Math.max(
                              0,
                              Math.min(100, (hud.defenseBridgeHp / Math.max(1, hud.defenseBridgeMaxHp)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                      <span
                        className={`font-mono tabular-nums ${
                          hud.defenseBridgeHp <= 35
                            ? 'text-red-300 font-bold'
                            : hud.defenseBridgeHp <= 65
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {Math.round(hud.defenseBridgeHp)}%
                      </span>
                    </>
                  )}
                  <span className="text-slate-500">|</span>
                  <span
                    className={`font-mono tabular-nums ${
                      hud.defenseBreaches >= 3
                        ? 'text-red-300 font-bold'
                        : hud.defenseBreaches > 0
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    突破 {hud.defenseBreaches}/{hud.defenseMaxBreaches}
                  </span>
                </div>

                {hud.armoredTruckActive && (
                  <div className="px-3.5 py-1 bg-red-950/92 border border-red-400/95 text-[11px] font-semibold text-red-100 flex items-center gap-2 whitespace-nowrap shadow-lg">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                    <span>日军装甲卡车来袭！正面跳弹 · 用手榴弹/油桶/侧翼[E]摧毁</span>
                    <div className="w-16 h-1.5 bg-slate-900 border border-red-400/70 overflow-hidden">
                      <div
                        className="h-full bg-red-400 transition-all duration-100"
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(100, (hud.armoredTruckHp / Math.max(1, hud.armoredTruckMaxHp)) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-amber-300">
                      {Math.round((hud.armoredTruckHp / Math.max(1, hud.armoredTruckMaxHp)) * 100)}%
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Level 6 Active Wounded Ally Escort, Kneeling Alert & 15s Riverbank Hold Banner */}
            {hud.phase === 'PLAYING' && hud.isEscortLevel && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 px-3 sm:px-3.5 py-1 sm:py-1.5 border backdrop-blur-[2px] flex items-center gap-2 text-xs font-semibold whitespace-nowrap ${
                  isTouchDevice ? 'top-[max(4px,env(safe-area-inset-top))] scale-[0.78] origin-top' : 'top-2.5 gap-2.5'
                } ${
                  hud.riverHoldActive
                    ? 'bg-red-950/92 border-amber-400 text-amber-100 shadow-lg'
                    : hud.allyKneeling || hud.allyHp <= 2 || hud.allyLagging
                      ? 'bg-red-950/90 border-red-400 text-red-100'
                      : 'bg-[#17120c]/90 border-amber-400/85 text-amber-100'
                }`}
              >
                <HeartPulse
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hud.allyHp <= 2 || hud.allyKneeling ? 'text-red-300' : 'text-emerald-300'
                  }`}
                />
                <span>{hud.allyName}</span>
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: hud.allyMaxHp }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`w-2.5 h-2.5 border ${
                        idx < hud.allyHp
                          ? hud.allyHp <= 2
                            ? 'bg-red-500 border-red-200'
                            : 'bg-emerald-400 border-emerald-200'
                          : 'bg-slate-800 border-slate-600'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-slate-500">|</span>
                {hud.riverHoldActive ? (
                  <>
                    <Shield className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                    <span className="text-red-200 font-bold">河岸死守 · 等待接应船靠岸</span>
                    <span className="font-mono tabular-nums text-sm font-black text-amber-300">
                      {Math.ceil(hud.riverHoldCountdown)}s
                    </span>
                    {hud.allyKneeling && (
                      <span className="text-amber-300 font-bold">· 半跪[E]拉起!</span>
                    )}
                  </>
                ) : (
                  <>
                    <Flag className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                    <span className="text-slate-200">河岸距离</span>
                    <div className="w-20 h-2 bg-slate-800 border border-slate-600 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-orange-400 to-emerald-400 transition-all duration-150"
                        style={{ width: `${hud.breakoutProgressPct}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-amber-300">
                      {hud.breakoutProgressPct}%
                    </span>
                    {hud.allyKneeling ? (
                      <span className="text-amber-300 font-bold">· 林小栓半跪！按[E]拉起领补给</span>
                    ) : hud.allyLagging ? (
                      <span className="text-amber-300 font-bold">· 回援搀扶[E]</span>
                    ) : hud.playerInExtraction && !hud.allyInExtraction ? (
                      <span className="text-sky-300 font-bold">· 掩护林小栓入区</span>
                    ) : hud.allyBoostActive ? (
                      <span className="text-emerald-300 font-bold">· 冲刺中</span>
                    ) : hud.hasFireFront ? (
                      <span className="text-orange-300 font-bold">· 烈火西逼!</span>
                    ) : null}
                  </>
                )}
              </div>
            )}

            {/* Level 7 Endless Last Stand Top Banner */}
            {hud.phase === 'PLAYING' && hud.isEndlessLevel && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 px-3 sm:px-4 py-1 sm:py-1.5 bg-[#1b0e0d]/92 border border-red-500/85 backdrop-blur-[2px] flex items-center gap-2 text-xs font-semibold text-amber-100 whitespace-nowrap shadow-lg ${
                  isTouchDevice ? 'top-[max(4px,env(safe-area-inset-top))] scale-[0.82] origin-top' : 'top-2.5 gap-2.5'
                }`}
              >
                <Flame className="w-4 h-4 shrink-0 text-red-400" />
                <span className="text-amber-300 font-bold">第 {hud.endlessWave} 波攻势</span>
                <span className="text-slate-500">|</span>
                <span className="text-slate-200">坚守</span>
                <span className="font-mono tabular-nums text-sm font-bold text-amber-200">
                  {formatTime(hud.elapsedTime)}
                </span>
                <span className="text-slate-500">|</span>
                <span className="text-slate-200">歼敌</span>
                <span className="font-mono tabular-nums text-sm font-bold text-red-300">
                  {hud.totalKills}
                </span>
              </div>
            )}

            {/* Temporary Golden Core Intel Stolen Banner */}
            {hud.phase === 'PLAYING' && hud.intelBannerText && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#1c1608]/92 border border-amber-400/90 shadow-lg flex items-center gap-2 text-xs font-semibold text-amber-200 whitespace-nowrap ${
                  hud.extractionCountdownActive ||
                  hud.isDefenseLevel ||
                  hud.isEscortLevel ||
                  hud.isEndlessLevel
                    ? hud.armoredTruckActive
                      ? 'top-20'
                      : 'top-12'
                    : 'top-2.5'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                <span>{hud.intelBannerText}</span>
                <span className="font-mono text-[10px] text-amber-300/90 pl-1 border-l border-amber-500/40">
                  +1500
                </span>
              </div>
            )}

            {/* Level 1 Opening Centered Semi-Transparent Stealth Tip Card */}
            {hud.phase === 'PLAYING' && hud.levelId === 1 && hud.openingTipActive && (
              <div
                className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#070b12]/32"
                onMouseDown={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="relative w-full max-w-[336px] sm:max-w-[388px] bg-[#0e1522]/86 border border-amber-400/60 backdrop-blur-[3px] shadow-[0_14px_40px_rgba(0,0,0,0.68)] px-5 py-4 text-left">
                  <span className="pointer-events-none absolute top-0 left-0 w-2.5 h-2.5 border-t-2 border-l-2 border-amber-300/90" />
                  <span className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t-2 border-r-2 border-amber-300/90" />
                  <span className="pointer-events-none absolute bottom-0 left-0 w-2.5 h-2.5 border-b-2 border-l-2 border-amber-300/90" />
                  <span className="pointer-events-none absolute bottom-0 right-0 w-2.5 h-2.5 border-b-2 border-r-2 border-amber-300/90" />

                  <div className="flex items-center gap-2 pb-2.5 mb-2.5 border-b border-amber-400/25">
                    <Sword className="w-4 h-4 text-red-400 shrink-0" />
                    <h3 className="text-sm sm:text-[15px] font-bold tracking-wider text-amber-200">
                      行动提示 · 潜行摸哨
                    </h3>
                  </div>

                  <p className="text-xs sm:text-[13px] leading-relaxed text-slate-200/95 mb-4">
                    本关仅使用冷兵器（大刀/匕首）。从敌军背后靠近出现
                    <span className="text-red-400 font-semibold">【红色暗杀标记】</span>
                    {isTouchDevice
                      ? '时，点击攻击键即可一击必杀。'
                      : '时，点击左键即可一击必杀。'}
                  </p>

                  <button
                    type="button"
                    onClick={handleDismissOpeningTip}
                    className="w-full min-h-[42px] px-4 py-2 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-[#130f0a] font-bold text-sm tracking-widest border border-amber-200/70 shadow-md transition-colors cursor-pointer"
                  >
                    我知道了
                  </button>
                </div>
              </div>
            )}

            {/* Opening 3-Second Telegram Subtitle */}
            {hud.phase === 'PLAYING' && !hud.openingTipActive && hud.telegramSubtitle && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 max-w-[68%] bg-[#17130d]/92 border border-[#a88e5d]/85 px-4 py-2 shadow-xl flex items-center gap-2.5 text-xs text-[#f8eedb] ${
                  isTouchDevice ? 'bottom-6' : 'bottom-3'
                }`}
              >
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold tracking-wider bg-amber-500/20 border border-amber-400/70 text-amber-300 shrink-0">
                  战地密电
                </span>
                <span className="leading-snug">{hud.telegramSubtitle}</span>
              </div>
            )}

            {/* Key-Node Tactical Radio Dialogue Caption */}
            {hud.phase === 'PLAYING' && !hud.telegramSubtitle && hud.radioLine && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 max-w-[66%] bg-[#0e1622]/90 border border-sky-400/55 px-3.5 py-1.5 shadow-lg flex items-center gap-2 text-xs text-slate-100 ${
                  isTouchDevice ? 'bottom-6' : 'bottom-3'
                }`}
              >
                <Radio className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                <span className="text-amber-300 font-semibold shrink-0">
                  [{hud.radioLine.speaker}]
                </span>
                <span className="leading-snug">{hud.radioLine.text}</span>
              </div>
            )}

            {/* Bottom-Left Compact Weapon Resource HUD (Desktop only; shown directly on mobile buttons on touch devices) */}
            {hud.phase === 'PLAYING' && hud.hasFirearm && !isTouchDevice && (
              <div className="pointer-events-none absolute left-3 bottom-3 bg-[#0f1724]/88 border border-slate-600/80 px-3 py-1.5 backdrop-blur-[2px] flex items-center gap-2.5 text-xs whitespace-nowrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">弹匣</span>
                  {hud.isReloading ? (
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-amber-300">
                        换弹中
                      </span>
                      <div className="w-12 h-1.5 bg-slate-800 border border-slate-600 overflow-hidden">
                        <div
                          className="h-full bg-amber-400 transition-all duration-75"
                          style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <span
                      className={`font-mono tabular-nums font-bold ${
                        hud.magAmmo === 0
                          ? 'text-red-400'
                          : hud.magAmmo <= 2
                            ? 'text-amber-300'
                            : 'text-slate-100'
                      }`}
                    >
                      {hud.magAmmo}
                      <span className="text-slate-500 font-normal">/</span>
                      <span
                        className={
                          hud.ammoReserve === 0 ? 'text-red-400' : 'text-slate-300 font-medium'
                        }
                      >
                        {hud.ammoReserve}
                      </span>
                    </span>
                  )}
                  <span className="text-[10px] text-slate-500 font-mono">[R]</span>
                </div>

                {hud.maxGrenades > 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">
                      |
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">手榴弹</span>
                      <span
                        className={`font-mono tabular-nums font-bold ${
                          hud.grenadesLeft > 0 ? 'text-amber-300' : 'text-slate-500'
                        }`}
                      >
                        ×{hud.grenadesLeft}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">[右键/G]</span>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Bottom-Right Compact HUD (Desktop only; kept clear on mobile so right-hand action arc never overlaps) */}
            {hud.phase === 'PLAYING' && !isTouchDevice && (
              <div className="pointer-events-none absolute right-3 bottom-3 bg-[#0f1724]/88 border border-slate-600/80 px-3.5 py-2.5 flex flex-col gap-1.5 text-right backdrop-blur-[2px]">
                {hud.totalReconPoints > 0 ? (
                  <>
                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">侦察标记</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.totalReconPoints }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-3 h-3 border ${
                              i < hud.markedReconPoints
                                ? 'bg-sky-400 border-sky-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-sky-300 font-semibold w-7 text-right">
                        {hud.markedReconPoints}/{hud.totalReconPoints}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">隐蔽状态</span>
                      <span
                        className={`font-semibold flex items-center gap-1 ${
                          hud.inSorghum ? 'text-lime-300' : 'text-amber-200'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        {hud.inSorghum ? '高粱地隐蔽' : '开阔暴露'}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">巡逻敌军</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {hud.aliveEnemies} 名
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.extractionReady ? (
                        <span className="text-emerald-400 font-semibold">
                          三处要害已绘妥 · 速撤至左下角集合点
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          严禁鸣枪 · 贴近高粱地 · 按住 E 标记目标
                        </span>
                      )}
                    </div>
                  </>
                ) : hud.isRiverLevel ? (
                  <>
                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">河岸暗哨</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.sentryTargetTotal }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-3 h-3 border ${
                              i < hud.sentriesEliminated
                                ? 'bg-sky-400 border-sky-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-sky-300 font-semibold w-7 text-right">
                        {hud.sentriesEliminated}/{hud.sentryTargetTotal}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">所处地形</span>
                      <span
                        className={`font-semibold flex items-center gap-1 ${
                          hud.inWater
                            ? 'text-sky-300'
                            : hud.inSorghum
                              ? 'text-lime-300'
                              : 'text-amber-200'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        {hud.inWater ? '涉水减速 70%' : hud.inSorghum ? '芦苇隐蔽' : '河滩开阔'}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">无声暗杀</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {hud.silentKills} 名
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.extractionReady ? (
                        <span className="text-emerald-400 font-semibold">
                          暗哨全清 · 赴北岸接应点按 E 发绿光信号
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          浅滩慢行避水花 · 绕后按 E 无声暗杀
                        </span>
                      )}
                    </div>
                  </>
                ) : hud.isWireTrenchLevel ? (
                  <>
                    {hud.reinforcementIncoming && hud.reinforcementGateLabel && (
                      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-red-400 pb-1 border-b border-red-900/60">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>增援预警：{hud.reinforcementGateLabel}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">定时炸药</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.totalBunkers }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-3 h-3 border ${
                              i < hud.explosivesLeft
                                ? 'bg-amber-400 border-amber-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-amber-300 font-semibold w-7 text-right">
                        {hud.explosivesLeft}/{hud.totalBunkers}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">机枪碉堡</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-50">
                        剩余 {Math.max(0, hud.totalBunkers - hud.destroyedBunkers)} / {hud.totalBunkers} 座
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">破障进度</span>
                      <span className="text-[11px] font-semibold">
                        <span className={hud.wireBreachesCut > 0 ? 'text-emerald-300' : 'text-amber-200'}>
                          铁丝网{hud.wireBreachesCut > 0 ? '已开' : '未剪'}
                        </span>
                        <span className="text-slate-500 mx-1">·</span>
                        <span className={hud.generatorDestroyed ? 'text-sky-300' : 'text-slate-300'}>
                          电源{hud.generatorDestroyed ? '已断' : '供电'}
                        </span>
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.extractionReady ? (
                        <span className="text-emerald-400 font-semibold">
                          外围火力全哑 · 直扑北侧机场入口缺口
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          按住 E 剪网 · 绕至碉堡侧后方按 E 安放炸药
                        </span>
                      )}
                    </div>
                  </>
                ) : hud.isEndlessLevel ? (
                  <>
                    {hud.reinforcementIncoming && hud.reinforcementGateLabel && (
                      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-red-400 pb-1 border-b border-red-900/60">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>敌军反扑：{hud.reinforcementGateLabel}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">木柄手榴弹</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.maxGrenades }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-3 h-3 border ${
                              i < hud.grenadesLeft
                                ? 'bg-amber-400 border-amber-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-amber-300 font-semibold w-7 text-right">
                        {hud.grenadesLeft}/{hud.maxGrenades}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">场上敌军</span>
                      <span className="font-mono tabular-nums font-semibold text-red-300">
                        {hud.aliveEnemies} / {hud.maxEnemiesCap} 名
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">历史纪录</span>
                      <span className="font-mono tabular-nums text-amber-200">
                        {hud.endlessBest.bestTime > 0
                          ? `${formatTime(hud.endlessBest.bestTime)} · ${hud.endlessBest.bestKills}杀`
                          : '首战待创'}
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      <span className="text-amber-200/95">
                        击杀军官掉落弹药、手榴弹与医疗包 · 死守阳明堡！
                      </span>
                    </div>
                  </>
                ) : hud.isDefenseLevel ? (
                  <>
                    {hud.reinforcementIncoming && hud.reinforcementGateLabel && (
                      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-red-400 pb-1 border-b border-red-900/60">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>敌军攻势：{hud.reinforcementGateLabel}</span>
                      </div>
                    )}

                    {hud.hasDefenseBridge && (
                      <div className="flex items-center justify-end gap-2.5 text-xs">
                        <span className="text-slate-300">撤离木桥</span>
                        <div className="w-20 h-2 bg-slate-800 border border-slate-600 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-150 ${
                              hud.defenseBridgeHp <= 35
                                ? 'bg-red-500'
                                : hud.defenseBridgeHp <= 65
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400'
                            }`}
                            style={{
                              width: `${Math.max(
                                0,
                                Math.min(
                                  100,
                                  (hud.defenseBridgeHp / Math.max(1, hud.defenseBridgeMaxHp)) * 100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold w-9 text-right ${
                            hud.defenseBridgeHp <= 35
                              ? 'text-red-400'
                              : hud.defenseBridgeHp <= 65
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          {Math.round(hud.defenseBridgeHp)}%
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">木柄手榴弹</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.maxGrenades }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-3 h-3 border ${
                              i < hud.grenadesLeft
                                ? 'bg-amber-400 border-amber-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-amber-300 font-semibold w-7 text-right">
                        {hud.grenadesLeft}/{hud.maxGrenades}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">战地设施</span>
                      <span className="text-[11px] font-semibold">
                        <span className={hud.ammoDepotReady ? 'text-emerald-300' : 'text-slate-400'}>
                          {hud.ammoDepotReady
                            ? '补给箱就绪'
                            : `补给冷却 ${Math.ceil(hud.ammoDepotCooldown)}s`}
                        </span>
                        <span className="text-slate-500 mx-1">·</span>
                        <span
                          className={
                            hud.armoredTruckActive
                              ? 'text-red-400'
                              : hud.armoredTruckDestroyed
                                ? 'text-emerald-300'
                                : 'text-slate-300'
                          }
                        >
                          {hud.armoredTruckActive
                            ? '装甲车来袭'
                            : hud.armoredTruckDestroyed
                              ? '装甲车已毁'
                              : '装甲车警戒'}
                        </span>
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.armoredTruckActive ? (
                        <span className="text-red-300 font-semibold">
                          装甲车正面跳弹！掷手榴弹、炸油桶或绕侧按 E 贴炸
                        </span>
                      ) : hud.courierSpawned && !hud.courierKilled ? (
                        <span className="text-amber-300 font-semibold">
                          北侧现传令军官 · 优先点杀直奔木桥的敌工兵！
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          拦截直奔左侧木桥的敌工兵 · 右键/G 掷手榴弹
                        </span>
                      )}
                    </div>
                  </>
                ) : hud.isEscortLevel ? (
                  <>
                    {hud.reinforcementIncoming && hud.reinforcementGateLabel && (
                      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-red-400 pb-1 border-b border-red-900/60">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>后方追兵：{hud.reinforcementGateLabel}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">负伤战友 · {hud.allyName}</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.allyMaxHp }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-2.5 h-2.5 border ${
                              i < hud.allyHp
                                ? hud.allyHp <= 2
                                  ? 'bg-red-500 border-red-200'
                                  : 'bg-emerald-400 border-emerald-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-emerald-300 font-semibold w-7 text-right">
                        {hud.allyHp}/{hud.allyMaxHp}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">木柄手榴弹</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.maxGrenades }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-3 h-3 border ${
                              i < hud.grenadesLeft
                                ? 'bg-amber-400 border-amber-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-amber-300 font-semibold w-7 text-right">
                        {hud.grenadesLeft}/{hud.maxGrenades}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">
                        {hud.riverHoldActive ? '河岸死守' : '突围进度'}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          hud.riverHoldActive ? 'text-red-300' : 'text-amber-200'
                        }`}
                      >
                        {hud.riverHoldActive
                          ? `剩余 ${Math.ceil(hud.riverHoldCountdown)} 秒 · 歼敌 ${hud.totalKills} 名`
                          : `${hud.breakoutProgressPct}% · 歼敌 ${hud.totalKills} 名`}
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.allyKneeling ? (
                        <span className="text-amber-300 font-semibold">
                          林小栓半跪喘息！速靠近按 E 拉起并领战友补给
                        </span>
                      ) : hud.riverHoldActive ? (
                        <span className="text-red-300 font-semibold">
                          死守河岸 15 秒！击退反扑并护住林小栓
                        </span>
                      ) : hud.allyLagging ? (
                        <span className="text-amber-300 font-semibold">
                          林小栓掉队！靠近按 E 搀扶加速 · 警惕西侧逼近火墙
                        </span>
                      ) : hud.playerInExtraction && !hud.allyInExtraction ? (
                        <span className="text-emerald-300 font-semibold">
                          已抵滹沱河岸 · 掩护林小栓入区触发接应倒计时
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          躲避西侧蔓延烈火与迫击炮 · 按 E 拉起战友领补给
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    {hud.reinforcementIncoming && hud.reinforcementGateLabel && (
                      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-red-400 pb-1 border-b border-red-900/60">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>增援预警：{hud.reinforcementGateLabel}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">剩余炸药</span>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: hud.totalAircraft }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-3 h-3 border ${
                              i < hud.explosivesLeft
                                ? 'bg-amber-400 border-amber-200'
                                : 'bg-slate-800 border-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="font-mono tabular-nums text-amber-300 font-semibold w-7 text-right">
                        {hud.explosivesLeft}/{hud.totalAircraft}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">剩余敌机</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-50">
                        {remainingAircraft} / {hud.totalAircraft} 架
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-3 text-xs">
                      <span className="text-slate-300">场上敌军</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {hud.aliveEnemies} / {hud.maxEnemiesCap}
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.extractionReady ? (
                        <span className="text-emerald-400 font-semibold">
                          敌机全毁 · 45秒内冲出左上北侧缺口
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          东侧敌机可引爆航空油库连环摧毁
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Title Screen Overlay with 6-Chapter Campaign Selector */}
            {hud.phase === 'TITLE' && (
              <div className="absolute inset-0 bg-[#090e16]/76 flex items-start sm:items-center justify-center p-2 sm:p-5 overflow-y-auto touch-scroll-y z-40">
                <div className="w-full max-w-2xl bg-[#0f1724]/96 border border-slate-600/90 p-4 sm:p-6 shadow-2xl my-auto">
                  {/* Top Title Row & Section Switcher */}
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3.5">
                    <div>
                      <div className="text-[11px] font-mono text-amber-400/95 tracking-widest mb-1">
                        1937 · 山西代县 · 第129师夜袭阳明堡战役
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-bold tracking-wider text-slate-50 leading-none">
                        夜袭阳明堡
                      </h2>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTitleTab('chapters')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-sm border transition-colors flex items-center gap-1.5 cursor-pointer ${
                          titleTab === 'chapters'
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>选择章节</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTitleTab('guide')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-sm border transition-colors cursor-pointer ${
                          titleTab === 'guide'
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        战术与兵种
                      </button>
                    </div>
                  </div>

                  {titleTab === 'chapters' ? (
                    <>
                      {/* 6 Campaign Chapters + Level 7 Endless Mode Card */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-2.5">
                        {LEVELS.map((lvl) => {
                          const canPlay = lvl.playable && isLevelUnlockedInSave(lvl.id, saveData);
                          const record = saveData.levelRecords[lvl.id];

                          if (lvl.isEndless) {
                            const hasEndlessRecord =
                              saveData.endlessBest.bestSurvivalSeconds > 0 ||
                              saveData.endlessBest.bestKills > 0;
                            return (
                              <button
                                key={lvl.id}
                                type="button"
                                onClick={() => handleSelectChapter(lvl)}
                                className="col-span-2 sm:col-span-3 group text-left px-3.5 py-2.5 border rounded-sm transition-all cursor-pointer bg-gradient-to-r from-[#23100e]/95 via-[#1c120d]/95 to-[#22140a]/95 border-red-500/80 hover:border-amber-400 hover:from-[#2d1310] hover:to-[#2c1a0c] shadow-[0_0_18px_rgba(220,38,38,0.2)] flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 mb-0.5">
                                    <span className="text-[11px] font-mono font-bold text-red-400">
                                      {lvl.chapterLabel}
                                    </span>
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 leading-none border bg-red-500/25 border-red-400/85 text-red-200">
                                      无尽模式 · 始终开放
                                    </span>
                                    {hasEndlessRecord && (
                                      <span className="text-[10px] font-mono text-amber-300 bg-amber-950/60 border border-amber-500/40 px-1.5 py-0.5 leading-none">
                                        最佳坚守 {formatTime(saveData.endlessBest.bestSurvivalSeconds)} · 最高击杀 {saveData.endlessBest.bestKills} 名
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-baseline gap-2">
                                    <span className="text-sm font-bold tracking-wide text-amber-50">
                                      {lvl.title}
                                    </span>
                                    <span className="text-[11px] text-amber-200/85">
                                      {lvl.subtitle}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 text-xs font-bold text-amber-300 shrink-0">
                                  <span>血战到底</span>
                                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                                </div>
                              </button>
                            );
                          }

                          const rankStyle =
                            record?.rank === 'S'
                              ? 'bg-red-600/30 border-red-400 text-amber-200 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]'
                              : record?.rank === 'A'
                                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                : record?.rank === 'B'
                                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                  : 'bg-slate-700/70 border-slate-400 text-slate-200';

                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              onClick={() => handleSelectChapter(lvl)}
                              className={`group text-left p-2.5 border rounded-sm transition-all cursor-pointer flex flex-col justify-between min-h-[90px] ${
                                canPlay
                                  ? 'bg-[#1a160c]/95 border-amber-400/85 hover:bg-[#241e0f] hover:border-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.14)]'
                                  : 'bg-slate-900/70 border-slate-700/75 hover:border-slate-500/80 opacity-75 hover:opacity-95'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5 mb-1">
                                <span
                                  className={`text-[11px] font-mono font-bold ${
                                    canPlay ? 'text-amber-300' : 'text-slate-400'
                                  }`}
                                >
                                  {lvl.chapterLabel}
                                </span>

                                {record ? (
                                  <div className="flex items-center gap-1">
                                    {record.intelCollected && (
                                      <span
                                        className="text-[9px] px-1 py-0.5 leading-none bg-amber-500/20 border border-amber-400/60 text-amber-300 font-semibold"
                                        title="已收集本关核心情报"
                                      >
                                        密
                                      </span>
                                    )}
                                    <span
                                      className={`font-mono text-[11px] font-black px-1.5 py-0.5 leading-none border -rotate-3 ${rankStyle}`}
                                      title={`最高战报印章：${record.rank} 级`}
                                    >
                                      {record.rank}
                                    </span>
                                  </div>
                                ) : canPlay ? (
                                  <span
                                    className={`text-[10px] font-semibold px-1.5 py-0.5 leading-none border ${
                                      lvl.id === 6
                                        ? 'bg-amber-500/25 border-amber-400/80 text-amber-200'
                                        : 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300'
                                    }`}
                                  >
                                    {lvl.id === 6 ? '大结局' : '可游玩'}
                                  </span>
                                ) : (
                                  <span className="text-[10px] px-1.5 py-0.5 bg-slate-800 border border-slate-600/70 text-slate-400 leading-none flex items-center gap-0.5">
                                    <Lock className="w-2.5 h-2.5" />
                                    未解锁
                                  </span>
                                )}
                              </div>

                              <div>
                                <div
                                  className={`text-sm font-bold tracking-wide leading-snug ${
                                    canPlay ? 'text-slate-50' : 'text-slate-300'
                                  }`}
                                >
                                  {lvl.title}
                                </div>
                                <div
                                  className={`text-[11px] mt-0.5 leading-snug ${
                                    canPlay ? 'text-amber-200/90' : 'text-slate-400'
                                  }`}
                                >
                                  {lvl.subtitle}
                                </div>
                              </div>

                              <div className="mt-1.5 pt-1 border-t border-slate-700/50 flex items-center justify-between text-[10px]">
                                {record ? (
                                  <span className="font-mono tabular-nums text-emerald-300/95">
                                    最佳用时 {formatTime(record.bestTimeSec)}
                                  </span>
                                ) : (
                                  <span className={canPlay ? 'text-amber-300/90' : 'text-slate-500'}>
                                    {canPlay
                                      ? lvl.id === 1
                                        ? '纯潜行侦察 · 点击出击'
                                        : lvl.id === 2
                                          ? '涉水摸哨 · 点击出击'
                                          : lvl.id === 3
                                            ? '破障炸碉堡 · 点击出击'
                                            : lvl.id === 5
                                              ? '守桥阻击·装甲车 · 出击'
                                              : lvl.id === 6
                                                ? '火海护送·15秒死守 · 出击'
                                                : '核心爆破 · 点击出击'
                                      : `通关第 ${Math.max(1, lvl.id - 1)} 关解锁`}
                                  </span>
                                )}
                                {canPlay && (
                                  <ChevronRight className="w-3.5 h-3.5 text-amber-300 group-hover:translate-x-0.5 transition-transform" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Locked chapter toast notice */}
                      <div className="min-h-[22px] mb-2 flex items-center">
                        {chapterNotice ? (
                          <div className="w-full px-3 py-1 bg-amber-950/75 border border-amber-500/60 text-xs text-amber-200 flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                            <span>{chapterNotice}</span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">
                            WASD 移动 · R 手动换弹 · E 交互/拉起战友 · 右键/G 手榴弹 · Shift/空格 翻滚 · Tab 任务栏
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    /* Tactical Briefing & Enemy Class Recognition Tab */
                    <>
                      <p className="text-xs text-slate-300 leading-relaxed mb-1.5">
                        <span className="text-lime-300 font-semibold">【第 1～4 关】</span>
                        高粱地纯潜行侦察 → 滹沱河涉水摸哨 → 剪网断电炸碉堡 → 火烧阳明堡停机坪炸毁敌机。
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-1.5">
                        <span className="text-red-300 font-semibold">【第 5 关：断路阻击】</span>
                        守住王董堡左侧撤离木桥 90 秒：拦截直奔木桥的敌工兵；剩 45 秒时东侧驶入正面跳弹的日军装甲卡车，须用手榴弹、油桶或绕侧按 E 贴炸摧毁！
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-1.5">
                        <span className="text-emerald-300 font-semibold">【第 6 关：血战归队】</span>
                        西侧烈火持续东逼，护送负伤战友林小栓杀往滹沱河岸；战友半跪时按 E 拉起可领弹药/手榴弹补给，抵岸后触发 15 秒河岸死守倒计时。
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-2.5">
                        <span className="text-amber-300 font-semibold">【第 7 关：赵崇德营长的最后一战】</span>
                        无尽坚守模式：每 30 秒波次升级，步兵、机枪手、刺刀兵与投弹兵四面围攻；击杀军官掉落大量弹药、手榴弹与医疗包，血战至最后一人！
                      </p>

                      <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-xs border-y border-slate-800 py-2 mb-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">WASD / R</span>
                          <span className="text-slate-300">战术移动 / 手动换弹</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">左键 / 右键·G</span>
                          <span className="text-slate-300">步枪射击 / 投掷手榴弹</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">E 键</span>
                          <span className="text-slate-300">交互/暗杀/装药/拉起战友</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">Shift / 空格</span>
                          <span className="text-slate-300">翻滚闪避（1.5s 冷却）</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] mb-3">
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#eab308] border border-[#fde047]" />
                          <span>
                            <strong className="text-slate-100">步兵 / 机枪手</strong>：压制射击与协防包抄
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#f97316] border border-orange-300" />
                          <span>
                            <strong className="text-orange-300">刺刀兵</strong>：察觉换弹瞬间加速猛扑
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#ef4444] border border-yellow-300" />
                          <span>
                            <strong className="text-amber-300">军官</strong>：红领章，掉落补给/医疗包
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#84cc16] border border-lime-300" />
                          <span>
                            <strong className="text-lime-300">工兵 / 投弹兵</strong>：爆破木桥 / 投掷手榴弹
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-emerald-300/90 font-medium">
                        已解锁至第 {saveData.unlockedLevel} 关 · 无尽模式常驻开放
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowResetConfirm(true)}
                        className="text-[11px] text-slate-500 hover:text-red-300 transition-colors flex items-center gap-1 cursor-pointer"
                        title="清空本地存档并恢复初始进度"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>重置进度</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {[1, 2, 3, 4, 5, 6].map((id) => {
                        const unlocked = isLevelUnlockedInSave(id, saveData);
                        const colorClass =
                          id === 1
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            : id === 2
                              ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                              : id === 3
                                ? 'bg-orange-400 hover:bg-orange-300 text-slate-950'
                                : id === 4
                                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                  : id === 5
                                    ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                                    : 'bg-gradient-to-r from-amber-400 to-emerald-400 hover:from-amber-300 hover:to-emerald-300 text-slate-950';
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => handleSelectChapter(getLevelById(id))}
                            className={`px-2 py-1.5 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
                              unlocked
                                ? colorClass
                                : 'bg-slate-800/80 text-slate-500 border border-slate-700/80 hover:border-slate-500'
                            }`}
                          >
                            {unlocked ? (
                              <Play className="w-3 h-3 fill-slate-950" />
                            ) : (
                              <Lock className="w-2.5 h-2.5" />
                            )}
                            <span>{id}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => handleStartLevel(7)}
                        className="px-2.5 py-1.5 bg-gradient-to-r from-red-600 to-amber-500 hover:from-red-500 hover:to-amber-400 text-white font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Flame className="w-3 h-3" />
                        <span>第 7 关：无尽死战</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Reset Progress Secondary Confirmation Modal */}
                {showResetConfirm && (
                  <div className="absolute inset-0 bg-[#05080d]/82 flex items-center justify-center p-4 z-30">
                    <div className="w-full max-w-sm bg-[#121722] border border-red-500/75 p-5 shadow-2xl text-left">
                      <div className="flex items-center gap-2 text-red-300 font-bold text-sm mb-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>确认重置全部本地进度？</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed mb-4">
                        此操作将清空浏览器本地存档，包括已解锁关卡、第 1～6 关战报印章与最佳用时、第 7 关无尽模式历史最高纪录及静音设置，恢复至初始第 1 关状态。
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowResetConfirm(false)}
                          className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-semibold rounded-sm transition-colors cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmResetProgress}
                          className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-sm transition-colors cursor-pointer"
                        >
                          确认重置
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Pause Overlay */}
            {hud.phase === 'PAUSED' && (
              <div className="absolute inset-0 bg-[#090e16]/72 flex items-center justify-center p-4 sm:p-6 overflow-y-auto touch-scroll-y z-40">
                <div className="w-full max-w-sm bg-[#0f1724]/95 border border-slate-700 p-5 sm:p-6 text-center shadow-2xl my-auto">
                  <div className="text-[11px] font-mono text-amber-300/90 mb-1">
                    {hud.levelChapterLabel} · {hud.levelTitle}
                  </div>
                  <h2 className="text-xl font-bold text-slate-100 mb-2">行动已暂停</h2>
                  <p className="text-xs text-slate-400 mb-5">
                    按 Esc 或点击下方按钮继续潜行任务
                  </p>
                  <div className="flex items-center justify-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm rounded-sm transition-colors cursor-pointer"
                    >
                      继续行动
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-sm rounded-sm transition-colors cursor-pointer"
                    >
                      重开本关
                    </button>
                    <button
                      type="button"
                      onClick={handleReturnToChapters}
                      className="px-3.5 py-2 bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 text-sm rounded-sm transition-colors cursor-pointer"
                    >
                      返回选关
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Level 7 Dedicated Solemn Memorial Debrief Card (壮烈殉国 · 永垂不朽) */}
            {hud.phase === 'DEFEAT' && hud.isEndlessLevel && (
              <div className="absolute inset-0 bg-[#07090d]/85 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto touch-scroll-y z-40">
                <div className="relative w-full max-w-[488px] bg-[#13110e]/98 border-2 border-[#b59457]/85 shadow-2xl p-5 sm:p-6 text-[#f5ecd9] text-center my-auto">
                  {/* Inner solemn hairline border */}
                  <div className="pointer-events-none absolute inset-2 border border-dashed border-[#b59457]/35" />

                  <div className="text-[11px] font-mono tracking-[0.22em] text-[#cbb689] uppercase mb-1.5">
                    1937 · 阳明堡战役英烈志 · {hud.levelChapterLabel}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-black tracking-[0.14em] text-[#fde68a] mb-1">
                    壮烈殉国 · 永垂不朽
                  </h2>
                  <div className="text-xs font-semibold text-amber-200/90 tracking-wider mb-3">
                    {hud.levelTitle}
                  </div>

                  <p className="text-xs text-[#d6cab3] leading-relaxed max-w-md mx-auto mb-4 px-2">
                    {hud.defeatReason ?? hud.defeatClosingLine}
                  </p>

                  {/* Current Run Combat Record */}
                  <div className="grid grid-cols-3 gap-2.5 border-y border-dashed border-[#8c7853]/55 py-3.5 mb-3.5">
                    <div className="bg-[#0d0c09]/85 border border-[#6e5d3f]/55 px-2.5 py-2.5">
                      <div className="text-[10px] text-[#b4a486] mb-1">本局坚守时长</div>
                      <div className="font-mono tabular-nums text-lg font-black text-[#fbf4e4]">
                        {formatTime(hud.elapsedTime)}
                      </div>
                    </div>
                    <div className="bg-[#0d0c09]/85 border border-[#6e5d3f]/55 px-2.5 py-2.5">
                      <div className="text-[10px] text-[#b4a486] mb-1">本局歼敌总数</div>
                      <div className="font-mono tabular-nums text-lg font-black text-red-300">
                        {hud.totalKills} <span className="text-xs font-normal text-[#cfc3aa]">名</span>
                      </div>
                    </div>
                    <div className="bg-[#0d0c09]/85 border border-[#6e5d3f]/55 px-2.5 py-2.5">
                      <div className="text-[10px] text-[#b4a486] mb-1">最高抵御波次</div>
                      <div className="font-mono tabular-nums text-lg font-black text-amber-300">
                        第 {hud.endlessWave} 波
                      </div>
                    </div>
                  </div>

                  {/* Historical Best Record Block */}
                  <div className="bg-[#1a150c]/90 border border-amber-500/45 px-3.5 py-2.5 mb-5 text-xs">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[11px] font-semibold tracking-wider text-amber-300">
                        历史最佳战绩（本地存档）
                      </span>
                      {hud.endlessNewRecord && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/25 border border-amber-400 text-amber-200">
                          ★ 刷新历史纪录！
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#e9dec7]">
                      <span>最长坚守：{formatTime(hud.endlessBest.bestTime)}</span>
                      <span className="text-[#6e5d3f]">|</span>
                      <span>最多歼敌：{hud.endlessBest.bestKills} 名</span>
                      <span className="text-[#6e5d3f]">|</span>
                      <span>最高波次：第 {hud.endlessBest.bestWave} 波</span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleReturnToChapters}
                      className="px-4 py-2 bg-[#231e16] hover:bg-[#30291e] text-[#e7dbc2] border border-[#7c6a4a] font-semibold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>返回选关</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>再战一次</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Victory / Defeat Retro Battlefield Telegram Rating Card (战地战报评分卡) */}
            {(hud.phase === 'VICTORY' || (hud.phase === 'DEFEAT' && !hud.isEndlessLevel)) && (() => {
              const report = computeBattleReport(hud);
              const isWin = hud.phase === 'VICTORY';
              const nextChapter = getNextLevel(hud.levelId);
              return (
                <div className="absolute inset-0 bg-[#090d14]/80 flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto touch-scroll-y z-40">
                  <div className="relative w-full max-w-[496px] bg-[#181510]/98 border-2 border-[#8c7853]/80 shadow-2xl p-4 sm:p-6 text-[#f3ead8] my-auto">
                    {/* Inner vintage telegram hairline frame */}
                    <div className="pointer-events-none absolute inset-1.5 border border-dashed border-[#8c7853]/35" />

                    {/* Tilted Red Vintage Military Stamp (Top-Right) */}
                    <div
                      className={`pointer-events-none absolute top-4 right-5 rotate-[12deg] border-2 px-3 py-1.5 text-center select-none ${
                        isWin
                          ? 'border-red-500/90 text-red-500 bg-red-950/25 shadow-[inset_0_0_0_2px_rgba(239,68,68,0.28)]'
                          : 'border-red-700/75 text-red-500/80 bg-red-950/20'
                      }`}
                      aria-label={`评定等级 ${report.grade} ${report.title}`}
                    >
                      <div className="font-mono text-2xl sm:text-3xl font-black leading-none tracking-tight">
                        {report.grade}
                      </div>
                      <div className="text-[10px] font-bold tracking-[0.18em] mt-0.5 border-t border-red-500/60 pt-0.5 whitespace-nowrap">
                        {report.title}
                      </div>
                    </div>

                    {/* Telegram Header */}
                    <div className="pr-24 mb-3">
                      <div className="flex items-center gap-2 text-[10px] font-mono tracking-[0.18em] text-[#cbb689] uppercase mb-1">
                        <span>战地密电</span>
                        <span className="text-[#8c7853]">/</span>
                        <span>{hud.telegramCode}</span>
                      </div>
                      <h2 className="text-xl sm:text-2xl font-bold tracking-wider text-[#fbf4e4]">
                        {hud.levelChapterLabel} · {hud.levelTitle}
                      </h2>
                      <p className="text-xs text-[#cfc3aa] mt-1 leading-relaxed">
                        {isWin
                          ? hud.victoryClosingLine
                          : hud.defeatReason ?? hud.defeatClosingLine}
                      </p>
                    </div>

                    {/* Core Combat Metrics Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border-y border-dashed border-[#8c7853]/55 py-3 mb-3.5 text-xs">
                      <div className="bg-[#110f0b]/80 border border-[#6e5d3f]/45 px-2.5 py-2">
                        <div className="text-[10px] text-[#b4a486] mb-0.5">
                          {hud.isDefenseLevel
                            ? '坚守时长'
                            : hud.isEscortLevel
                              ? '突围耗时'
                              : '通关耗时'}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[#fbf4e4]">
                          {hud.isDefenseLevel
                            ? formatTime(Math.max(0, hud.defenseDuration - hud.defenseCountdown))
                            : formatTime(hud.elapsedTime)}
                        </div>
                      </div>
                      <div className="bg-[#110f0b]/80 border border-[#6e5d3f]/45 px-2.5 py-2">
                        <div className="text-[10px] text-[#b4a486] mb-0.5">
                          {hud.totalReconPoints > 0
                            ? '侦察标记'
                            : hud.isRiverLevel
                              ? '暗杀 / 暗哨'
                              : hud.isWireTrenchLevel
                                ? '炸毁碉堡'
                                : hud.isDefenseLevel
                                  ? '歼灭敌军'
                                  : hud.isEscortLevel
                                    ? '歼灭追兵'
                                    : '暗杀 / 总击杀'}
                        </div>
                        <div className="font-mono tabular-nums text-sm font-bold text-sky-300">
                          {hud.totalReconPoints > 0
                            ? `${hud.markedReconPoints} / ${hud.totalReconPoints}`
                            : hud.isRiverLevel
                              ? `${hud.silentKills} / ${hud.sentryTargetTotal}`
                              : hud.isWireTrenchLevel
                                ? `${hud.destroyedBunkers} / ${hud.totalBunkers}`
                                : hud.isDefenseLevel || hud.isEscortLevel
                                  ? `${hud.totalKills} 名`
                                  : `${hud.silentKills} / ${hud.totalKills}`}
                        </div>
                      </div>
                      <div className="bg-[#110f0b]/80 border border-[#6e5d3f]/45 px-2.5 py-2">
                        <div className="text-[10px] text-[#b4a486] mb-0.5">
                          {hud.isDefenseLevel
                            ? '防线突破'
                            : hud.isEscortLevel
                              ? '战友血量'
                              : '触发警报'}
                        </div>
                        <div
                          className={`font-mono tabular-nums text-sm font-bold ${
                            hud.isDefenseLevel
                              ? hud.defenseBreaches === 0
                                ? 'text-emerald-300'
                                : hud.defenseBreaches <= 2
                                  ? 'text-amber-300'
                                  : 'text-red-300'
                              : hud.isEscortLevel
                                ? hud.allyHp >= hud.allyMaxHp
                                  ? 'text-emerald-300'
                                  : hud.allyHp >= 3
                                    ? 'text-amber-300'
                                    : 'text-red-300'
                                : hud.alarmCount === 0 ||
                                    (hud.totalReconPoints === 0 && !hud.isRiverLevel && hud.alarmCount <= 1)
                                  ? 'text-emerald-300'
                                  : 'text-red-300'
                          }`}
                        >
                          {hud.isDefenseLevel
                            ? `${hud.defenseBreaches} / ${hud.defenseMaxBreaches}`
                            : hud.isEscortLevel
                              ? `${hud.allyHp} / ${hud.allyMaxHp}`
                              : `${hud.alarmCount} 次`}
                        </div>
                      </div>
                      <div className="bg-[#110f0b]/80 border border-[#6e5d3f]/45 px-2.5 py-2">
                        <div className="text-[10px] text-[#b4a486] mb-0.5">剩余血量</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-amber-300">
                          {hud.hp} / {hud.maxHp}
                        </div>
                      </div>
                    </div>

                    {/* Optional High-Value Objectives & Honors */}
                    <div className="bg-[#120f0b]/85 border border-[#6e5d3f]/50 px-3 py-2.5 mb-3.5 flex flex-col gap-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                              hud.coreIntelStolen
                                ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                                : 'bg-stone-900 border-stone-600 text-stone-500'
                            }`}
                          >
                            {hud.coreIntelStolen && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                          </span>
                          <span
                            className={
                              hud.coreIntelStolen ? 'text-amber-200 font-semibold' : 'text-stone-400'
                            }
                          >
                            {hud.coreIntelLabel}（高风险悬赏）
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[11px] ${
                            hud.coreIntelStolen ? 'text-amber-300 font-semibold' : 'text-stone-500'
                          }`}
                        >
                          {hud.coreIntelStolen
                            ? hud.isDefenseLevel || hud.isEscortLevel
                              ? '已缴获 +1500'
                              : '已窃取 +1500'
                            : '未获取'}
                        </span>
                      </div>

                      {hud.coreIntelStolen && (
                        <div className="ml-5.5 text-[10px] text-amber-300/90 bg-amber-950/40 border border-amber-500/35 px-2 py-0.5">
                          {hud.isEscortLevel
                            ? '✓ 珍贵火海影像已安全带回后方，载入 769 团夜袭阳明堡战史'
                            : hud.nextStageBonusSaved
                              ? '✓ 已记录后续关卡加成：下关开局预留额外 1 格血量 / 1 次补给'
                              : '已夺取关键情报，通关即可存档后续关卡开局补给加成'}
                        </div>
                      )}

                      {hud.totalReconPoints > 0 ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.alarmCount === 0 && isWin
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.alarmCount === 0 && isWin && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.alarmCount === 0 && isWin
                                    ? 'text-emerald-200'
                                    : 'text-stone-400'
                                }
                              >
                                鬼影侦察（全程零警报未惊动追兵）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.alarmCount === 0 && isWin
                                  ? 'text-emerald-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {hud.alarmCount === 0 && isWin ? '已达成 +1000' : '未达成'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.markedReconPoints >= hud.totalReconPoints
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.markedReconPoints >= hud.totalReconPoints && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.markedReconPoints >= hud.totalReconPoints
                                    ? 'text-sky-200'
                                    : 'text-stone-400'
                                }
                              >
                                外围要害测绘（3处哨位与机群视野）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.markedReconPoints >= hud.totalReconPoints
                                  ? 'text-sky-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {hud.markedReconPoints >= hud.totalReconPoints
                                ? '全部绘妥'
                                : `${hud.markedReconPoints}/${hud.totalReconPoints}`}
                            </span>
                          </div>
                        </>
                      ) : hud.isRiverLevel ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.alarmCount === 0 && isWin
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.alarmCount === 0 && isWin && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.alarmCount === 0 && isWin
                                    ? 'text-emerald-200'
                                    : 'text-stone-400'
                                }
                              >
                                全程无声潜行（未触发河岸追捕）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.alarmCount === 0 && isWin
                                  ? 'text-emerald-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {hud.alarmCount === 0 && isWin ? '已达成 +900' : '未达成'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.sentriesEliminated >= hud.sentryTargetTotal &&
                                  hud.sentryTargetTotal > 0
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.sentriesEliminated >= hud.sentryTargetTotal &&
                                  hud.sentryTargetTotal > 0 && (
                                    <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                  )}
                              </span>
                              <span
                                className={
                                  hud.sentriesEliminated >= hud.sentryTargetTotal &&
                                  hud.sentryTargetTotal > 0
                                    ? 'text-sky-200'
                                    : 'text-stone-400'
                                }
                              >
                                渡口暗哨清除（4名暗哨全数拔除）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.sentriesEliminated >= hud.sentryTargetTotal &&
                                hud.sentryTargetTotal > 0
                                  ? 'text-sky-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {hud.sentriesEliminated >= hud.sentryTargetTotal &&
                              hud.sentryTargetTotal > 0
                                ? '全部清除'
                                : `${hud.sentriesEliminated}/${hud.sentryTargetTotal}`}
                            </span>
                          </div>
                        </>
                      ) : hud.isWireTrenchLevel ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.generatorDestroyed
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.generatorDestroyed && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.generatorDestroyed ? 'text-sky-200' : 'text-stone-400'
                                }
                              >
                                外围探照灯断电（切断外线电源）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.generatorDestroyed ? 'text-sky-300' : 'text-stone-500'
                              }`}
                            >
                              {hud.generatorDestroyed ? '已达成 +400' : '未切断'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.destroyedBunkers >= hud.totalBunkers && hud.totalBunkers > 0
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.destroyedBunkers >= hud.totalBunkers &&
                                  hud.totalBunkers > 0 && (
                                    <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                  )}
                              </span>
                              <span
                                className={
                                  hud.destroyedBunkers >= hud.totalBunkers && hud.totalBunkers > 0
                                    ? 'text-emerald-200'
                                    : 'text-stone-400'
                                }
                              >
                                机枪碉堡全毁（拔除2座外围碉堡）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.destroyedBunkers >= hud.totalBunkers && hud.totalBunkers > 0
                                  ? 'text-emerald-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {hud.destroyedBunkers >= hud.totalBunkers && hud.totalBunkers > 0
                                ? '全部摧毁'
                                : `${hud.destroyedBunkers}/${hud.totalBunkers}`}
                            </span>
                          </div>
                        </>
                      ) : hud.isDefenseLevel ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.defenseBreaches === 0 && isWin
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.defenseBreaches === 0 && isWin && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.defenseBreaches === 0 && isWin
                                    ? 'text-emerald-200'
                                    : 'text-stone-400'
                                }
                              >
                                零突破铁壁防线（敌军未越过撤离线）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.defenseBreaches === 0 && isWin
                                  ? 'text-emerald-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {hud.defenseBreaches === 0 && isWin ? '已达成 +700' : '未达成'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.bridgeDestroyed
                                    ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.bridgeDestroyed && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.bridgeDestroyed ? 'text-amber-200' : 'text-stone-400'
                                }
                              >
                                炸塌中段木桥（延缓敌军增援推进）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.bridgeDestroyed ? 'text-amber-300' : 'text-stone-500'
                              }`}
                            >
                              {hud.bridgeDestroyed ? '已达成 +350' : '未摧毁'}
                            </span>
                          </div>
                        </>
                      ) : hud.isEscortLevel ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  isWin && hud.allyHp >= hud.allyMaxHp
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {isWin && hud.allyHp >= hud.allyMaxHp && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  isWin && hud.allyHp >= hud.allyMaxHp
                                    ? 'text-emerald-200'
                                    : 'text-stone-400'
                                }
                              >
                                完好护送（{hud.allyName}满血安全归队）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                isWin && hud.allyHp >= hud.allyMaxHp
                                  ? 'text-emerald-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {isWin && hud.allyHp >= hud.allyMaxHp ? '已达成 +600' : '未达成'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  isWin
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {isWin && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                              </span>
                              <span className={isWin ? 'text-sky-200' : 'text-stone-400'}>
                                生死与共（全员安全抵达滹沱河接应点）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                isWin ? 'text-sky-300' : 'text-stone-500'
                              }`}
                            >
                              {isWin ? '安全归队' : `突围 ${hud.breakoutProgressPct}%`}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.decapitationChallengeCompleted
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.decapitationChallengeCompleted && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.decapitationChallengeCompleted
                                    ? 'text-emerald-200'
                                    : 'text-stone-400'
                                }
                              >
                                斩首行动（击杀军官并拾取线索）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.decapitationChallengeCompleted
                                  ? 'text-emerald-300'
                                  : 'text-stone-500'
                              }`}
                            >
                              {hud.decapitationChallengeCompleted ? '已达成 +800' : '未达成'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 shrink-0 flex items-center justify-center border ${
                                  hud.ghostChallengeCompleted
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-300'
                                    : 'bg-stone-900 border-stone-600 text-stone-500'
                                }`}
                              >
                                {hud.ghostChallengeCompleted && (
                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                )}
                              </span>
                              <span
                                className={
                                  hud.ghostChallengeCompleted ? 'text-sky-200' : 'text-stone-400'
                                }
                              >
                                幽灵行动（潜行/断电前装药）
                              </span>
                            </div>
                            <span
                              className={`font-mono text-[11px] ${
                                hud.ghostChallengeCompleted ? 'text-sky-300' : 'text-stone-500'
                              }`}
                            >
                              {hud.ghostChallengeCompleted ? '已达成 +600' : '未达成'}
                            </span>
                          </div>
                        </>
                      )}

                      {hud.counterKills > 0 && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-800 text-[11px] text-amber-200">
                          <span>极限反杀（警戒“?”未满前击杀）</span>
                          <span className="font-mono text-amber-300">
                            ×{hud.counterKills} (+{hud.counterKills * 250})
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Campaign Finale Epilogue Block (Level 6 Victory) */}
                    {isWin && hud.campaignSummary && (
                      <div className="mb-3.5 px-3.5 py-2.5 bg-[#20190c]/95 border border-amber-400/75 text-[#fbf0d4] shadow-inner">
                        <div className="text-[10px] font-mono tracking-[0.2em] text-amber-300 uppercase mb-1">
                          【全战役总结 · 1937.10.19】
                        </div>
                        <p className="text-xs leading-relaxed text-[#f8ead0] font-medium">
                          {hud.campaignSummary}
                        </p>
                      </div>
                    )}

                    {/* Optional Next-Level Notice */}
                    {debriefNotice && (
                      <div className="mb-3 px-2.5 py-1.5 bg-amber-950/70 border border-amber-500/55 text-[11px] text-amber-200 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                        <span>{debriefNotice}</span>
                      </div>
                    )}

                    {/* Score Summary & Chapter Navigation CTAs */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div>
                        <div className="text-[10px] text-[#b4a486] tracking-wider">综合战地评分</div>
                        <div className="font-mono tabular-nums text-xl font-black text-amber-300 leading-tight">
                          {report.score} <span className="text-xs font-normal text-[#cfc3aa]">分</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleReturnToChapters}
                          className="px-3 py-2 bg-[#231e16] hover:bg-[#30291e] text-[#e7dbc2] border border-[#7c6a4a] font-semibold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                        >
                          <LayoutGrid className="w-3.5 h-3.5" />
                          <span>{hud.isEscortLevel && isWin ? '返回选关（冲S级）' : '返回选关'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleRestart}
                          className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{hud.isEscortLevel ? '再战本关' : '再战一次'}</span>
                        </button>

                        {isWin && nextChapter && (
                          <button
                            type="button"
                            onClick={handleNextLevel}
                            title={
                              nextChapter.unlocked && nextChapter.playable
                                ? `进入${nextChapter.chapterLabel}：${nextChapter.title}`
                                : `${nextChapter.chapterLabel}：${nextChapter.title}（开发中）`
                            }
                            className={`px-3.5 py-2 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 border ${
                              nextChapter.unlocked && nextChapter.playable
                                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300'
                                : 'bg-[#211d15] hover:bg-[#2c261b] text-[#cbb689] border-[#7c6a4a]/80'
                            }`}
                          >
                            <span>下一关</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
        </div>
      </main>

      {/* Touch-only Multi-Touch Virtual Joystick & Ergonomic Action Pad (strictly hidden on desktop) */}
      {isTouchDevice && (
        <MobileControls engineRef={engineRef} canvasRef={canvasRef} hud={hud} visible={isTouchDevice} />
      )}

      {/* Opening Background Prologue Overlay (Classified Wartime Military Order) */}
      {showPrologue && (
        <div
          className="fixed inset-0 z-[45] bg-[#080605]/92 backdrop-blur-[3px] flex items-center justify-center p-2.5 sm:p-6 [@media(max-height:500px)]:p-2 overflow-y-auto touch-scroll-y"
          onMouseDown={(e) => {
            e.stopPropagation();
            engineRef.current?.unlockAudio();
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            engineRef.current?.unlockAudio();
          }}
        >
          <div className="prologue-paper-texture relative w-full max-w-[600px] [@media(max-height:500px)]:max-w-[660px] my-auto bg-[#16110c]/96 border border-[#8c5a3c]/75 shadow-[0_0_0_1px_rgba(127,29,29,0.55),0_20px_56px_rgba(0,0,0,0.88),inset_0_0_38px_rgba(127,29,29,0.22)] px-4 py-3.5 sm:px-8 sm:py-6 [@media(max-height:500px)]:px-5 [@media(max-height:500px)]:py-3 text-left">
            {/* Crimson-Gold Military Order Corner Brackets */}
            <span className="pointer-events-none absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-red-500/90" />
            <span className="pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-amber-400/85" />
            <span className="pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-amber-400/85" />
            <span className="pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-red-500/90" />

            {/* Subtle Top Red-Amber Gunsmoke Accent Line */}
            <div className="pointer-events-none absolute inset-x-4 top-0 h-[2px] bg-gradient-to-r from-red-700/85 via-amber-400/75 to-red-700/85" />

            {/* Header Row: Classified Stamp + Title + Skip Button */}
            <div
              className="prologue-fade-in flex items-center justify-between gap-2 pb-2 sm:pb-3 mb-2.5 sm:mb-4 [@media(max-height:500px)]:pb-1.5 [@media(max-height:500px)]:mb-2 border-b border-[#7a5b3b]/55"
              style={{ animationDelay: '0.06s' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="shrink-0 px-1.5 py-0.5 text-[10px] sm:text-[11px] font-black tracking-widest text-red-200 bg-red-900/70 border border-red-500/80 -rotate-2 shadow-sm">
                  绝密
                </span>
                <h2 className="text-xs sm:text-[15px] [@media(max-height:500px)]:text-[13px] font-bold font-mono tracking-wider text-[#f3d69b] truncate">
                  绝密军令 · 1937年10月19日 · 山西代县
                </h2>
              </div>

              <button
                type="button"
                onClick={handleDismissPrologue}
                className="shrink-0 px-2.5 py-1 text-[11px] sm:text-xs font-medium tracking-wider text-[#d6c29f]/90 hover:text-amber-100 bg-[#1f1811]/85 hover:bg-[#2c2117] border border-[#7c6244]/65 hover:border-amber-400/70 transition-colors cursor-pointer"
              >
                跳过
              </button>
            </div>

            {/* Staggered Paragraphs */}
            <div className="space-y-2 sm:space-y-3 text-[13px] sm:text-[15px] leading-relaxed sm:leading-[1.75] [@media(max-height:500px)]:space-y-1.5 [@media(max-height:500px)]:text-[13px] [@media(max-height:500px)]:leading-[1.52] text-[#ede1cb]/95">
              <p className="prologue-fade-in" style={{ animationDelay: '0.32s' }}>
                忻口前线告急。日军{' '}
                <span className="font-mono font-bold text-amber-300 bg-red-950/65 border border-red-500/45 px-1.5 py-0.5 mx-0.5">
                  24架
                </span>{' '}
                战机盘踞阳明堡机场，昼夜狂轰滥炸，我军防线岌岌可危。
              </p>

              <p className="prologue-fade-in" style={{ animationDelay: '1.15s' }}>
                敌军外围暗哨林立、机枪如林。而我八路军{' '}
                <span className="font-bold text-[#fde68a] border-b border-amber-400/75 pb-[1px]">
                  129师769团三营
                </span>
                ，奉命趁夜色泅渡滹沱河，孤军潜入敌后。
              </p>

              <p className="prologue-fade-in text-[#e0d2b8]/95" style={{ animationDelay: '1.98s' }}>
                没有重炮，没有空中支援。只有背上的大刀、腰间的手榴弹，和必须拿下的命令。
              </p>
            </div>

            {/* Highlighted Closing Oath */}
            <div
              className="prologue-fade-in mt-3 sm:mt-4 [@media(max-height:500px)]:mt-2 pl-3 sm:pl-4 pr-3 py-1.5 sm:py-2.5 [@media(max-height:500px)]:py-1.5 border-l-[3px] border-red-500 bg-gradient-to-r from-red-950/65 via-[#2a1510]/55 to-transparent"
              style={{ animationDelay: '2.78s' }}
            >
              <p className="text-sm sm:text-[17px] [@media(max-height:500px)]:text-[14px] font-black tracking-[0.12em] text-[#fde68a] drop-shadow-[0_1px_10px_rgba(220,38,38,0.55)]">
                「今夜，不毁敌机，誓不生还。」
              </p>
            </div>

            {/* Bottom Prominent Action Bar (always clickable, landscape-safe) */}
            <div
              className="prologue-fade-in mt-3.5 sm:mt-5 pt-2.5 sm:pt-3.5 [@media(max-height:500px)]:mt-2.5 [@media(max-height:500px)]:pt-2 border-t border-[#7a5b3b]/45 flex items-center justify-between gap-3"
              style={{ animationDelay: '0.18s' }}
            >
              <span className="hidden sm:inline-block text-[11px] font-mono tracking-widest text-[#a68f6d]">
                密电编号 · YM-1937-1019
              </span>

              <button
                type="button"
                onClick={handleDismissPrologue}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[44px] px-7 py-2 bg-gradient-to-r from-red-800 via-red-700 to-amber-700 hover:from-red-700 hover:via-red-600 hover:to-amber-600 active:scale-[0.99] text-[#fef3c7] font-bold text-sm sm:text-[15px] tracking-[0.2em] border border-amber-300/75 shadow-[0_0_22px_rgba(220,38,38,0.38)] transition-all cursor-pointer whitespace-nowrap"
              >
                领命出击
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Portrait Orientation Prompt Overlay for Touch Devices (auto-hides in landscape + manual dismiss button) */}
      {isTouchDevice && isPortrait && !portraitDismissed && (
        <div className="fixed inset-0 z-50 bg-[#090e16]/88 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-xs w-full bg-[#111927]/95 border border-amber-400/55 px-6 py-7 shadow-2xl flex flex-col items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-amber-500/15 border border-amber-400/60 flex items-center justify-center text-amber-300">
              <Smartphone className="w-7 h-7 -rotate-90 transition-transform" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100 tracking-wide mb-1.5">
                建议横屏夜袭
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                请将手机横屏旋转以获得最佳夜袭体验
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPortraitDismissed(true)}
              className="mt-1 min-h-[44px] px-6 py-2 bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-xs tracking-wider rounded-sm transition-all cursor-pointer"
            >
              继续游玩
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
