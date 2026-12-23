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
  Volume2,
  VolumeX,
  Zap,
  ZapOff,
} from 'lucide-react';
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    phase: 'TITLE',
    levelId: DEFAULT_LEVEL.id,
    levelChapterLabel: DEFAULT_LEVEL.chapterLabel,
    levelTitle: DEFAULT_LEVEL.title,
    levelSubtitle: DEFAULT_LEVEL.subtitle,
    telegramCode: DEFAULT_LEVEL.dialogue.telegramCode,
    telegramSubtitle: null,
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
    rapidFireLeft: 0,
    playerNearTopLeft: true,
    alarmFlash: 0,
    muted: false,
    bgmMuted: false,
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
      if (level.unlocked && level.playable) {
        handleStartLevel(level.id);
      } else {
        flashNotice(setChapterNotice, '该章节暂未开放');
      }
    },
    [flashNotice, handleStartLevel]
  );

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
  }, []);

  const handleToggleBgmMute = useCallback(() => {
    engineRef.current?.toggleBgmMute();
  }, []);

  // Auto-expand for 4s on entering PLAYING, or 3s with highlight whenever any objective status changes
  useEffect(() => {
    const objSig = hud.objectives
      .map(
        (o) =>
          `${o.id}:${o.id === 'obj_hold_line' ? 0 : o.current}:${o.completed ? 1 : 0}:${o.locked ? 1 : 0}:${o.id === 'obj_officer' ? (o.badgeText ?? '') : ''}`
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
    return () => {
      if (autoCollapseTimerRef.current !== null) {
        window.clearTimeout(autoCollapseTimerRef.current);
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const engine = new GameEngine((snapshot) => {
      setHud(snapshot);
    });
    const renderer = new GameRenderer();
    engineRef.current = engine;
    rendererRef.current = renderer;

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

      if (
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        (isSpace && engine.phase === 'PLAYING')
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
        engine.togglePause();
      }

      if (code === 'KeyM' && !e.repeat) {
        engine.toggleMute();
      }

      if (code === 'KeyR' && !e.repeat) {
        if (engine.phase === 'PLAYING') {
          engine.input.reloadJustPressed = true;
        } else if (engine.phase === 'VICTORY' || engine.phase === 'DEFEAT') {
          restartRef.current();
        }
      }

      if ((code === 'Enter' || isSpace) && !e.repeat) {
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
    };

    const onBlur = () => {
      engine.input.up = false;
      engine.input.down = false;
      engine.input.left = false;
      engine.input.right = false;
      engine.input.eHeld = false;
      engine.input.mouseDown = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const updateMousePos = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((clientX - rect.left) / rect.width) * engine.viewWidth;
    const sy = ((clientY - rect.top) / rect.height) * engine.viewHeight;
    engine.input.mouseScreenX = sx;
    engine.input.mouseScreenY = sy;
    engine.input.mouseX = sx + engine.cameraX;
    engine.input.mouseY = sy;
  };

  const remainingAircraft = hud.totalAircraft - hud.destroyedAircraft;
  const isAlert = hud.alertStatus === 'ALERT';

  return (
    <div className="w-screen h-screen bg-[#0b1018] text-slate-100 flex flex-col select-none overflow-hidden">
      {/* Top Bar: Left HUD (HP + Alert Status), Center Title & Controls Summary, Right Functional Actions */}
      <header className="h-12 shrink-0 px-4 lg:px-6 border-b border-slate-800/80 bg-[#0e1520] flex items-center justify-between gap-6">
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
                hud.isEscortLevel && hud.phase === 'PLAYING'
                  ? hud.allyLagging || hud.allyHp <= 2
                    ? 'text-red-400'
                    : 'text-orange-400'
                  : hud.isDefenseLevel && hud.phase === 'PLAYING'
                    ? hud.defenseCountdown <= 15 || hud.defenseBreaches >= 3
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
              {hud.isEscortLevel && hud.phase === 'PLAYING'
                ? hud.allyLagging
                  ? '战友掉队！'
                  : `火海突围 · ${hud.breakoutProgressPct}%`
                : hud.isDefenseLevel && hud.phase === 'PLAYING'
                  ? `阻击战 · 第${hud.defenseWave}波`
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
            {hud.isEscortLevel
              ? 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 扶战友 · Shift/空格 翻滚 · M 静音'
              : hud.isDefenseLevel
                ? 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 补给/炸油桶 · Shift/空格 翻滚 · M 静音'
                : hud.combatMode === 'stealth_blade'
                  ? 'WASD 移动 · E 绕后暗杀/发绿光信号 · 左键 近战防身 · Shift/空格 翻滚 · M 静音'
                  : hud.combatMode === 'recon_only'
                    ? 'WASD 移动 · E 按住标记/摸哨/窃密 · Shift/空格 翻滚 · 严禁鸣枪 · M 静音'
                    : hud.isWireTrenchLevel
                      ? 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 剪网/断电/炸碉堡 · Shift/空格 翻滚'
                      : 'WASD 移动 · 左键 射击 · R 换弹 · 右键/G 手榴弹 · E 交互/暗杀/装药 · Shift/空格 翻滚'}
          </p>
        </div>

        {/* Right: Timer & Working Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-400 mr-2 hidden sm:inline">
            {formatTime(hud.elapsedTime)}
          </span>

          <button
            type="button"
            onClick={handleToggleMute}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700/80 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            title={hud.muted ? '开启音效' : '静音'}
          >
            {hud.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{hud.muted ? '已静音' : '音效'}</span>
          </button>

          {hud.phase === 'PLAYING' || hud.phase === 'PAUSED' ? (
            <button
              type="button"
              onClick={handleTogglePause}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-700/80 border border-slate-700/80 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {hud.phase === 'PAUSED' ? (
                <Play className="w-3.5 h-3.5" />
              ) : (
                <Pause className="w-3.5 h-3.5" />
              )}
              <span>{hud.phase === 'PAUSED' ? '继续' : '暂停'}</span>
            </button>
          ) : null}

          {hud.phase !== 'TITLE' ? (
            <button
              type="button"
              onClick={handleRestart}
              className="px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:text-white bg-amber-900/40 hover:bg-amber-800/60 border border-amber-700/60 rounded transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重开</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Main Airfield Canvas Stage */}
      <main className="flex-1 min-h-0 w-full flex items-center justify-center p-2 sm:p-4 relative">
        <div
          className="relative w-full h-full max-w-[1320px] flex items-center justify-center"
        >
          <div className="relative aspect-[3/2] max-w-full max-h-full w-auto h-full border border-slate-700/80 bg-[#101822] shadow-2xl overflow-hidden">
            <canvas
              ref={canvasRef}
              width={VIEWPORT_WIDTH}
              height={VIEWPORT_HEIGHT}
              onMouseMove={(e) => updateMousePos(e.clientX, e.clientY)}
              onMouseDown={(e) => {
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
                if (id === 'obj_hold_line') {
                  return <Shield className="w-2.5 h-2.5 shrink-0 text-orange-400" />;
                }
                if (id === 'obj_blast_roadblock') {
                  return <Flame className="w-2.5 h-2.5 shrink-0 text-amber-400" />;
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
                  className={`pointer-events-none absolute left-[10px] top-[10px] rounded-sm px-2 py-1 transition-opacity duration-200 ${fadeOpacity} ${
                    hudHighlight
                      ? 'bg-[rgba(15,23,42,0.72)] ring-1 ring-amber-400/70'
                      : 'bg-[rgba(15,23,42,0.45)]'
                  }`}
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
                          <span className="text-slate-400/70">|</span>
                          <span className="font-mono tabular-nums text-orange-300 font-semibold">
                            第{hud.defenseWave}/3波
                          </span>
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
                          <span className="font-mono tabular-nums font-semibold text-amber-200">
                            突围 {hud.breakoutProgressPct}%
                          </span>
                          <span className="text-slate-400/70">|</span>
                          <span
                            className={`font-semibold ${
                              hud.allyLagging
                                ? 'text-amber-300'
                                : hud.playerInExtraction && !hud.allyInExtraction
                                  ? 'text-sky-300'
                                  : 'text-emerald-300'
                            }`}
                          >
                            {hud.allyLagging
                              ? '战友掉队!'
                              : hud.playerInExtraction && !hud.allyInExtraction
                                ? '等战友入区'
                                : '向东归队'}
                          </span>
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

            {/* Top-Right Minimalist Independent BGM Mute Toggle (does not affect SFX) */}
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                handleToggleBgmMute();
              }}
              aria-label={hud.bgmMuted ? '开启背景音乐' : '关闭背景音乐'}
              title={hud.bgmMuted ? '背景音乐已静音（点击开启）' : '背景音乐播放中（点击静音）'}
              className={`pointer-events-auto absolute right-[10px] top-[10px] z-20 w-7 h-7 rounded-sm flex items-center justify-center transition-colors cursor-pointer ${
                hud.bgmMuted
                  ? 'bg-[rgba(15,23,42,0.52)] text-slate-400 hover:text-slate-200'
                  : 'bg-[rgba(15,23,42,0.45)] text-amber-300 hover:text-amber-200 hover:bg-[rgba(15,23,42,0.68)]'
              }`}
            >
              {hud.bgmMuted ? (
                <span className="relative flex items-center justify-center">
                  <Music className="w-3.5 h-3.5 opacity-60" />
                  <span className="absolute w-4 h-[1.5px] bg-red-400 rotate-45" />
                </span>
              ) : (
                <span className="text-sm leading-none font-bold" aria-hidden="true">
                  ♪
                </span>
              )}
            </button>

            {/* Phase 3 Active 60-Second Extraction Countdown Banner */}
            {hud.phase === 'PLAYING' && hud.extractionCountdownActive && (
              <div
                className={`pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-4 py-1.5 border backdrop-blur-[2px] flex items-center gap-2.5 text-xs font-semibold ${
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

            {/* Level 5 Active 90-Second Roadblock Defense Countdown Banner */}
            {hud.phase === 'PLAYING' && hud.isDefenseLevel && (
              <div
                className={`pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-4 py-1.5 border backdrop-blur-[2px] flex items-center gap-2.5 text-xs font-semibold whitespace-nowrap ${
                  hud.defenseCountdown <= 15 || hud.defenseBreaches >= 3
                    ? 'bg-red-950/90 border-red-400 text-red-100'
                    : 'bg-[#1a130b]/90 border-orange-400/85 text-amber-100'
                }`}
              >
                <Shield
                  className={`w-4 h-4 shrink-0 ${
                    hud.defenseCountdown <= 15 || hud.defenseBreaches >= 3
                      ? 'text-red-300'
                      : 'text-orange-400'
                  }`}
                />
                <span>第 {hud.defenseWave}/3 波阻击 · 坚守倒计时</span>
                <span
                  className={`font-mono tabular-nums text-sm font-bold ${
                    hud.defenseCountdown <= 15 ? 'text-red-300' : 'text-amber-300'
                  }`}
                >
                  {formatTime(Math.ceil(hud.defenseCountdown))}
                </span>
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
            )}

            {/* Level 6 Active Wounded Ally Escort & Breakout Progress Banner */}
            {hud.phase === 'PLAYING' && hud.isEscortLevel && (
              <div
                className={`pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3.5 py-1.5 border backdrop-blur-[2px] flex items-center gap-2.5 text-xs font-semibold whitespace-nowrap ${
                  hud.allyHp <= 2 || hud.allyLagging
                    ? 'bg-red-950/90 border-red-400 text-red-100'
                    : 'bg-[#17120c]/90 border-amber-400/85 text-amber-100'
                }`}
              >
                <HeartPulse
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hud.allyHp <= 2 ? 'text-red-300' : 'text-emerald-300'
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
                {hud.allyLagging ? (
                  <span className="text-amber-300 font-bold">· 回援搀扶[E]</span>
                ) : hud.playerInExtraction && !hud.allyInExtraction ? (
                  <span className="text-sky-300 font-bold">· 掩护林小栓入区</span>
                ) : hud.allyBoostActive ? (
                  <span className="text-emerald-300 font-bold">· 冲刺中</span>
                ) : null}
              </div>
            )}

            {/* Temporary Golden Core Intel Stolen Banner */}
            {hud.phase === 'PLAYING' && hud.intelBannerText && (
              <div
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 px-4 py-1.5 bg-[#1c1608]/92 border border-amber-400/90 shadow-lg flex items-center gap-2 text-xs font-semibold text-amber-200 whitespace-nowrap ${
                  hud.extractionCountdownActive || hud.isDefenseLevel || hud.isEscortLevel
                    ? 'top-12'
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

            {/* Opening 3-Second Telegram Subtitle */}
            {hud.phase === 'PLAYING' && hud.telegramSubtitle && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[68%] bg-[#17130d]/92 border border-[#a88e5d]/85 px-4 py-2 shadow-xl flex items-center gap-2.5 text-xs text-[#f8eedb]">
                <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold tracking-wider bg-amber-500/20 border border-amber-400/70 text-amber-300 shrink-0">
                  战地密电
                </span>
                <span className="leading-snug">{hud.telegramSubtitle}</span>
              </div>
            )}

            {/* Key-Node Tactical Radio Dialogue Caption */}
            {hud.phase === 'PLAYING' && !hud.telegramSubtitle && hud.radioLine && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[66%] bg-[#0e1622]/90 border border-sky-400/55 px-3.5 py-1.5 shadow-lg flex items-center gap-2 text-xs text-slate-100">
                <Radio className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                <span className="text-amber-300 font-semibold shrink-0">
                  [{hud.radioLine.speaker}]
                </span>
                <span className="leading-snug">{hud.radioLine.text}</span>
              </div>
            )}

            {/* Bottom-Left Compact Weapon Resource HUD (Magazine / Reserve | Scarce Grenades) */}
            {hud.phase === 'PLAYING' && hud.hasFirearm && (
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

            {/* Bottom-Right Compact HUD: Recon Mode (Level 1) vs Airfield Assault Mode (Level 4) */}
            {hud.phase === 'PLAYING' && (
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
                ) : hud.isDefenseLevel ? (
                  <>
                    {hud.reinforcementIncoming && hud.reinforcementGateLabel && (
                      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-red-400 pb-1 border-b border-red-900/60">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>敌军攻势：{hud.reinforcementGateLabel}</span>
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
                      <span className="text-slate-300">防线突破</span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          hud.defenseBreaches >= 3
                            ? 'text-red-400'
                            : hud.defenseBreaches > 0
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {hud.defenseBreaches} / {hud.defenseMaxBreaches} 名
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
                        <span className={hud.bridgeDestroyed ? 'text-amber-300' : 'text-slate-300'}>
                          {hud.bridgeDestroyed ? '路桥已炸塌' : '木桥完好'}
                        </span>
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.courierSpawned && !hud.courierKilled ? (
                        <span className="text-amber-300 font-semibold">
                          北侧路肩现传令军官 · 拦截可夺增援电报
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          右键 / G 投掷手榴弹 · 守住西侧撤离防线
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
                      <span className="text-slate-300">突围进度</span>
                      <span className="font-mono tabular-nums font-semibold text-amber-200">
                        {hud.breakoutProgressPct}% · 歼敌 {hud.totalKills} 名
                      </span>
                    </div>

                    <div className="text-[11px] pt-0.5 border-t border-slate-700/90">
                      {hud.allyLagging ? (
                        <span className="text-amber-300 font-semibold">
                          林小栓掉队！靠近按 E 搀扶加速 · 避开迫击炮红圈
                        </span>
                      ) : hud.playerInExtraction && !hud.allyInExtraction ? (
                        <span className="text-emerald-300 font-semibold">
                          已抵滹沱河岸 · 掩护林小栓一同踏入接应区
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          靠近林小栓按 E 搀扶加速 · 满血舔急救包可为其回血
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
              <div className="absolute inset-0 bg-[#090e16]/76 flex items-center justify-center p-3 sm:p-5">
                <div className="w-full max-w-2xl bg-[#0f1724]/96 border border-slate-600/90 p-5 sm:p-6 shadow-2xl">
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
                      {/* 6-Chapter Campaign Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mb-3">
                        {LEVELS.map((lvl) => {
                          const canPlay = lvl.unlocked && lvl.playable;
                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              onClick={() => handleSelectChapter(lvl)}
                              className={`group text-left p-3 border rounded-sm transition-all cursor-pointer flex flex-col justify-between min-h-[96px] ${
                                canPlay
                                  ? 'bg-[#1a160c]/95 border-amber-400/85 hover:bg-[#241e0f] hover:border-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.14)]'
                                  : 'bg-slate-900/70 border-slate-700/75 hover:border-slate-500/80 opacity-85 hover:opacity-100'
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
                                {canPlay ? (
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
                                    开发中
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

                              <div className="mt-2 pt-1.5 border-t border-slate-700/50 flex items-center justify-between text-[10px]">
                                <span className={canPlay ? 'text-amber-300/90' : 'text-slate-500'}>
                                  {canPlay
                                    ? lvl.id === 1
                                      ? '纯潜行侦察 · 点击出击'
                                      : lvl.id === 2
                                        ? '涉水摸哨 · 点击出击'
                                        : lvl.id === 3
                                          ? '破障炸碉堡 · 点击出击'
                                          : lvl.id === 5
                                            ? '90秒阵地阻击 · 点击出击'
                                            : lvl.id === 6
                                              ? '火海护送归队 · 点击出击'
                                              : '核心爆破 · 点击出击'
                                    : '敬请期待'}
                                </span>
                                {canPlay && (
                                  <ChevronRight className="w-3.5 h-3.5 text-amber-300 group-hover:translate-x-0.5 transition-transform" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Locked chapter toast notice */}
                      <div className="min-h-[24px] mb-2.5 flex items-center">
                        {chapterNotice ? (
                          <div className="w-full px-3 py-1 bg-amber-950/75 border border-amber-500/60 text-xs text-amber-200 flex items-center gap-2">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                            <span>{chapterNotice}</span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">
                            WASD 移动 · E 标记/断电/暗杀/装药/窃密 · Shift / 空格：翻滚 · Tab 展开任务栏
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    /* Tactical Briefing & 4-Class Enemy Recognition Tab */
                    <>
                      <p className="text-xs text-slate-300 leading-relaxed mb-2">
                        <span className="text-lime-300 font-semibold">【第 1 关：摸底侦察】</span>
                        利用高粱地隐蔽贴近机场外围，按住 E 标记 3 处哨位与机群视野点并撤回集合点，严禁鸣枪暴露。
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-2">
                        <span className="text-sky-300 font-semibold">【第 2 关：暗渡滹沱】</span>
                        深夜涉水渡过滹沱河浅滩，避开西侧村犬预警与水花翻滚，贴芦苇绕后按 E 拔掉 4 名暗哨并赴北岸发绿光接应信号。
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-2">
                        <span className="text-orange-300 font-semibold">【第 3 关：剪网开路】</span>
                        伏于高粱地按住 E 剪开外围铁丝网，切断探照灯电源，避开碉堡正面扇形火力绕至侧后方按 E 安放 3 秒定时炸药包，炸通北侧机场入口。
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-2">
                        <span className="text-amber-300 font-semibold">【第 4 关：火烧停机坪】</span>
                        {DEFAULT_LEVEL.briefing}
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-2">
                        <span className="text-red-300 font-semibold">【第 5 关：断路阻击】</span>
                        在王董堡公路咽喉阵地坚守 90 秒阻挡三波援敌：善用油桶炸毁木桥减速、右键/G 掷手榴弹清场，并拦截北侧传令军官夺取增援电报。
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed mb-3">
                        <span className="text-emerald-300 font-semibold">【第 6 关：血战归队】</span>
                        从火海机场边缘向东杀往滹沱河岸接应点：护送负伤战友林小栓、按 E 搀扶加速、躲避日军迫击炮红圈，共同踏入河岸归队。
                      </p>

                      <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-xs border-y border-slate-800 py-2.5 mb-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">WASD</span>
                          <span className="text-slate-300">战术移动</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">左键 / 右键·G</span>
                          <span className="text-slate-300">射击 / 手榴弹（第5/6关）</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">E 键</span>
                          <span className="text-slate-300">交互/扶战友/暗杀/装药</span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-amber-300 font-semibold">Shift / 空格</span>
                          <span className="text-slate-300">翻滚冲刺（躲避手榴弹/爆炸）</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] mb-4">
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#eab308] border border-[#fde047]" />
                          <span>
                            <strong className="text-slate-100">步兵</strong>：红线瞄准后高速点射
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#d97706] border border-amber-300" />
                          <span>
                            <strong className="text-slate-100">机枪手</strong>：重甲扇形连射压制
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#ef4444] border border-yellow-300" />
                          <span>
                            <strong className="text-amber-300">军官</strong>：红领章，掉落回血线索
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-300">
                          <span className="w-2.5 h-2.5 shrink-0 bg-[#4d7c0f] border border-lime-400" />
                          <span>
                            <strong className="text-slate-100">投弹兵</strong>：绿棕背心，掷手榴弹
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800">
                    <div className="text-xs text-emerald-300/90 font-medium">
                      全战役 6 关已全部开放
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartLevel(1)}
                        className="px-2 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-slate-950" />
                        <span>第 1 关</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartLevel(2)}
                        className="px-2 py-1.5 bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-slate-950" />
                        <span>第 2 关</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartLevel(3)}
                        className="px-2 py-1.5 bg-orange-400 hover:bg-orange-300 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-slate-950" />
                        <span>第 3 关</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartLevel(DEFAULT_LEVEL_ID)}
                        className="px-2 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-slate-950" />
                        <span>第 4 关</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartLevel(5)}
                        className="px-2 py-1.5 bg-red-500 hover:bg-red-400 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-slate-950" />
                        <span>第 5 关</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartLevel(6)}
                        className="px-2.5 py-1.5 bg-gradient-to-r from-amber-400 to-emerald-400 hover:from-amber-300 hover:to-emerald-300 text-slate-950 font-bold text-xs tracking-wide rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-slate-950" />
                        <span>第 6 关：血战归队</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Pause Overlay */}
            {hud.phase === 'PAUSED' && (
              <div className="absolute inset-0 bg-[#090e16]/72 flex items-center justify-center p-6">
                <div className="w-full max-w-sm bg-[#0f1724]/95 border border-slate-700 p-6 text-center shadow-2xl">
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

            {/* Victory / Defeat Retro Battlefield Telegram Rating Card (战地战报评分卡) */}
            {(hud.phase === 'VICTORY' || hud.phase === 'DEFEAT') && (() => {
              const report = computeBattleReport(hud);
              const isWin = hud.phase === 'VICTORY';
              const nextChapter = getNextLevel(hud.levelId);
              return (
                <div className="absolute inset-0 bg-[#090d14]/80 flex items-center justify-center p-4 sm:p-6">
                  <div className="relative w-full max-w-[496px] bg-[#181510]/98 border-2 border-[#8c7853]/80 shadow-2xl p-5 sm:p-6 text-[#f3ead8]">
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
        </div>
      </main>
    </div>
  );
}
