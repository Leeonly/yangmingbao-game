import { soundEngine } from './audio';
import {
  angleDiff,
  clamp,
  dist,
  distPointToRect,
  hasLineOfSight,
  lerpAngle,
  pointInRect,
  rayRectIntersectT,
  resolveCircleRect,
} from './geometry';
import {
  buildEnemyUnit,
  DEFAULT_LEVEL_ID,
  getLevelById,
  getNextLevel,
  instantiateAircraft,
  instantiateAmmoDepot,
  instantiateBarrels,
  instantiateBunkers,
  instantiateBurningWrecks,
  instantiateCoreIntelBox,
  instantiateDogPost,
  instantiateEnemies,
  instantiateGenerator,
  instantiateInitialLoot,
  instantiateObjectives,
  instantiateObstacles,
  instantiateReconPoints,
  instantiateRoadblockBridge,
  instantiateSearchlights,
  instantiateSorghumPatches,
  instantiateWireBreaches,
  instantiateWoundedAlly,
} from './levels';
import type {
  Aircraft,
  AlertStatus,
  AmmoDepot,
  Barrel,
  BloodDecal,
  Bullet,
  BulletWeaponKind,
  Bunker,
  BurningWreck,
  CoreIntelBox,
  DogPost,
  Enemy,
  EnemyKind,
  ExplosionWave,
  FloatingText,
  GamePhase,
  Grenade,
  GroundCasing,
  GroundDebris,
  HudSnapshot,
  IntelClue,
  LevelConfig,
  LootItem,
  LootKind,
  MissionObjective,
  MortarStrike,
  Obstacle,
  Particle,
  PendingReinforcement,
  Player,
  PowerGenerator,
  RadioCaption,
  ReconPoint,
  Rect,
  RoadblockBridge,
  ScorchMark,
  Searchlight,
  SorghumPatch,
  Vec2,
  WireBreachNode,
  WoundedAlly,
} from './types';

export const VIEWPORT_WIDTH = 1200;
export const VIEWPORT_HEIGHT = 800;
export const ALLY_ASSIST_RANGE = 66;
export const PLANT_DURATION = 1.5; // Hold E for 1.5 seconds
export const RECON_DEFAULT_DURATION = 2.0; // Hold E for 2.0 seconds to sketch/photograph
export const RECON_INTERACT_RANGE = 52;
export const SORGHUM_DETECT_RANGE = 76;
export const WATER_SPEED_MULT = 0.65;
export const WATER_RIPPLE_INTERVAL = 0.35;
export const WATER_SPLASH_HEAR_RANGE = 225;
export const MELEE_DEFENSE_RANGE = 62;
export const WIRE_CUT_DURATION = 2.2; // Hold E for 2.2 seconds to cut perimeter barbed wire
export const WIRE_CUT_RANGE = 42;
export const BUNKER_PLANT_RANGE = 44;
export const BUNKER_FUSE_DURATION = 3.0; // 3-second countdown after arming bunker charge
export const ROLL_DURATION = 0.24;
export const ROLL_COOLDOWN = 1.5;
export const RELOAD_DURATION = 1.3;
export const GUNSHOT_ALERT_RADIUS = 340;
export const TAKEDOWN_RANGE = 54;
export const PLANT_RANGE = 42; // Distance to aircraft hitbox edge
export const GENERATOR_INTERACT_RANGE = 44;
export const CORE_INTEL_INTERACT_RANGE = 44;
export const CLUE_INTERACT_RANGE = 46;
export const BARREL_INTERACT_RANGE = 42;
export const POWER_OUTAGE_DURATION = 15.0;
export const EXTRACTION_TIME_LIMIT = 45.0;
export const MAX_ALIVE_ENEMIES = 12;
export const REINFORCE_MIN_INTERVAL = 8;
export const REINFORCE_MAX_INTERVAL = 16;
export const REINFORCE_WARNING_TIME = 2.0;
export const INFANTRY_AIM_DURATION = 0.4;
export const GRENADE_FUSE_DURATION = 1.2;
export const MAX_CASINGS_AND_DEBRIS = 400;
export const RAPID_FIRE_DURATION = 10.0;

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  mouseX: number;
  mouseY: number;
  mouseScreenX: number;
  mouseScreenY: number;
  mouseDown: boolean;
  eHeld: boolean;
  eJustPressed: boolean;
  shiftJustPressed: boolean;
  grenadeJustPressed: boolean;
  reloadJustPressed: boolean;
}

export class GameEngine {
  public readonly viewWidth = VIEWPORT_WIDTH;
  public readonly viewHeight = VIEWPORT_HEIGHT;
  public cameraX = 0;

  public currentLevel: LevelConfig = getLevelById(DEFAULT_LEVEL_ID);
  public phase: GamePhase = 'TITLE';
  public alertStatus: AlertStatus = 'STEALTH';
  public time = 0;
  public elapsedTime = 0;

  public obstacles: Obstacle[] = [];
  public waterZones: Rect[] = [];
  public dogPost: DogPost | null = null;
  public wireBreaches: WireBreachNode[] = [];
  public bunkers: Bunker[] = [];
  public ammoDepot: AmmoDepot | null = null;
  public roadblockBridge: RoadblockBridge | null = null;
  public woundedAlly: WoundedAlly | null = null;
  public mortarStrikes: MortarStrike[] = [];
  public burningWrecks: BurningWreck[] = [];
  public sorghumPatches: SorghumPatch[] = [];
  public reconPoints: ReconPoint[] = [];
  public aircraft: Aircraft[] = [];
  public barrels: Barrel[] = [];
  public searchlights: Searchlight[] = [];
  public enemies: Enemy[] = [];
  public generator: PowerGenerator | null = instantiateGenerator(this.currentLevel);
  public coreIntelBox: CoreIntelBox = instantiateCoreIntelBox(this.currentLevel);
  public clues: IntelClue[] = [];
  public lootItems: LootItem[] = [];
  public player: Player = this.createInitialPlayer();

  public bullets: Bullet[] = [];
  public grenades: Grenade[] = [];
  public particles: Particle[] = [];
  public waves: ExplosionWave[] = [];
  public scorches: ScorchMark[] = [];
  public casings: GroundCasing[] = [];
  public groundDebris: GroundDebris[] = [];
  public bloodDecals: BloodDecal[] = [];
  public explosionLights: Array<{ x: number; y: number; radius: number; life: number; maxLife: number }> = [];
  public floatingTexts: FloatingText[] = [];

  public objectives: MissionObjective[] = [];
  public pendingReinforcement: PendingReinforcement | null = null;
  public reinforcementTimer = 0;
  public reinforcementActive = false;
  public lastExplosionPos: Vec2 | null = null;

  // Phase 1: Power outage state
  public powerOutageTimer = 0;
  public powerFlickerTimer = 0;

  // Phase 3: Extraction countdown & north fence breach
  public extractionCountdown = EXTRACTION_TIME_LIMIT;
  public extractionCountdownActive = false;
  public northBreachOpen = false;
  public defeatReason: string | null = null;

  // Optional side challenges (Star rating)
  public ghostChallengeCompleted = false;
  public decapitationChallengeCompleted = false;

  public shakeMagnitude = 0;
  public shakeX = 0;
  public shakeY = 0;
  public alarmFlash = 0;
  public damageFlash = 0;
  public searchlightRedEdge = 0;
  public hitstopTimer = 0;

  public silentKills = 0;
  public totalKills = 0;
  public chainExplosions = 0;
  public alarmCount = 0;
  public counterKills = 0;
  public intelBannerTimer = 0;
  public intelBannerText: string | null = null;
  public nextStageBonusSaved = false;

  // Level narrative: 3s opening telegram subtitle & key-node radio dialogue
  public telegramTimer = 0;
  public telegramSubtitle: string | null = null;
  public radioTimer = 0;
  public radioLine: RadioCaption | null = null;
  private urgentRadioPlayed = false;
  private firstPlaneRadioPlayed = false;
  private enteredSorghumRadioPlayed = false;
  private firstReconRadioPlayed = false;
  private allReconRadioPlayed = false;
  private enteredWaterRadioPlayed = false;
  private dogBarkRadioPlayed = false;
  private firstSentryRadioPlayed = false;
  private wireCutRadioPlayed = false;
  private firstBunkerArmedRadioPlayed = false;
  private allBunkersRadioPlayed = false;
  private defenseStartRadioPlayed = false;
  private wave2RadioPlayed = false;
  private wave3RadioPlayed = false;
  private final10RadioPlayed = false;
  private noShootWarnCooldown = 0;
  private dryClickCooldown = 0;
  private l3BunkerAmbushSpawned = false;
  private l4InterceptorSpawned = false;
  private sorghumRustleTimer = 0;
  private sorghumSfxTimer = 0;
  private waterRippleTimer = 0;

  // Level 5: 90s highway defense state
  public defenseCountdown = 0;
  public defenseBreaches = 0;
  public courierSpawned = false;
  public courierKilled = false;
  public coreIntelDropped = true;
  public ammoDepotCandidate = false;
  private artilleryTimer = 3.2;
  private emberSpawnTimer = 0;

  // Level 6: Fire breakout + wounded ally escort state
  public allyAssistCandidate = false;
  private nextMortarId = 1;
  private mortarSpawnTimer = 5.5;
  private breakoutStartRadioPlayed = false;
  private allyLagRadioPlayed = false;
  private blockadeBrokenRadioPlayed = false;
  private riverWaitNoticeCooldown = 0;

  public takedownCandidate: Enemy | null = null;
  public plantCandidate: Aircraft | null = null;
  public reconCandidate: ReconPoint | null = null;
  public wireCutCandidate: WireBreachNode | null = null;
  public bunkerPlantCandidate: Bunker | null = null;
  public bunkerFrontWarning: Bunker | null = null;
  public extractionSignalCandidate = false;
  public extractionSignalSent = false;
  public extractionSignalAnimTimer = 0;
  public generatorCandidate = false;
  public coreIntelCandidate = false;
  public clueCandidate: IntelClue | null = null;
  public barrelCandidate: Barrel | null = null;
  public searchlightExposure = 0;

  private nextBulletId = 1;
  private nextGrenadeId = 1;
  private nextReinforcementId = 1;
  private nextClueId = 1;
  private nextLootId = 1;
  private nextGroundMarkSeq = 1;
  private plantTickAccum = 0;
  private wireSnipTickAccum = 0;
  private bombBeepAccum = 0;
  private bunkerBeepAccum = 0;
  private lastCountdownBeepSec = 11;
  private hudCallback: ((snap: HudSnapshot) => void) | null = null;
  private lastHudPush = 0;

  public input: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    mouseX: VIEWPORT_WIDTH * 0.4,
    mouseY: VIEWPORT_HEIGHT * 0.4,
    mouseScreenX: VIEWPORT_WIDTH * 0.4,
    mouseScreenY: VIEWPORT_HEIGHT * 0.4,
    mouseDown: false,
    eHeld: false,
    eJustPressed: false,
    shiftJustPressed: false,
    grenadeJustPressed: false,
    reloadJustPressed: false,
  };

  public get worldWidth(): number {
    return this.currentLevel.mapSize.width;
  }

  public get worldHeight(): number {
    return this.currentLevel.mapSize.height;
  }

  constructor(onHudUpdate?: (snap: HudSnapshot) => void) {
    this.hudCallback = onHudUpdate ?? null;
    this.resetWorld('TITLE');
  }

  private createInitialPlayer(): Player {
    const spawn = this.currentLevel.playerSpawn;
    const maxGrenades = this.currentLevel.playerMaxGrenades ?? 0;
    const magSize = this.currentLevel.playerMagSize ?? 8;
    const startReserve = this.currentLevel.playerStartAmmo ?? 24;
    const maxReserve = this.currentLevel.playerMaxAmmo ?? 40;
    return {
      x: spawn.x,
      y: spawn.y,
      radius: 12,
      angle: this.currentLevel.startInCombat ? 0 : 0.35,
      hp: 3,
      maxHp: 3,
      speed: 162,
      explosivesLeft:
        this.currentLevel.aircraft.length + (this.currentLevel.bunkers?.length ?? 0),
      grenadesLeft: maxGrenades,
      maxGrenades,
      magAmmo: magSize,
      magSize,
      ammoReserve: startReserve,
      maxAmmoReserve: maxReserve,
      reloadTimer: 0,
      reloadDuration: RELOAD_DURATION,
      fireCooldown: 0,
      muzzleFlash: 0,
      invulnTimer: 0,
      hitFlash: 0,
      rolling: false,
      rollTimer: 0,
      rollCooldown: 0,
      rollReadyFlash: 0,
      rollDir: { x: 1, y: 0 },
      afterimages: [],
      stepTimer: 0,
      meleeFlash: 0,
      meleeAngle: 0,
      plantingAircraftId: null,
      markingReconId: null,
      rapidFireTimer: 0,
      inSorghum: false,
      inWater: false,
      waterNoiseTimer: 0,
    };
  }

  public isDefenseLevel(): boolean {
    return Boolean(this.currentLevel.defenseDuration && this.currentLevel.defenseDuration > 0);
  }

  public isEscortLevel(): boolean {
    return Boolean(this.currentLevel.woundedAllySpawn);
  }

  public getDefenseWave(): number {
    if (!this.isDefenseLevel()) return 1;
    if (this.defenseCountdown > 60) return 1;
    if (this.defenseCountdown > 30) return 2;
    return 3;
  }

  public resetWorld(nextPhase: GamePhase = 'PLAYING'): void {
    const lvl = this.currentLevel;
    this.phase = nextPhase;
    this.alertStatus = 'STEALTH';
    this.elapsedTime = 0;
    this.obstacles = instantiateObstacles(lvl);
    this.waterZones = (lvl.waterZones ?? []).map((wz) => ({ ...wz }));
    this.dogPost = instantiateDogPost(lvl);
    this.wireBreaches = instantiateWireBreaches(lvl);
    this.bunkers = instantiateBunkers(lvl);
    this.ammoDepot = instantiateAmmoDepot(lvl);
    this.roadblockBridge = instantiateRoadblockBridge(lvl);
    this.woundedAlly = instantiateWoundedAlly(lvl);
    this.mortarStrikes = [];
    this.burningWrecks = instantiateBurningWrecks(lvl);
    this.sorghumPatches = instantiateSorghumPatches(lvl);
    this.reconPoints = instantiateReconPoints(lvl);
    this.aircraft = instantiateAircraft(lvl);
    this.barrels = instantiateBarrels(lvl);
    this.searchlights = instantiateSearchlights(lvl);
    this.enemies = instantiateEnemies(lvl);
    this.generator = instantiateGenerator(lvl);
    this.coreIntelBox = instantiateCoreIntelBox(lvl);
    this.clues = [];
    this.lootItems = instantiateInitialLoot(lvl);
    this.objectives = instantiateObjectives(lvl);
    this.player = this.createInitialPlayer();
    const maxCamX = Math.max(0, this.worldWidth - this.viewWidth);
    this.cameraX = clamp(this.player.x - 500, 0, maxCamX);
    this.input.mouseX = this.input.mouseScreenX + this.cameraX;
    this.input.mouseY = this.input.mouseScreenY;
    this.bullets = [];
    this.grenades = [];
    this.particles = [];
    this.waves = [];
    this.scorches = [];
    this.casings = [];
    this.groundDebris = [];
    this.bloodDecals = [];
    this.explosionLights = [];
    this.floatingTexts = [];
    this.pendingReinforcement = null;
    this.reinforcementTimer = 0;
    this.reinforcementActive = false;
    this.lastExplosionPos = null;
    this.powerOutageTimer = 0;
    this.powerFlickerTimer = 0;
    this.extractionCountdown = lvl.extractionTimeLimit;
    this.extractionCountdownActive = false;
    this.northBreachOpen = false;
    this.defeatReason = null;
    this.ghostChallengeCompleted = false;
    this.decapitationChallengeCompleted = false;
    this.shakeMagnitude = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.alarmFlash = 0;
    this.damageFlash = 0;
    this.searchlightRedEdge = 0;
    this.hitstopTimer = 0;
    this.silentKills = 0;
    this.totalKills = 0;
    this.chainExplosions = 0;
    this.alarmCount = 0;
    this.counterKills = 0;
    this.intelBannerTimer = 0;
    this.intelBannerText = null;
    this.nextStageBonusSaved = false;
    this.telegramSubtitle = nextPhase === 'PLAYING' ? lvl.dialogue.openingTelegram : null;
    this.telegramTimer = nextPhase === 'PLAYING' ? 3.2 : 0;
    this.radioLine = null;
    this.radioTimer = 0;
    this.urgentRadioPlayed = false;
    this.firstPlaneRadioPlayed = false;
    this.enteredSorghumRadioPlayed = false;
    this.firstReconRadioPlayed = false;
    this.allReconRadioPlayed = false;
    this.enteredWaterRadioPlayed = false;
    this.dogBarkRadioPlayed = false;
    this.firstSentryRadioPlayed = false;
    this.wireCutRadioPlayed = false;
    this.firstBunkerArmedRadioPlayed = false;
    this.allBunkersRadioPlayed = false;
    this.defenseStartRadioPlayed = false;
    this.wave2RadioPlayed = false;
    this.wave3RadioPlayed = false;
    this.final10RadioPlayed = false;
    this.noShootWarnCooldown = 0;
    this.dryClickCooldown = 0;
    this.l3BunkerAmbushSpawned = false;
    this.l4InterceptorSpawned = false;
    this.sorghumRustleTimer = 0;
    this.sorghumSfxTimer = 0;
    this.waterRippleTimer = 0;
    this.defenseCountdown = lvl.defenseDuration ?? 0;
    this.defenseBreaches = 0;
    this.courierSpawned = false;
    this.courierKilled = false;
    this.coreIntelDropped = !lvl.coreIntelDropsFromCourier;
    this.ammoDepotCandidate = false;
    this.artilleryTimer = 3.2;
    this.emberSpawnTimer = 0;
    this.allyAssistCandidate = false;
    this.mortarSpawnTimer = 5.5;
    this.breakoutStartRadioPlayed = false;
    this.allyLagRadioPlayed = false;
    this.blockadeBrokenRadioPlayed = false;
    this.riverWaitNoticeCooldown = 0;
    this.takedownCandidate = null;
    this.plantCandidate = null;
    this.reconCandidate = null;
    this.wireCutCandidate = null;
    this.bunkerPlantCandidate = null;
    this.bunkerFrontWarning = null;
    this.extractionSignalCandidate = false;
    this.extractionSignalSent = false;
    this.extractionSignalAnimTimer = 0;
    this.generatorCandidate = false;
    this.coreIntelCandidate = false;
    this.clueCandidate = null;
    this.barrelCandidate = null;
    this.searchlightExposure = 0;
    this.plantTickAccum = 0;
    this.wireSnipTickAccum = 0;
    this.bombBeepAccum = 0;
    this.bunkerBeepAccum = 0;
    this.lastCountdownBeepSec = 11;
    this.input.eJustPressed = false;
    this.input.shiftJustPressed = false;
    this.input.grenadeJustPressed = false;

    // Level 5 (Roadblock Defense) & Level 6 (Fire Breakout) begin immediately in high-intensity combat!
    if (lvl.startInCombat) {
      this.alertStatus = 'ALERT';
      if (this.isDefenseLevel()) {
        const breachTargetX = (lvl.defenseLineX ?? 136) - 44;
        for (const e of this.enemies) {
          e.state = 'alert';
          e.suspicion = 1;
          e.rallyTarget = { x: breachTargetX, y: e.y };
          e.fireCooldown = 0.75 + Math.random() * 0.45;
        }
        this.activateReinforcements(3.2);
      } else if (this.isEscortLevel()) {
        // Rear airfield pursuers engage immediately; forward blockade defenders hold positions until player nears!
        for (const e of this.enemies) {
          if (e.x < 320) {
            e.state = 'alert';
            e.suspicion = 1;
            e.fireCooldown = 0.9 + Math.random() * 0.5;
          }
        }
        this.activateReinforcements(4.4);
      }
    }

    this.syncObjectives();
    this.pushHud(true);
  }

  public loadLevel(levelId: number, nextPhase: GamePhase = 'PLAYING'): boolean {
    const target = getLevelById(levelId);
    if (nextPhase === 'PLAYING' && (!target.unlocked || !target.playable)) {
      return false;
    }
    this.currentLevel = target;
    if (nextPhase === 'PLAYING') {
      soundEngine.unlock();
      this.resetWorld('PLAYING');
      soundEngine.setBgmPaused(false);
      this.syncBgmMode();
    } else {
      this.resetWorld(nextPhase);
    }
    return true;
  }

  public startGame(levelId?: number): boolean {
    return this.loadLevel(levelId ?? this.currentLevel.id, 'PLAYING');
  }

  public returnToTitle(): void {
    soundEngine.setBgmPaused(true);
    this.resetWorld('TITLE');
  }

  public advanceToNextLevel(): { started: boolean; nextLevel: LevelConfig | null } {
    const next = getNextLevel(this.currentLevel.id);
    if (next && next.unlocked && next.playable) {
      this.loadLevel(next.id, 'PLAYING');
      return { started: true, nextLevel: next };
    }
    return { started: false, nextLevel: next };
  }

  public showRadioLine(text: string | undefined, speaker = '营部电台', duration = 3.6): void {
    if (!text) return;
    this.radioLine = { speaker, text };
    this.radioTimer = duration;
    this.pushHud(true);
  }

  public unlockAudio(): void {
    soundEngine.unlock();
    if (this.phase === 'PLAYING') {
      this.syncBgmMode();
    }
  }

  public togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.phase = 'PAUSED';
      soundEngine.setBgmPaused(true);
      this.pushHud(true);
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      soundEngine.unlock();
      soundEngine.setBgmPaused(false);
      this.syncBgmMode();
      this.pushHud(true);
    }
  }

  public toggleMute(): boolean {
    const muted = soundEngine.toggleMute();
    this.pushHud(true);
    return muted;
  }

  public toggleBgmMute(): boolean {
    const bgmMuted = soundEngine.toggleBgmMute();
    if (!bgmMuted && this.phase === 'PLAYING') {
      this.syncBgmMode();
    }
    this.pushHud(true);
    return bgmMuted;
  }

  private syncBgmMode(): void {
    if (this.phase !== 'PLAYING') return;
    if (
      (this.extractionCountdownActive && this.extractionCountdown <= 15) ||
      (this.isDefenseLevel() && this.defenseCountdown <= 15) ||
      (this.isEscortLevel() &&
        (this.player.x >= 980 || (this.woundedAlly !== null && this.woundedAlly.hp <= 2)))
    ) {
      soundEngine.setBgmMode('URGENT');
    } else if (
      this.alertStatus === 'ALERT' ||
      this.currentLevel.startInCombat ||
      this.aircraft.some((a) => a.state === 'destroyed') ||
      this.bunkers.some((b) => b.state === 'destroyed')
    ) {
      soundEngine.setBgmMode('ALERT');
    } else {
      soundEngine.setBgmMode('STEALTH');
    }
  }

  public getVisionBlockers(): Rect[] {
    const rects: Rect[] = [];
    for (const o of this.obstacles) {
      if (!o.destroyed && o.blocksVision) rects.push(o);
    }
    for (const b of this.bunkers) {
      if (b.state !== 'destroyed') rects.push(b);
    }
    for (const a of this.aircraft) {
      if (a.state !== 'destroyed') rects.push(a.hitBox);
    }
    return rects;
  }

  public getSolidColliders(): Rect[] {
    const rects: Rect[] = [];
    for (const o of this.obstacles) {
      if (!o.destroyed) rects.push(o);
    }
    for (const b of this.bunkers) {
      if (b.state !== 'destroyed') rects.push(b);
    }
    for (const a of this.aircraft) {
      rects.push(a.hitBox);
    }
    if (this.generator) {
      rects.push(this.generator);
    }
    if (this.ammoDepot) {
      rects.push(this.ammoDepot);
    }
    if (this.coreIntelDropped) {
      rects.push(this.coreIntelBox);
    }
    return rects;
  }

  public getAliveEnemyCount(): number {
    let count = 0;
    for (const e of this.enemies) {
      if (e.alive) count++;
    }
    return count;
  }

  public syncObjectives(): void {
    const destroyedCount = this.aircraft.filter((a) => a.state === 'destroyed').length;
    const markedReconCount = this.reconPoints.filter((r) => r.marked).length;
    const extZone = this.currentLevel.extractionZone;
    const breach = this.currentLevel.northBreach;
    const inExtraction =
      pointInRect(this.player.x, this.player.y, extZone) ||
      (this.northBreachOpen &&
        breach !== undefined &&
        pointInRect(this.player.x, this.player.y, {
          x: breach.x - 8,
          y: 0,
          w: breach.w + 16,
          h: 152,
        }));
    const hasUncollectedClue = this.clues.some((c) => !c.collected);

    for (const obj of this.objectives) {
      if (obj.dependsOn && obj.dependsOn.length > 0) {
        const prereqsDone = obj.dependsOn.every((depId) => {
          const found = this.objectives.find((o) => o.id === depId);
          return found ? found.completed : true;
        });
        obj.locked = !prereqsDone;
      } else {
        obj.locked = false;
      }

      if (obj.id === 'obj_generator') {
        const genDone = this.generator?.destroyed ?? false;
        obj.current = genDone ? 1 : 0;
        obj.completed = genDone;
        obj.badgeText =
          this.currentLevel.powerOutageDuration >= 9000
            ? genDone
              ? '已断电'
              : undefined
            : this.powerOutageTimer > 0
              ? `${Math.ceil(this.powerOutageTimer)}s`
              : undefined;
      } else if (obj.id === 'obj_cut_wire') {
        const cutCount = this.wireBreaches.filter((wb) => wb.cut).length;
        obj.current = Math.min(obj.target, cutCount);
        obj.completed = cutCount >= obj.target;
      } else if (obj.id === 'obj_destroy_bunkers') {
        const bunkDestroyed = this.bunkers.filter((b) => b.state === 'destroyed').length;
        obj.current = bunkDestroyed;
        obj.completed = bunkDestroyed >= obj.target;
      } else if (obj.id === 'obj_destroy_planes') {
        obj.current = destroyedCount;
        obj.completed = destroyedCount >= obj.target;
      } else if (obj.id === 'obj_recon_marks') {
        obj.current = markedReconCount;
        obj.completed = markedReconCount >= obj.target;
      } else if (obj.id === 'obj_eliminate_sentries') {
        const eliminated = this.enemies.filter((e) => !e.alive).length;
        obj.current = eliminated;
        obj.completed = eliminated >= obj.target;
      } else if (obj.id === 'obj_hold_line') {
        const dur = this.currentLevel.defenseDuration ?? 90;
        const held = clamp(dur - this.defenseCountdown, 0, dur);
        obj.current = Math.floor(held);
        obj.completed = this.defenseCountdown <= 0;
        obj.badgeText = `${Math.ceil(this.defenseCountdown)}s`;
      } else if (obj.id === 'obj_blast_roadblock') {
        const broken = this.roadblockBridge?.destroyed ?? false;
        obj.current = broken ? 1 : 0;
        obj.completed = broken;
      } else if (obj.id === 'obj_intel_optional') {
        obj.current = this.coreIntelBox.stolen ? 1 : 0;
        obj.completed = this.coreIntelBox.stolen;
        if (this.currentLevel.coreIntelDropsFromCourier) {
          obj.badgeText = this.coreIntelBox.stolen
            ? undefined
            : this.coreIntelDropped
              ? '按E拾取'
              : this.courierSpawned
                ? '北侧传令官'
                : undefined;
        }
      } else if (obj.id === 'obj_officer') {
        obj.current = this.decapitationChallengeCompleted ? 1 : 0;
        obj.completed = this.decapitationChallengeCompleted;
        obj.badgeText =
          !this.decapitationChallengeCompleted && hasUncollectedClue
            ? '拾取'
            : undefined;
      } else if (obj.id === 'obj_escort_ally') {
        const ally = this.woundedAlly;
        const allyInExt = ally ? pointInRect(ally.x, ally.y, extZone) : false;
        const bothInExt = inExtraction && allyInExt;
        obj.current = ally ? ally.hp : 0;
        obj.target = ally ? ally.maxHp : 5;
        obj.completed = Boolean(ally && ally.hp > 0 && bothInExt);
        if (ally) {
          const lagging = dist(this.player.x, this.player.y, ally.x, ally.y) > 250;
          obj.badgeText =
            ally.hp <= 0
              ? '阵亡'
              : ally.boostTimer > 0
                ? '加速跟进'
                : lagging
                  ? '掉队!'
                  : `${ally.hp}/${ally.maxHp}`;
        }
      } else if (obj.id === 'obj_extract') {
        if (this.isEscortLevel()) {
          const ally = this.woundedAlly;
          const allyInExt = ally ? pointInRect(ally.x, ally.y, extZone) : false;
          const bothInExt = Boolean(ally && ally.hp > 0 && inExtraction && allyInExt);
          obj.current = bothInExt ? 1 : 0;
          obj.completed = bothInExt;
          obj.badgeText = bothInExt
            ? '全体归队'
            : inExtraction && !allyInExt
              ? '等林小栓'
              : '东岸归队';
        } else if (this.currentLevel.requireExtractionSignal) {
          obj.current = this.extractionSignalSent ? 1 : 0;
          obj.completed = this.extractionSignalSent && this.extractionSignalAnimTimer <= 0;
          obj.badgeText = !obj.locked
            ? this.extractionSignalSent
              ? '信号已发'
              : '按E发信号'
            : undefined;
        } else {
          if (!obj.locked && inExtraction) {
            obj.current = 1;
            obj.completed = true;
          } else {
            obj.current = obj.completed ? 1 : 0;
          }
          if (this.currentLevel.extractionTimeLimit > 0) {
            obj.badgeText = this.extractionCountdownActive
              ? `${Math.ceil(this.extractionCountdown)}s`
              : `${Math.round(this.currentLevel.extractionTimeLimit)}s`;
          } else {
            obj.badgeText = !obj.locked ? '可撤离' : undefined;
          }
        }
      }
    }
  }

  public isExtractionReady(): boolean {
    const extractObj = this.objectives.find((o) => o.id === 'obj_extract');
    if (extractObj) return !extractObj.locked;
    return this.aircraft.every((a) => a.state === 'destroyed');
  }

  public getHudSnapshot(): HudSnapshot {
    let destroyed = 0;
    let armed = 0;
    for (const a of this.aircraft) {
      if (a.state === 'destroyed') destroyed++;
      else if (a.state === 'armed') armed++;
    }
    const markedRecon = this.reconPoints.filter((r) => r.marked).length;
    const sentryObj = this.objectives.find((o) => o.id === 'obj_eliminate_sentries');
    const sentriesEliminated = this.enemies.filter((e) => !e.alive).length;
    const destroyedBunkers = this.bunkers.filter((b) => b.state === 'destroyed').length;
    const wireBreachesCut = this.wireBreaches.filter((wb) => wb.cut).length;
    const combatMode =
      this.currentLevel.combatMode ??
      (this.currentLevel.allowShooting === false ? 'recon_only' : 'firearm');
    const rollReadyRatio =
      this.player.rollCooldown <= 0
        ? 1
        : clamp(1 - this.player.rollCooldown / ROLL_COOLDOWN, 0, 1);

    return {
      phase: this.phase,
      levelId: this.currentLevel.id,
      levelChapterLabel: this.currentLevel.chapterLabel,
      levelTitle: this.currentLevel.title,
      levelSubtitle: this.currentLevel.subtitle,
      telegramCode: this.currentLevel.dialogue.telegramCode,
      telegramSubtitle: this.telegramSubtitle,
      radioLine: this.radioLine,
      victoryClosingLine: this.currentLevel.dialogue.victoryClosing,
      defeatClosingLine: this.currentLevel.dialogue.defeatClosing,
      alertStatus: this.alertStatus,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      explosivesLeft: this.player.explosivesLeft,
      totalAircraft: this.aircraft.length,
      destroyedAircraft: destroyed,
      armedAircraft: armed,
      totalReconPoints: this.reconPoints.length,
      markedReconPoints: markedRecon,
      sentryTargetTotal: sentryObj ? sentryObj.target : 0,
      sentriesEliminated: sentryObj ? Math.min(sentryObj.target, sentriesEliminated) : 0,
      totalBunkers: this.bunkers.length,
      destroyedBunkers,
      wireBreachesCut,
      isWireTrenchLevel: this.currentLevel.terrainStyle === 'wire_trench',
      isDefenseLevel: this.isDefenseLevel(),
      defenseCountdown: this.defenseCountdown,
      defenseDuration: this.currentLevel.defenseDuration ?? 0,
      defenseWave: this.getDefenseWave(),
      defenseBreaches: this.defenseBreaches,
      defenseMaxBreaches: this.currentLevel.defenseMaxBreaches ?? 5,
      grenadesLeft: this.player.grenadesLeft,
      maxGrenades: this.player.maxGrenades,
      magAmmo: this.player.magAmmo,
      magSize: this.player.magSize,
      ammoReserve: this.player.ammoReserve,
      isReloading: this.player.reloadTimer > 0,
      reloadProgress:
        this.player.reloadTimer > 0
          ? clamp(1 - this.player.reloadTimer / Math.max(0.01, this.player.reloadDuration), 0, 1)
          : 0,
      hasFirearm: combatMode === 'firearm',
      bridgeDestroyed: this.roadblockBridge?.destroyed ?? false,
      courierSpawned: this.courierSpawned,
      courierKilled: this.courierKilled,
      ammoDepotReady: (this.ammoDepot?.cooldown ?? 1) <= 0,
      ammoDepotCooldown: this.ammoDepot?.cooldown ?? 0,
      isEscortLevel: this.isEscortLevel(),
      allyName: this.woundedAlly?.name ?? '',
      allyHp: this.woundedAlly?.hp ?? 0,
      allyMaxHp: this.woundedAlly?.maxHp ?? 0,
      allyLagging:
        this.woundedAlly !== null &&
        dist(this.player.x, this.player.y, this.woundedAlly.x, this.woundedAlly.y) > 250,
      allyBoostActive: (this.woundedAlly?.boostTimer ?? 0) > 0,
      allyInExtraction:
        this.woundedAlly !== null &&
        pointInRect(this.woundedAlly.x, this.woundedAlly.y, this.currentLevel.extractionZone),
      playerInExtraction: pointInRect(
        this.player.x,
        this.player.y,
        this.currentLevel.extractionZone
      ),
      breakoutProgressPct: this.isEscortLevel()
        ? Math.round(clamp(((this.player.x - 120) / (1332 - 120)) * 100, 0, 100))
        : 0,
      campaignSummary: this.currentLevel.dialogue.campaignSummary,
      combatMode,
      allowShooting: this.currentLevel.allowShooting !== false,
      inSorghum: this.player.inSorghum,
      inWater: this.player.inWater,
      isRiverLevel: this.currentLevel.terrainStyle === 'river_crossing',
      extractionSignalSent: this.extractionSignalSent,
      coreIntelLabel: this.coreIntelBox.label,
      aliveEnemies: this.getAliveEnemyCount(),
      maxEnemiesCap: this.currentLevel.reinforcements.maxAliveEnemies,
      reinforcementIncoming: this.pendingReinforcement !== null,
      reinforcementGateLabel: this.pendingReinforcement
        ? this.pendingReinforcement.gate.label
        : null,
      objectives: this.objectives.map((o) => ({ ...o })),
      powerOutageLeft:
        this.currentLevel.powerOutageDuration >= 9000 ? 0 : this.powerOutageTimer,
      generatorDestroyed: this.generator?.destroyed ?? false,
      extractionCountdown: this.extractionCountdown,
      extractionCountdownActive: this.extractionCountdownActive,
      northBreachOpen: this.northBreachOpen,
      ghostChallengeCompleted: this.ghostChallengeCompleted,
      decapitationChallengeCompleted: this.decapitationChallengeCompleted,
      coreIntelStolen: this.coreIntelBox.stolen,
      nextStageBonusSaved: this.nextStageBonusSaved,
      alarmCount: this.alarmCount,
      counterKills: this.counterKills,
      intelBannerText: this.intelBannerText,
      defeatReason: this.defeatReason,
      elapsedTime: this.elapsedTime,
      silentKills: this.silentKills,
      totalKills: this.totalKills,
      chainExplosions: this.chainExplosions,
      extractionReady: this.isExtractionReady(),
      rollReadyRatio,
      rapidFireLeft: this.player.rapidFireTimer,
      playerNearTopLeft: this.player.x - this.cameraX < 330 && this.player.y < 235,
      alarmFlash: this.alarmFlash,
      muted: soundEngine.muted,
      bgmMuted: soundEngine.bgmMuted,
      gradeTitles: this.currentLevel.dialogue.gradeTitles,
    };
  }

  private pushHud(force = false): void {
    if (!this.hudCallback) return;
    if (force || this.time - this.lastHudPush >= 0.08) {
      this.lastHudPush = this.time;
      this.hudCallback(this.getHudSnapshot());
    }
  }

  public addShake(amount: number): void {
    this.shakeMagnitude = Math.min(20, Math.max(this.shakeMagnitude, amount));
  }

  public spawnFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1.35,
      maxLife: 1.35,
    });
  }

  private randomReinforceDelay(): number {
    const { minInterval, maxInterval } = this.currentLevel.reinforcements;
    return minInterval + Math.random() * (maxInterval - minInterval);
  }

  private activateReinforcements(initialDelay?: number): void {
    if (!this.reinforcementActive) {
      this.reinforcementActive = true;
      this.reinforcementTimer = initialDelay ?? this.randomReinforceDelay();
    } else if (initialDelay !== undefined) {
      this.reinforcementTimer = Math.min(this.reinforcementTimer, initialDelay);
    }
  }

  public accelerateReinforcements(secondsToCut: number): void {
    this.activateReinforcements(3.0);
    if (!this.pendingReinforcement) {
      this.reinforcementTimer = Math.max(0.6, this.reinforcementTimer - secondsToCut);
    }
  }

  public triggerAlarm(reason?: string): void {
    if (this.alertStatus === 'ALERT') return;
    this.alertStatus = 'ALERT';
    this.alarmCount++;
    this.alarmFlash = 1.0;
    this.addShake(6.5);
    soundEngine.playAlarmSiren();

    for (const enemy of this.enemies) {
      if (enemy.alive) {
        enemy.state = 'alert';
        enemy.suspicion = 1;
        enemy.alertPopTimer = 1.1;
        enemy.fireCooldown = Math.max(enemy.fireCooldown, 0.35 + Math.random() * 0.45);
      }
    }

    // Activate dynamic reinforcement loop with an urgent initial wave soon after alarm
    this.activateReinforcements(2.2);

    this.spawnFloatingText(
      this.player.x,
      this.player.y - 28,
      reason ?? '警报已触发！',
      '#f87171'
    );
    this.pushHud(true);
  }

  public update(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;

    if (this.phase === 'PAUSED') {
      this.input.eJustPressed = false;
      this.input.shiftJustPressed = false;
      this.input.grenadeJustPressed = false;
      return;
    }

    // Background diorama animation on TITLE / VICTORY / DEFEAT
    if (this.phase !== 'PLAYING') {
      this.updateSearchlights(dt, false);
      this.updateAmbientParticlesAndWrecks(dt);
      if (this.phase === 'TITLE') {
        this.updatePatrolsAmbient(dt);
      }
      this.updateShake(dt);
      this.input.eJustPressed = false;
      this.input.shiftJustPressed = false;
      this.input.grenadeJustPressed = false;
      return;
    }

    // 30ms kill hitstop freeze-frame (keeps subtle camera shake alive!)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateShake(dt);
      return;
    }

    this.elapsedTime += dt;
    if (this.alarmFlash > 0) this.alarmFlash = Math.max(0, this.alarmFlash - dt * 1.35);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    if (this.searchlightRedEdge > 0) {
      this.searchlightRedEdge = Math.max(0, this.searchlightRedEdge - dt * 2.2);
    }
    if (this.powerFlickerTimer > 0) {
      this.powerFlickerTimer = Math.max(0, this.powerFlickerTimer - dt);
    }
    if (this.intelBannerTimer > 0) {
      this.intelBannerTimer = Math.max(0, this.intelBannerTimer - dt);
      if (this.intelBannerTimer === 0) {
        this.intelBannerText = null;
        this.pushHud(true);
      }
    }
    if (this.telegramTimer > 0) {
      this.telegramTimer = Math.max(0, this.telegramTimer - dt);
      if (this.telegramTimer === 0) {
        this.telegramSubtitle = null;
        this.pushHud(true);
      }
    }
    if (this.radioTimer > 0) {
      this.radioTimer = Math.max(0, this.radioTimer - dt);
      if (this.radioTimer === 0) {
        this.radioLine = null;
        this.pushHud(true);
      }
    }
    if (this.noShootWarnCooldown > 0) {
      this.noShootWarnCooldown = Math.max(0, this.noShootWarnCooldown - dt);
    }
    if (this.sorghumRustleTimer > 0) {
      this.sorghumRustleTimer = Math.max(0, this.sorghumRustleTimer - dt);
    }
    if (this.sorghumSfxTimer > 0) {
      this.sorghumSfxTimer = Math.max(0, this.sorghumSfxTimer - dt);
    }
    if (this.waterRippleTimer > 0) {
      this.waterRippleTimer = Math.max(0, this.waterRippleTimer - dt);
    }
    if (this.extractionSignalSent && this.extractionSignalAnimTimer > 0) {
      this.extractionSignalAnimTimer = Math.max(0, this.extractionSignalAnimTimer - dt);
    }
    if (this.powerOutageTimer > 0) {
      this.powerOutageTimer = Math.max(0, this.powerOutageTimer - dt);
      if (this.powerOutageTimer === 0 && this.generator) {
        this.powerFlickerTimer = 0.45;
        this.spawnFloatingText(
          this.generator.x + this.generator.w / 2,
          this.generator.y - 14,
          '备用电源恢复，探照灯重启！',
          '#fde047'
        );
      }
    }

    // Phase 3: Extraction countdown
    if (this.extractionCountdownActive && this.phase === 'PLAYING') {
      this.extractionCountdown = Math.max(0, this.extractionCountdown - dt);
      if (this.extractionCountdown <= 15 && !this.urgentRadioPlayed) {
        this.urgentRadioPlayed = true;
        this.showRadioLine(this.currentLevel.dialogue.keyNodes.extractionUrgent, '营部电台', 4.0);
      }
      const ceilSec = Math.ceil(this.extractionCountdown);
      if (ceilSec <= 10 && ceilSec > 0 && ceilSec < this.lastCountdownBeepSec) {
        this.lastCountdownBeepSec = ceilSec;
        soundEngine.playBombBeep(ceilSec <= 5);
      }
      if (this.extractionCountdown <= 0) {
        this.defeatReason = `${Math.round(this.currentLevel.extractionTimeLimit)} 秒撤离倒计时耗尽，日军封锁了北侧缺口！`;
        this.phase = 'DEFEAT';
        soundEngine.playDefeat();
        this.pushHud(true);
        return;
      }
    }

    const visionBlockers = this.getVisionBlockers();
    const solidColliders = this.getSolidColliders();

    // Decay sandbag hit flash timers
    for (const o of this.obstacles) {
      if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt);
    }

    this.updateDefenseMode(dt);
    if (this.phase !== 'PLAYING') return;

    this.updatePlayer(dt, solidColliders, visionBlockers);
    this.updateCamera(dt);
    this.updateEscortAndMortars(dt, solidColliders);
    if (this.phase !== 'PLAYING') return;
    this.updateDogPost(dt);
    this.updateLootPickups();
    this.updateInteractions(dt);
    this.updateSearchlights(dt, true);
    this.updateBunkers(dt, visionBlockers);
    this.updateEnemies(dt, solidColliders, visionBlockers);
    if (this.phase !== 'PLAYING') return;
    this.updateBullets(dt);
    if (this.phase !== 'PLAYING') return;
    this.updateGrenades(dt);
    if (this.phase !== 'PLAYING') return;
    this.updateBarrels(dt);
    if (this.phase !== 'PLAYING') return;
    this.updateAircraft(dt);
    this.updateReinforcements(dt);
    this.updateAmbientParticlesAndWrecks(dt);
    this.updateShake(dt);

    // Sync dynamic BGM phase (stealth 70 BPM / combat 128 BPM / final-15s urgent 146 BPM)
    this.syncBgmMode();

    // Sync generic mission objectives & check victory (only mandatory objectives required)
    this.syncObjectives();
    if (this.objectives.filter((o) => !o.optional).every((o) => o.completed)) {
      if (this.isEscortLevel() && this.currentLevel.dialogue.keyNodes.riverArrived) {
        this.showRadioLine(this.currentLevel.dialogue.keyNodes.riverArrived, '营部电台', 4.5);
      }
      this.phase = 'VICTORY';
      if (this.coreIntelBox.stolen) {
        try {
          window.localStorage.setItem('ym_next_mission_bonus', '1');
        } catch {
          // Ignore storage quota or privacy restrictions
        }
        this.nextStageBonusSaved = true;
      }
      soundEngine.playVictory();
      this.pushHud(true);
    }

    // Reset single-frame edge triggers
    this.input.eJustPressed = false;
    this.input.shiftJustPressed = false;
    this.input.grenadeJustPressed = false;
    this.input.reloadJustPressed = false;

    this.pushHud(false);
  }

  private updateDefenseMode(dt: number): void {
    if (!this.isDefenseLevel()) return;

    this.defenseCountdown = Math.max(0, this.defenseCountdown - dt);

    // Scripted battle radio cues across the 3 waves
    if (this.elapsedTime >= 3.3 && !this.defenseStartRadioPlayed) {
      this.defenseStartRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.defenseStart, '营部电台', 3.8);
    }
    if (this.defenseCountdown <= 60 && !this.wave2RadioPlayed) {
      this.wave2RadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.defenseWave2, '营部电台', 4.0);
      this.spawnFloatingText(this.worldWidth * 0.56, 130, '第 2 波：敌军机枪手投入进攻！', '#fb923c');
    }
    if (this.defenseCountdown <= 30 && !this.wave3RadioPlayed) {
      this.wave3RadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.defenseWave3, '营部电台', 4.2);
      this.spawnFloatingText(this.worldWidth * 0.56, 130, '第 3 波：敌军主力全线压上！', '#f87171');
    }
    if (this.defenseCountdown <= 10 && !this.final10RadioPlayed) {
      this.final10RadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.defenseFinal10, '营部电台', 3.8);
    }

    // Final 10-second urgent countdown ticks
    const ceilSec = Math.ceil(this.defenseCountdown);
    if (ceilSec <= 10 && ceilSec > 0 && ceilSec < this.lastCountdownBeepSec) {
      this.lastCountdownBeepSec = ceilSec;
      soundEngine.playBombBeep(ceilSec <= 5);
    }

    // Wave 2 Optional High-Value Target: Northern shoulder enemy dispatch courier carrying Reinforce Telegram!
    if (this.defenseCountdown <= 52 && !this.courierSpawned) {
      this.courierSpawned = true;
      const breachTargetX = (this.currentLevel.defenseLineX ?? 136) - 44;
      const courier = buildEnemyUnit(
        'l5_courier_officer',
        'officer',
        [
          { x: this.worldWidth - 22, y: 150 },
          { x: breachTargetX, y: 154 },
        ],
        'alert',
        Math.PI,
        { x: breachTargetX, y: 154 }
      );
      courier.hp = 4;
      courier.maxHp = 4;
      courier.speed = 68;
      courier.isCourier = true;
      courier.whistleCooldown = 999; // Courier prioritizes delivering dispatch over whistling
      this.enemies.push(courier);
      soundEngine.playOfficerWhistle();
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.courierSpawned, '营部电台', 4.2);
      this.spawnFloatingText(
        this.worldWidth - 190,
        136,
        '北侧出现敌军传令军官！截杀抢电报!',
        '#fde047'
      );
      this.pushHud(true);
    }

    // Wave 3 background distant artillery barrage rumble & eastern firelight tremor
    if (this.defenseCountdown <= 30) {
      this.artilleryTimer -= dt;
      if (this.artilleryTimer <= 0) {
        this.artilleryTimer = 4.6 + Math.random() * 2.6;
        soundEngine.playDistantArtillery();
        this.addShake(2.6);
        this.explosionLights.push({
          x: this.worldWidth + 20,
          y: 180 + Math.random() * 440,
          radius: 260,
          life: 0.42,
          maxLife: 0.42,
        });
      }
    }

    // Friendly Ammo Depot periodic resupply (auto-resupply on approach or press E when ready)
    const depot = this.ammoDepot;
    if (depot) {
      if (depot.cooldown > 0) {
        depot.cooldown = Math.max(0, depot.cooldown - dt);
      }
      const nearDepot = distPointToRect(this.player.x, this.player.y, depot) <= 44;
      this.ammoDepotCandidate = depot.cooldown <= 0 && nearDepot;
      const needsResupply =
        this.player.grenadesLeft < this.player.maxGrenades ||
        this.player.ammoReserve < this.player.maxAmmoReserve * 0.75 ||
        this.player.magAmmo < this.player.magSize ||
        this.player.rapidFireTimer < 3.0;
      if (
        depot.cooldown <= 0 &&
        nearDepot &&
        !this.player.rolling &&
        (this.input.eJustPressed || needsResupply)
      ) {
        depot.cooldown = depot.maxCooldown;
        this.player.grenadesLeft = this.player.maxGrenades;
        this.player.magAmmo = this.player.magSize;
        this.player.reloadTimer = 0;
        this.player.ammoReserve = Math.min(
          this.player.maxAmmoReserve,
          this.player.ammoReserve + 18
        );
        this.player.rapidFireTimer = Math.max(this.player.rapidFireTimer, 8.0);
        this.player.fireCooldown = 0;
        soundEngine.playAmmoResupply();
        const dx = depot.x + depot.w / 2;
        const dy = depot.y + depot.h / 2;
        this.spawnImpactSparks(dx, dy, '#fde047', 14);
        this.spawnImpactSparks(dx, dy, '#4ade80', 8);
        this.spawnFloatingText(dx, dy - 22, '弹药补给！备弹+18 · 手榴弹满载', '#fde047');
        this.pushHud(true);
      }
    }
  }

  private updateCamera(dt: number): void {
    const maxCamX = Math.max(0, this.worldWidth - this.viewWidth);
    if (maxCamX <= 0) {
      this.cameraX = 0;
    } else {
      const targetCamX = clamp(this.player.x - 500, 0, maxCamX);
      this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 7.5);
    }
    this.input.mouseX = this.input.mouseScreenX + this.cameraX;
    this.input.mouseY = this.input.mouseScreenY;
  }

  private updateEscortAndMortars(dt: number, solidColliders: Rect[]): void {
    if (!this.isEscortLevel()) return;

    // Opening breakout radio line right after 3s telegram fades
    if (!this.breakoutStartRadioPlayed && this.telegramTimer <= 0) {
      this.breakoutStartRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.breakoutStart, '突击队长', 3.4);
    }

    // Mid-blockade breakthrough radio line once approaching Hutuo Riverbank
    if (!this.blockadeBrokenRadioPlayed && this.player.x >= 980) {
      this.blockadeBrokenRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.blockadeBroken, '突击队长', 3.4);
    }

    // 1. Update Wounded Ally NPC (林小栓)
    const ally = this.woundedAlly;
    if (ally && ally.hp > 0) {
      if (ally.invulnTimer > 0) ally.invulnTimer = Math.max(0, ally.invulnTimer - dt);
      if (ally.hitFlash > 0) ally.hitFlash = Math.max(0, ally.hitFlash - dt);
      if (ally.boostTimer > 0) ally.boostTimer = Math.max(0, ally.boostTimer - dt);
      if (ally.boostCooldown > 0) ally.boostCooldown = Math.max(0, ally.boostCooldown - dt);
      if (ally.lagShoutCooldown > 0) {
        ally.lagShoutCooldown = Math.max(0, ally.lagShoutCooldown - dt);
      }
      if (this.riverWaitNoticeCooldown > 0) {
        this.riverWaitNoticeCooldown = Math.max(0, this.riverWaitNoticeCooldown - dt);
      }

      // Check nearby enemies threatening the wounded ally
      let nearestEnemyDist = Infinity;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = dist(ally.x, ally.y, e.x, e.y);
        if (d < nearestEnemyDist) nearestEnemyDist = d;
        // Close-quarters enemy hit on unattended wounded ally
        if (d <= e.radius + ally.radius + 10 && ally.invulnTimer <= 0) {
          this.damageWoundedAlly(1);
          if (this.phase !== 'PLAYING') return;
        }
      }

      // Crouches defensively when enemy closes in (unless player is actively assisting him)
      ally.crouching = nearestEnemyDist < 148 && ally.boostTimer <= 0;

      const extZone = this.currentLevel.extractionZone;
      const playerInExt = pointInRect(this.player.x, this.player.y, extZone);
      const allyInExt = pointInRect(ally.x, ally.y, extZone);
      const dToPlayer = dist(ally.x, ally.y, this.player.x, this.player.y);

      // Lagging behind callout + radio prompt
      if (dToPlayer > 255 && !allyInExt) {
        if (ally.lagShoutCooldown <= 0) {
          ally.lagShoutCooldown = 5.5;
          this.spawnFloatingText(ally.x, ally.y - 26, '等等我，腿中弹了！', '#fde047');
          if (!this.allyLagRadioPlayed) {
            this.allyLagRadioPlayed = true;
            this.showRadioLine(this.currentLevel.dialogue.keyNodes.allyLagging, ally.name, 3.4);
          }
        }
      }

      // Helpful prompt if player reaches riverbank first while ally is still behind
      if (playerInExt && !allyInExt && this.riverWaitNoticeCooldown <= 0) {
        this.riverWaitNoticeCooldown = 3.5;
        this.spawnFloatingText(
          this.player.x,
          this.player.y - 30,
          `掩护${ally.name}进入河岸接应点！`,
          '#4ade80'
        );
      }

      // Target: follow player, or head straight into extraction zone once player is inside
      const targetX = playerInExt ? extZone.x + extZone.w * 0.48 : this.player.x;
      const targetY = playerInExt ? extZone.y + extZone.h * 0.5 : this.player.y;
      const distToTarget = dist(ally.x, ally.y, targetX, targetY);

      // Check if ally is inside an imminent mortar blast circle -> scramble outward!
      let dodgeAngle: number | null = null;
      for (const m of this.mortarStrikes) {
        const dm = dist(ally.x, ally.y, m.x, m.y);
        if (dm < m.radius + 14) {
          dodgeAngle = Math.atan2(ally.y - m.y, ally.x - m.x);
          break;
        }
      }

      const shouldMove = dodgeAngle !== null || distToTarget > (playerInExt ? 16 : 44);
      if (shouldMove) {
        let moveAngle =
          dodgeAngle !== null ? dodgeAngle : Math.atan2(targetY - ally.y, targetX - ally.x);
        const lookDist = 28;
        const probeX = ally.x + Math.cos(moveAngle) * lookDist;
        const probeY = ally.y + Math.sin(moveAngle) * lookDist;
        if (!hasLineOfSight(ally.x, ally.y, probeX, probeY, solidColliders)) {
          const leftA = moveAngle - 0.95 * ally.avoidDir;
          const rightA = moveAngle + 0.95 * ally.avoidDir;
          if (
            hasLineOfSight(
              ally.x,
              ally.y,
              ally.x + Math.cos(leftA) * lookDist,
              ally.y + Math.sin(leftA) * lookDist,
              solidColliders
            )
          ) {
            moveAngle = leftA;
          } else if (
            hasLineOfSight(
              ally.x,
              ally.y,
              ally.x + Math.cos(rightA) * lookDist,
              ally.y + Math.sin(rightA) * lookDist,
              solidColliders
            )
          ) {
            moveAngle = rightA;
          } else {
            moveAngle += Math.PI * 0.55 * ally.avoidDir;
            ally.stuckTimer += dt;
            if (ally.stuckTimer > 0.65) {
              ally.avoidDir *= -1;
              ally.stuckTimer = 0;
            }
          }
        } else {
          ally.stuckTimer = Math.max(0, ally.stuckTimer - dt);
        }

        const inWater = this.waterZones.some((wz) => pointInRect(ally.x, ally.y, wz));
        const boostMult = ally.boostTimer > 0 ? 1.45 : ally.crouching ? 0.64 : 1.0;
        const waterMult = inWater ? 0.78 : 1.0;
        const spd = ally.speed * boostMult * waterMult;

        const pos: Vec2 = {
          x: ally.x + Math.cos(moveAngle) * spd * dt,
          y: ally.y + Math.sin(moveAngle) * spd * dt,
        };
        for (const r of solidColliders) resolveCircleRect(pos, ally.radius, r);
        ally.x = clamp(pos.x, 20, this.worldWidth - 20);
        ally.y = clamp(pos.y, 20, this.worldHeight - 20);
        ally.angle = lerpAngle(ally.angle, moveAngle, dt * 8);
        ally.stepTimer += dt * (ally.boostTimer > 0 ? 11 : 7);
      } else {
        const lookA = Math.atan2(this.player.y - ally.y, this.player.x - ally.x);
        ally.angle = lerpAngle(ally.angle, lookA, dt * 5);
      }
    }

    // 2. Enemy Mortar Barrage (1~2 warning circles every ~8s behind/near advancing corridor)
    const mortarInterval = this.currentLevel.mortarInterval ?? 0;
    if (mortarInterval > 0) {
      for (let i = this.mortarStrikes.length - 1; i >= 0; i--) {
        const m = this.mortarStrikes[i];
        m.fuseTimer -= dt;
        if (m.fuseTimer <= 0) {
          this.detonateMortar(m);
          this.mortarStrikes.splice(i, 1);
          if (this.phase !== 'PLAYING') return;
        }
      }

      // Keep shelling while breaking through left/mid corridor; cease once inside safe riverbank
      if (this.player.x < 1290) {
        this.mortarSpawnTimer -= dt;
        if (this.mortarSpawnTimer <= 0) {
          this.mortarSpawnTimer = mortarInterval * (0.9 + Math.random() * 0.22);
          const count = this.player.x > 460 && Math.random() < 0.65 ? 2 : 1;
          const placed: Vec2[] = [];
          for (let k = 0; k < count; k++) {
            let mx = clamp(
              this.player.x - 175 + Math.random() * 210,
              115,
              Math.min(1255, this.worldWidth - 220)
            );
            let my = clamp(this.player.y + (Math.random() - 0.5) * 260, 105, this.worldHeight - 105);
            // Avoid overlapping another shell or spawning dead-center on wounded ally
            if (ally && dist(mx, my, ally.x, ally.y) < 46) {
              mx = clamp(mx - 65, 115, 1255);
            }
            if (placed.some((pt) => dist(pt.x, pt.y, mx, my) < 120)) {
              my = clamp(my + (my < 400 ? 145 : -145), 105, this.worldHeight - 105);
            }
            placed.push({ x: mx, y: my });
            this.mortarStrikes.push({
              id: this.nextMortarId++,
              x: mx,
              y: my,
              radius: 68,
              fuseTimer: 1.5,
              maxFuse: 1.5,
            });
          }
          soundEngine.playMortarWhistle();
        }
      }
    }
  }

  private detonateMortar(m: MortarStrike): void {
    this.lastExplosionPos = { x: m.x, y: m.y };
    this.createExplosionVisuals(m.x, m.y, m.radius + 20, true);
    this.addShake(12.5);
    soundEngine.playExplosion(true);

    // Blast any enemies caught in their own barrage
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(m.x, m.y, e.x, e.y) <= m.radius + 10) {
        const knockA = Math.atan2(e.y - m.y, e.x - m.x);
        this.damageEnemy(e, 5, knockA);
      }
    }

    // Shatter sandbags & ignite nearby oil barrels
    this.damageSandbagsInBlast(m.x, m.y, m.radius + 14);
    for (const b of this.barrels) {
      if (b.state === 'intact' && dist(m.x, m.y, b.x, b.y) <= m.radius + 16) {
        this.igniteBarrel(b, 0.14, 1);
      }
    }

    // Damage player if inside warning circle and not rolling
    if (dist(m.x, m.y, this.player.x, this.player.y) <= m.radius && this.player.invulnTimer <= 0) {
      this.damagePlayer(1);
    }

    // Damage wounded ally if inside mortar circle
    if (
      this.woundedAlly &&
      this.woundedAlly.hp > 0 &&
      dist(m.x, m.y, this.woundedAlly.x, this.woundedAlly.y) <= m.radius &&
      this.woundedAlly.invulnTimer <= 0
    ) {
      this.damageWoundedAlly(1);
    }
  }

  private damageWoundedAlly(amount: number): void {
    const ally = this.woundedAlly;
    if (!ally || ally.hp <= 0 || ally.invulnTimer > 0 || this.phase !== 'PLAYING') return;

    ally.hp = Math.max(0, ally.hp - amount);
    ally.invulnTimer = 1.05;
    ally.hitFlash = 0.25;
    this.addShake(6.5);
    soundEngine.playAllyHit();
    this.spawnImpactSparks(ally.x, ally.y, '#ef4444', 10);
    this.spawnFloatingText(
      ally.x,
      ally.y - 26,
      ally.hp > 0 ? `${ally.name}负伤！(血量 ${ally.hp}/${ally.maxHp})` : `${ally.name}倒下了！`,
      '#f87171'
    );

    if (ally.hp <= 0) {
      this.defeatReason = `负伤战友${ally.name}在突围途中壮烈牺牲，未能安全归队。`;
      this.phase = 'DEFEAT';
      soundEngine.playDefeat();
    }
    this.pushHud(true);
  }

  private updateReinforcements(dt: number): void {
    if (this.currentLevel.reinforcements.gates.length === 0) return;
    // Start background reinforcement timer once any enemy is killed or alarm sounds
    if (!this.reinforcementActive && (this.alertStatus === 'ALERT' || this.totalKills > 0)) {
      this.activateReinforcements();
    }
    if (!this.reinforcementActive) return;

    // If a 2-second gate warning is currently flashing, count it down then spawn
    if (this.pendingReinforcement) {
      this.pendingReinforcement.countdown -= dt;
      if (this.pendingReinforcement.countdown <= 0) {
        const pending = this.pendingReinforcement;
        this.pendingReinforcement = null;
        this.executeReinforcementSpawn(pending);
        this.reinforcementTimer = this.randomReinforceDelay();
        this.pushHud(true);
      }
      return;
    }

    this.reinforcementTimer -= dt;
    if (this.reinforcementTimer <= 0) {
      const rCfg = this.currentLevel.reinforcements;
      const alive = this.getAliveEnemyCount();
      const wave = this.getDefenseWave();
      const effectiveMaxAlive = this.isDefenseLevel()
        ? wave === 1
          ? 7
          : wave === 2
            ? 9
            : 11
        : rCfg.maxAliveEnemies;

      if (alive >= effectiveMaxAlive || rCfg.gates.length === 0) {
        // Respect active enemy cap — recheck shortly once player creates an opening
        this.reinforcementTimer = this.isDefenseLevel() ? 1.8 : 2.6;
        return;
      }

      // Pick a perimeter spawn gate safely away from the player
      // Level 5 Wave 1: east highway only; Wave 2+: dual-lane (east highway + northern flanking path)
      const eligibleGates =
        this.isDefenseLevel() && wave === 1
          ? rCfg.gates.filter((g) => g.edge === 'east')
          : rCfg.gates;
      const candidates = eligibleGates.filter(
        (g) => dist(g.x, g.y, this.player.x, this.player.y) > 220
      );
      const pool = candidates.length > 0 ? candidates : eligibleGates;
      const gate = pool[Math.floor(Math.random() * pool.length)];

      const desiredCount = this.isDefenseLevel()
        ? wave === 1
          ? 2
          : 2 + Math.floor(Math.random() * 2) // 2~3 soldiers in Wave 2 & 3
        : 1 + Math.floor(Math.random() * 3); // 1~3 soldiers
      const count = Math.min(desiredCount, effectiveMaxAlive - alive);

      this.pendingReinforcement = {
        gate,
        countdown: rCfg.warningTime,
        maxCountdown: rCfg.warningTime,
        count,
      };
      soundEngine.playReinforcementWarning();
      this.spawnFloatingText(
        clamp(gate.x - 95, 110, this.worldWidth - 120),
        clamp(gate.y - 18, 40, this.worldHeight - 40),
        `${gate.label} 增援预警!`,
        '#f87171'
      );
      this.pushHud(true);
    }
  }

  private executeReinforcementSpawn(pending: PendingReinforcement): void {
    const rCfg = this.currentLevel.reinforcements;
    const alive = this.getAliveEnemyCount();
    const wave = this.getDefenseWave();
    const effectiveMaxAlive = this.isDefenseLevel()
      ? wave === 1
        ? 7
        : wave === 2
          ? 9
          : 11
      : rCfg.maxAliveEnemies;
    const spawnCount = Math.min(pending.count, effectiveMaxAlive - alive);
    if (spawnCount <= 0) return;

    const aliveOfficers = this.enemies.filter((e) => e.alive && e.kind === 'officer' && !e.isCourier).length;
    const aliveGrenadiers = this.enemies.filter((e) => e.alive && e.kind === 'grenadier').length;
    const aliveGunners = this.enemies.filter((e) => e.alive && e.kind === 'gunner').length;

    const breachTargetX = (this.currentLevel.defenseLineX ?? 136) - 44;
    const rallyPoint: Vec2 = this.isDefenseLevel()
      ? { x: breachTargetX, y: pending.gate.y }
      : this.lastExplosionPos
        ? { x: this.lastExplosionPos.x, y: this.lastExplosionPos.y }
        : { x: this.player.x, y: this.player.y };

    // Wave-scaled class composition for Level 5 Roadblock Defense (Wave 3 adds heavier grenadier pressure!)
    const ratios = this.isDefenseLevel()
      ? wave === 1
        ? { officer: 0, grenadier: 0.35, gunner: 0, maxOfficers: 0, maxGrenadiers: 2, maxGunners: 0 }
        : wave === 2
          ? { officer: 0, grenadier: 0.3, gunner: 0.34, maxOfficers: 0, maxGrenadiers: 3, maxGunners: 2 }
          : { officer: 0.16, grenadier: 0.44, gunner: 0.22, maxOfficers: 2, maxGrenadiers: 4, maxGunners: 3 }
      : rCfg.ratios;

    const { officer, grenadier, gunner, maxOfficers, maxGrenadiers, maxGunners } = ratios;

    for (let i = 0; i < spawnCount; i++) {
      // Pick varied enemy class according to level/wave ratio config
      let kind: EnemyKind = 'infantry';
      const roll = Math.random();
      if (i === 0 && roll < officer && aliveOfficers < maxOfficers) {
        kind = 'officer';
      } else if (roll < officer + grenadier && aliveGrenadiers < maxGrenadiers) {
        kind = 'grenadier';
      } else if (roll < officer + grenadier + gunner && aliveGunners < maxGunners) {
        kind = 'gunner';
      }

      const offset = (i - (spawnCount - 1) / 2) * 34;
      const sx =
        pending.gate.edge === 'east'
          ? this.worldWidth - 24
          : pending.gate.edge === 'west'
            ? 24
            : clamp(pending.gate.x + offset, 60, this.worldWidth - 60);
      const sy =
        pending.gate.edge === 'south'
          ? this.worldHeight - 24
          : pending.gate.edge === 'north'
            ? 24
            : clamp(pending.gate.y + offset, 60, this.worldHeight - 60);

      const state: 'patrol' | 'alert' = this.alertStatus === 'ALERT' ? 'alert' : 'patrol';
      const targetPos: Vec2 = this.isDefenseLevel()
        ? {
            x: breachTargetX,
            y:
              pending.gate.edge === 'north'
                ? clamp(235 + (Math.random() - 0.5) * 90, 170, 320)
                : clamp(sy + (Math.random() - 0.5) * 60, 180, 620),
          }
        : rallyPoint;
      const entryAngle = Math.atan2(targetPos.y - sy, targetPos.x - sx);

      const unit = buildEnemyUnit(
        `reinf_${this.nextReinforcementId++}`,
        kind,
        [
          { x: sx, y: sy },
          {
            x: clamp(targetPos.x + (Math.random() - 0.5) * 40, 60, this.worldWidth - 60),
            y: clamp(targetPos.y + (Math.random() - 0.5) * 50, 90, this.worldHeight - 90),
          },
        ],
        state,
        entryAngle,
        state === 'alert' ? targetPos : null
      );
      if (this.isDefenseLevel()) {
        // Wave-tuned slight speed scaling so Wave 3 feels intense yet readable
        unit.speed *= wave === 3 ? 1.08 : 0.96;
      }
      this.enemies.push(unit);
    }

    // Level 5 Wave 2+: whenever an east highway wave arrives, add 1 northern flanker for dual-lane pressure!
    if (
      this.isDefenseLevel() &&
      wave >= 2 &&
      pending.gate.edge === 'east' &&
      this.getAliveEnemyCount() < effectiveMaxAlive &&
      Math.random() < 0.55
    ) {
      const northGate = rCfg.gates.find((g) => g.edge === 'north');
      if (northGate) {
        const flankKind: EnemyKind = wave === 3 && Math.random() < 0.45 ? 'grenadier' : 'infantry';
        const flankTarget: Vec2 = { x: breachTargetX, y: 245 + Math.random() * 80 };
        const flankUnit = buildEnemyUnit(
          `reinf_${this.nextReinforcementId++}`,
          flankKind,
          [
            { x: northGate.x, y: 24 },
            flankTarget,
          ],
          'alert',
          Math.atan2(flankTarget.y - 24, flankTarget.x - northGate.x),
          flankTarget
        );
        flankUnit.speed *= wave === 3 ? 1.08 : 1.0;
        this.enemies.push(flankUnit);
      }
    }

    // Override next interval in defense mode by wave intensity
    if (this.isDefenseLevel()) {
      this.reinforcementTimer =
        wave === 1
          ? 4.2 + Math.random() * 1.6
          : wave === 2
            ? 3.6 + Math.random() * 1.5
            : 3.0 + Math.random() * 1.3;
    }
  }


  private updatePlayer(dt: number, solidColliders: Rect[], _visionBlockers: Rect[]): void {
    const p = this.player;

    if (p.fireCooldown > 0) p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    if (this.dryClickCooldown > 0) this.dryClickCooldown = Math.max(0, this.dryClickCooldown - dt);
    if (p.rapidFireTimer > 0) p.rapidFireTimer = Math.max(0, p.rapidFireTimer - dt);
    if (p.muzzleFlash > 0) p.muzzleFlash = Math.max(0, p.muzzleFlash - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.rollReadyFlash > 0) p.rollReadyFlash = Math.max(0, p.rollReadyFlash - dt);
    if (p.rollCooldown > 0) {
      const cdRate = p.rapidFireTimer > 0 ? 1.25 : 1.0;
      p.rollCooldown = Math.max(0, p.rollCooldown - dt * cdRate);
      if (p.rollCooldown === 0) {
        p.rollReadyFlash = 0.28;
      }
    }
    if (p.meleeFlash > 0) p.meleeFlash = Math.max(0, p.meleeFlash - dt);
    if (p.waterNoiseTimer > 0) p.waterNoiseTimer = Math.max(0, p.waterNoiseTimer - dt);

    // Active magazine reload progression
    if (p.reloadTimer > 0) {
      const reloadRate = p.rapidFireTimer > 0 ? 1.25 : 1.0;
      p.reloadTimer = Math.max(0, p.reloadTimer - dt * reloadRate);
      if (p.reloadTimer === 0) {
        const needed = Math.min(p.magSize - p.magAmmo, p.ammoReserve);
        if (needed > 0) {
          p.magAmmo += needed;
          p.ammoReserve -= needed;
        }
        soundEngine.playReloadComplete();
        this.spawnFloatingText(p.x, p.y - 26, `换弹完成 (${p.magAmmo}/${p.ammoReserve})`, '#e2e8f0');
        this.pushHud(true);
      }
    }

    // Update roll afterimages
    for (let i = p.afterimages.length - 1; i >= 0; i--) {
      p.afterimages[i].alpha -= dt * 4.5;
      if (p.afterimages[i].alpha <= 0) {
        p.afterimages.splice(i, 1);
      }
    }

    // Aim toward cursor
    p.angle = Math.atan2(this.input.mouseY - p.y, this.input.mouseX - p.x);

    // Movement vector
    let mx = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    let my = (this.input.down ? 1 : 0) - (this.input.up ? 1 : 0);
    const mLen = Math.hypot(mx, my);
    if (mLen > 0) {
      mx /= mLen;
      my /= mLen;
    }

    const currentlyInWater = this.waterZones.some((wz) => pointInRect(p.x, p.y, wz));

    // Trigger tactical roll on Shift
    if (this.input.shiftJustPressed && !p.rolling && p.rollCooldown <= 0) {
      p.rolling = true;
      p.rollTimer = ROLL_DURATION;
      p.rollCooldown = ROLL_COOLDOWN;
      p.invulnTimer = Math.max(p.invulnTimer, ROLL_DURATION + 0.08);
      if (mLen > 0) {
        p.rollDir = { x: mx, y: my };
      } else {
        p.rollDir = { x: Math.cos(p.angle), y: Math.sin(p.angle) };
      }

      if (currentlyInWater) {
        // Rolling inside shallow river splashes loudly and draws nearby sentries' hearing!
        soundEngine.playWaterSplash();
        p.waterNoiseTimer = 1.65;
        this.spawnWaterSplash(p.x, p.y, true);
        this.spawnFloatingText(p.x, p.y - 26, '浅滩翻滚水花太大！上岸再翻滚', '#bae6fd');
        for (const e of this.enemies) {
          if (e.alive && e.state === 'patrol' && dist(p.x, p.y, e.x, e.y) <= WATER_SPLASH_HEAR_RANGE) {
            e.lookAtTarget = { x: p.x, y: p.y };
            e.lookAtTimer = 2.6;
            e.suspicion = Math.max(e.suspicion, 0.36);
            if (!e.suspicionSoundPlayed) {
              e.suspicionSoundPlayed = true;
              soundEngine.playSuspicionCue();
            }
          }
        }
      } else {
        soundEngine.playRoll();
        this.spawnDustPuff(p.x, p.y, 7, '#94a3b8');
      }
    }

    if (p.rolling) {
      p.rollTimer -= dt;
      const rollSpeed = currentlyInWater ? 315 : 415;
      p.x += p.rollDir.x * rollSpeed * dt;
      p.y += p.rollDir.y * rollSpeed * dt;

      if (Math.random() < 0.6) {
        p.afterimages.push({ x: p.x, y: p.y, angle: p.angle, alpha: 0.55 });
      }
      if (p.rollTimer <= 0) {
        p.rolling = false;
        if (currentlyInWater) {
          this.spawnWaterSplash(p.x, p.y, false);
        } else {
          this.spawnDustPuff(p.x, p.y, 5, '#64748b');
        }
      }
    } else if (mLen > 0) {
      // Slower while planting/marking, slightly slower (~0.78x) while reloading, 65% speed while wading in river!
      let moveScale = p.plantingAircraftId || p.markingReconId ? 0.35 : 1.0;
      if (p.reloadTimer > 0) {
        moveScale *= 0.78;
      }
      if (currentlyInWater) {
        moveScale *= WATER_SPEED_MULT;
      }
      p.x += mx * p.speed * moveScale * dt;
      p.y += my * p.speed * moveScale * dt;
      p.stepTimer += dt * (currentlyInWater ? 6.5 : 10);
    }

    // Resolve collisions against world bounds, solid obstacles, aircraft, and intact barrels
    p.x = clamp(p.x, 18, this.worldWidth - 18);
    p.y = clamp(p.y, 18, this.worldHeight - 18);

    const pos: Vec2 = { x: p.x, y: p.y };
    for (const r of solidColliders) {
      resolveCircleRect(pos, p.radius, r);
    }
    for (const b of this.barrels) {
      if (b.state !== 'exploded') {
        const d = dist(pos.x, pos.y, b.x, b.y);
        const minDist = p.radius + b.radius;
        if (d < minDist && d > 0.001) {
          const push = minDist - d;
          pos.x += ((pos.x - b.x) / d) * push;
          pos.y += ((pos.y - b.y) / d) * push;
        }
      }
    }
    p.x = clamp(pos.x, 18, this.worldWidth - 18);
    p.y = clamp(pos.y, 18, this.worldHeight - 18);

    // Check Hutuo River shallow water wading ripples & first-entry radio caption
    const nowInWater = this.waterZones.some((wz) => pointInRect(p.x, p.y, wz));
    p.inWater = nowInWater;
    if (nowInWater && !this.enteredWaterRadioPlayed) {
      this.enteredWaterRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.enterWater, '营部电台', 3.4);
    }
    if (nowInWater && !p.rolling) {
      if (mLen > 0) {
        if (this.waterRippleTimer <= 0) {
          this.waterRippleTimer = WATER_RIPPLE_INTERVAL;
          this.spawnWaterSplash(p.x, p.y, false);
          soundEngine.playWaterStep();
        }
      } else if (this.waterRippleTimer <= 0) {
        this.waterRippleTimer = 1.15;
        this.waves.push({
          x: p.x,
          y: p.y + 4,
          radius: 4,
          maxRadius: 17,
          life: 0.6,
          maxLife: 0.6,
          color: '#dbeafe',
          lineWidth: 1.4,
        });
      }
    }

    // Check Sorghum / Reed bed stealth concealment & moving rustle particles
    const nowInSorghum = this.sorghumPatches.some((sg) => pointInRect(p.x, p.y, sg));
    p.inSorghum = nowInSorghum;
    if (nowInSorghum && !this.enteredSorghumRadioPlayed) {
      this.enteredSorghumRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.enterSorghum, '营部电台', 3.2);
    }
    if (nowInSorghum && (mLen > 0 || p.rolling)) {
      if (this.sorghumRustleTimer <= 0) {
        this.sorghumRustleTimer = p.rolling ? 0.045 : 0.095;
        const leafColors =
          this.currentLevel.terrainStyle === 'river_crossing'
            ? ['#48664e', '#6a8a68', '#8fa87a', '#b6c79f']
            : ['#6b8f55', '#a8bf6e', '#4d6b47', '#c5d687'];
        const count = p.rolling ? 4 : 2;
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 18 + Math.random() * 34;
          this.particles.push({
            x: p.x + (Math.random() - 0.5) * 14,
            y: p.y + (Math.random() - 0.5) * 14,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd - 6,
            size: 2 + Math.random() * 2,
            color: leafColors[Math.floor(Math.random() * leafColors.length)],
            alpha: 0.85,
            life: 0.28 + Math.random() * 0.18,
            maxLife: 0.46,
            drag: 0.88,
          });
        }
      }
      if (this.sorghumSfxTimer <= 0) {
        this.sorghumSfxTimer = 0.28;
        soundEngine.playGrassRustle();
      }
    }

    const combatMode =
      this.currentLevel.combatMode ??
      (this.currentLevel.allowShooting === false ? 'recon_only' : 'firearm');

    // Manual reload with R key on firearm chapters (Levels 3-6)
    if (
      this.input.reloadJustPressed &&
      combatMode === 'firearm' &&
      !p.rolling &&
      p.reloadTimer <= 0 &&
      p.magAmmo < p.magSize
    ) {
      if (p.ammoReserve > 0) {
        this.startPlayerReload();
      } else if (this.dryClickCooldown <= 0) {
        this.dryClickCooldown = 0.5;
        soundEngine.playDryClick();
        this.spawnFloatingText(p.x, p.y - 26, '无备用弹药！搜寻弹药箱或军官补给', '#fca5a5');
      }
    }

    // Right-click or G/Q: throw scarce player hand grenade on Levels 3-6!
    if (this.input.grenadeJustPressed && !p.rolling && p.maxGrenades > 0) {
      if (p.grenadesLeft > 0) {
        this.throwPlayerGrenade();
      } else if (this.noShootWarnCooldown <= 0) {
        this.noShootWarnCooldown = 0.85;
        soundEngine.playNoShootTick();
        this.spawnFloatingText(
          p.x,
          p.y - 26,
          this.ammoDepot
            ? '手榴弹已耗尽！靠近弹药补给箱补充'
            : '手榴弹已耗尽！击杀军官或拾取弹药箱补充',
          '#fde047'
        );
      }
    }

    // Left mouse click: firearm (Levels 3-6), close-range blade defense (Level 2), or no-shoot recon warning (Level 1)
    if (this.input.mouseDown && !p.rolling && p.fireCooldown <= 0) {
      if (combatMode === 'stealth_blade') {
        this.performMeleeDefenseSlash();
      } else if (combatMode === 'recon_only') {
        if (this.noShootWarnCooldown <= 0) {
          this.noShootWarnCooldown = 0.9;
          soundEngine.playNoShootTick();
          this.spawnFloatingText(p.x, p.y - 26, '侦察任务：严禁鸣枪暴露！', '#fde047');
        }
      } else {
        this.firePlayerWeapon();
      }
    }
  }

  private startPlayerReload(): void {
    const p = this.player;
    if (p.reloadTimer > 0 || p.magAmmo >= p.magSize || p.ammoReserve <= 0) return;
    p.reloadTimer = p.reloadDuration;
    soundEngine.playReloadStart();
    this.pushHud(true);
  }

  private throwPlayerGrenade(): void {
    const p = this.player;
    p.grenadesLeft = Math.max(0, p.grenadesLeft - 1);
    const maxThrowDist = 360;
    const dx = this.input.mouseX - p.x;
    const dy = this.input.mouseY - p.y;
    const rawDist = Math.hypot(dx, dy);
    const clampedDist = Math.min(rawDist, maxThrowDist);
    const ang = rawDist > 1 ? Math.atan2(dy, dx) : p.angle;
    const targetX = clamp(p.x + Math.cos(ang) * clampedDist, 26, this.worldWidth - 26);
    const targetY = clamp(p.y + Math.sin(ang) * clampedDist, 26, this.worldHeight - 26);

    this.grenades.push({
      id: this.nextGrenadeId++,
      startX: p.x,
      startY: p.y,
      targetX,
      targetY,
      x: p.x,
      y: p.y,
      height: 0,
      flightTime: 0,
      flightDuration: 0.36,
      fuseTimer: 0.72,
      maxFuse: 0.72,
      blastRadius: 98,
      fromPlayer: true,
    });
    soundEngine.playGrenadeThrow();
    this.spawnFloatingText(p.x, p.y - 24, `投掷手榴弹！(余 ${p.grenadesLeft})`, '#fde047');
    this.pushHud(true);
  }

  private spawnWaterSplash(x: number, y: number, heavy: boolean): void {
    this.waves.push({
      x,
      y: y + 4,
      radius: heavy ? 8 : 5,
      maxRadius: heavy ? 68 : 25,
      life: heavy ? 0.65 : 0.48,
      maxLife: heavy ? 0.65 : 0.48,
      color: heavy ? '#ffffff' : '#e0f2fe',
      lineWidth: heavy ? 3.0 : 1.7,
    });
    if (heavy) {
      this.waves.push({
        x,
        y: y + 4,
        radius: 4,
        maxRadius: 42,
        life: 0.45,
        maxLife: 0.45,
        color: '#bae6fd',
        lineWidth: 2.0,
      });
    }
    const dropCount = heavy ? 14 : 4;
    for (let i = 0; i < dropCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (heavy ? 52 : 22) + Math.random() * (heavy ? 74 : 26);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (heavy ? 18 : 6),
        size: heavy ? 2.5 + Math.random() * 2 : 2,
        color: i % 2 === 0 ? '#f0f9ff' : '#93c5fd',
        alpha: 0.9,
        life: (heavy ? 0.28 : 0.2) + Math.random() * 0.16,
        maxLife: 0.44,
        drag: 0.88,
        gravity: 65,
      });
    }
  }

  private performMeleeDefenseSlash(): void {
    const p = this.player;
    let bestTarget: Enemy | null = null;
    let bestDist = MELEE_DEFENSE_RANGE;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d > bestDist) continue;
      const aToE = Math.atan2(e.y - p.y, e.x - p.x);
      if (d <= 36 || Math.abs(angleDiff(p.angle, aToE)) <= 1.2) {
        bestDist = d;
        bestTarget = e;
      }
    }

    if (bestTarget) {
      const slashAngle = Math.atan2(bestTarget.y - p.y, bestTarget.x - p.x);
      p.fireCooldown = 0.34;
      p.meleeFlash = 0.16;
      p.meleeAngle = slashAngle;
      soundEngine.playBladeSlash();
      this.damageEnemy(bestTarget, 1, slashAngle);
      this.spawnImpactSparks(bestTarget.x, bestTarget.y, '#e0f2fe', 7);
      this.spawnBloodMist(bestTarget.x, bestTarget.y, slashAngle, 7);
      if (bestTarget.alive && bestTarget.state === 'patrol') {
        bestTarget.angle = Math.atan2(p.y - bestTarget.y, p.x - bestTarget.x);
        bestTarget.suspicion = Math.max(bestTarget.suspicion, 0.72);
      }
    } else if (this.noShootWarnCooldown <= 0) {
      this.noShootWarnCooldown = 1.0;
      p.fireCooldown = 0.24;
      soundEngine.playNoShootTick();
      this.spawnFloatingText(p.x, p.y - 26, '渡河摸哨严禁鸣枪！绕后按 E 无声暗杀', '#fde047');
    }
  }

  private updateDogPost(dt: number): void {
    const dog = this.dogPost;
    if (!dog) return;
    if (dog.barkCooldown > 0) dog.barkCooldown = Math.max(0, dog.barkCooldown - dt);
    if (dog.barkAnimTimer > 0) dog.barkAnimTimer = Math.max(0, dog.barkAnimTimer - dt);

    const p = this.player;
    const d = dist(p.x, p.y, dog.x, dog.y);
    const moving = this.input.up || this.input.down || this.input.left || this.input.right;
    const movingFast = p.rolling || (moving && !p.inSorghum && !p.inWater);

    const triggered =
      dog.barkCooldown <= 0 &&
      (d <= dog.walkRadius || (movingFast && d <= dog.fastRadius));

    if (!triggered) return;

    dog.barkCooldown = 4.6;
    dog.barkAnimTimer = 1.25;
    soundEngine.playDogBark();

    // Expanding red acoustic warning rings around the tethered village dog
    this.waves.push({
      x: dog.x,
      y: dog.y,
      radius: 10,
      maxRadius: 108,
      life: 0.72,
      maxLife: 0.72,
      color: '#f87171',
      lineWidth: 2.8,
    });
    this.waves.push({
      x: dog.x,
      y: dog.y,
      radius: 6,
      maxRadius: 72,
      life: 0.52,
      maxLife: 0.52,
      color: '#fca5a5',
      lineWidth: 2.0,
    });
    this.spawnFloatingText(dog.x, dog.y - 24, '汪！汪！村犬吠叫！', '#f87171');

    // Village dog bark places ALL north-bank sentries into heightened 4s vigilance (widened FOV)
    // AND attracts the nearest 1 patrolling enemy sentry to look toward the dog!
    let nearestSentry: Enemy | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.vigilantTimer = Math.max(e.vigilantTimer, 4.0);
      if (e.state !== 'patrol') continue;
      const ed = dist(e.x, e.y, dog.x, dog.y);
      if (ed < bestD) {
        bestD = ed;
        nearestSentry = e;
      }
    }
    if (nearestSentry) {
      nearestSentry.lookAtTarget = { x: dog.x, y: dog.y };
      nearestSentry.lookAtTimer = 3.5;
      this.spawnFloatingText(nearestSentry.x, nearestSentry.y - 24, '？村犬狂吠！全岸警惕 4s', '#fde047');
    }

    if (!this.dogBarkRadioPlayed) {
      this.dogBarkRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.dogBarked, '营部电台', 3.4);
    }
  }

  private emitAcousticAlert(x: number, y: number, radius: number, alertNearestPatrol: boolean, reasonText?: string): void {
    // Expanding crimson sound wave rings around the noise source
    this.waves.push({
      x,
      y,
      radius: 10,
      maxRadius: Math.min(200, radius * 0.58),
      life: 0.56,
      maxLife: 0.56,
      color: '#ef4444',
      lineWidth: 2.6,
    });
    this.waves.push({
      x,
      y,
      radius: 6,
      maxRadius: Math.min(130, radius * 0.38),
      life: 0.42,
      maxLife: 0.42,
      color: '#fca5a5',
      lineWidth: 1.8,
    });

    let nearestPatrol: Enemy | null = null;
    let nearestDist = Infinity;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(e.x, e.y, x, y);
      if (d <= radius) {
        e.vigilantTimer = Math.max(e.vigilantTimer, 4.5);
        if (e.state === 'patrol') {
          e.lookAtTarget = { x, y };
          e.lookAtTimer = Math.max(e.lookAtTimer, 4.0);
          e.suspicion = Math.max(e.suspicion, 0.48);
          if (!e.suspicionSoundPlayed) {
            e.suspicionSoundPlayed = true;
            soundEngine.playSuspicionCue();
          }
          if (d < nearestDist) {
            nearestDist = d;
            nearestPatrol = e;
          }
        }
      }
    }

    if (alertNearestPatrol && nearestPatrol) {
      nearestPatrol.state = 'alert';
      nearestPatrol.suspicion = 1;
      nearestPatrol.alertPopTimer = 1.0;
      nearestPatrol.rallyTarget = { x, y };
      nearestPatrol.lastKnownPlayerPos = { x, y };
      if (this.currentLevel.localAlertChaseDuration) {
        nearestPatrol.chaseTimer = this.currentLevel.localAlertChaseDuration;
      }
      if (reasonText) {
        this.spawnFloatingText(nearestPatrol.x, nearestPatrol.y - 26, reasonText, '#fca5a5');
      }
    }
  }

  private firePlayerWeapon(): void {
    const p = this.player;
    // Cannot shoot while reloading
    if (p.reloadTimer > 0) return;

    // Empty magazine -> auto-reload if reserve exists, otherwise dry click
    if (p.magAmmo <= 0) {
      if (p.ammoReserve > 0) {
        this.startPlayerReload();
      } else if (this.dryClickCooldown <= 0) {
        this.dryClickCooldown = 0.45;
        soundEngine.playDryClick();
        this.spawnFloatingText(p.x, p.y - 26, '弹药耗尽！搜寻弹药箱或补给', '#fca5a5');
      }
      return;
    }

    p.magAmmo = Math.max(0, p.magAmmo - 1);
    const boosted = p.rapidFireTimer > 0;
    p.fireCooldown = boosted ? 0.145 : 0.24;
    p.muzzleFlash = 0.08;

    const muzzleDist = 17;
    const spread = (Math.random() - 0.5) * (boosted ? 0.032 : 0.045);
    const shotAngle = p.angle + spread;
    const sx = p.x + Math.cos(p.angle) * muzzleDist;
    const sy = p.y + Math.sin(p.angle) * muzzleDist;
    const speed = boosted ? 780 : 720;

    this.bullets.push({
      id: this.nextBulletId++,
      x: sx,
      y: sy,
      prevX: p.x,
      prevY: p.y,
      originX: sx,
      originY: sy,
      vx: Math.cos(shotAngle) * speed,
      vy: Math.sin(shotAngle) * speed,
      fromPlayer: true,
      weaponKind: 'player',
      damage: 1,
      life: 1.2,
    });

    // Eject persistent bouncing brass shell casing onto the airfield ground
    this.spawnShellCasing(p.x + Math.cos(p.angle) * 5, p.y + Math.sin(p.angle) * 5, p.angle, true);

    // Non-assault chapters (Levels 1-3): gunshot emits visible red acoustic ring alerting nearby patrols!
    if (this.currentLevel.id <= 3) {
      this.emitAcousticAlert(p.x, p.y, GUNSHOT_ALERT_RADIUS, true, '！听到枪声！');
    }

    // Auto-reload immediately upon firing last round in magazine
    if (p.magAmmo === 0 && p.ammoReserve > 0) {
      this.startPlayerReload();
    } else {
      this.pushHud(true);
    }

    // Muzzle smoke sparks
    for (let i = 0; i < 5; i++) {
      const a = shotAngle + (Math.random() - 0.5) * 0.55;
      const spd = 70 + Math.random() * 110;
      this.particles.push({
        x: sx,
        y: sy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 2,
        color: i < 3 ? '#fde68a' : '#94a3b8',
        alpha: 0.95,
        life: 0.14 + Math.random() * 0.1,
        maxLife: 0.24,
        drag: 0.86,
      });
    }

    this.addShake(3.6);
    soundEngine.playPlayerShot();

    // Firing normally breaks stealth, EXCEPT during an active "?" suspicion counter-kill window
    // so the player can shoot & eliminate a startled enemy before their "?" fills into "!"
    if (this.alertStatus === 'STEALTH') {
      const suspiciousEnemies = this.enemies.filter(
        (e) => e.alive && e.state === 'patrol' && e.suspicion > 0 && e.suspicion < 1
      );
      if (suspiciousEnemies.length > 0) {
        for (const se of suspiciousEnemies) {
          se.suspicion = Math.min(0.95, se.suspicion + 0.14);
        }
      } else {
        this.triggerAlarm('枪声暴露，警报已触发！');
      }
    }
  }

  private updateInteractions(dt: number): void {
    const p = this.player;

    // 1. Closest dropped Officer Intel Clue (pickup with E -> heals +1 HP & completes Decapitation challenge)
    let bestClue: IntelClue | null = null;
    let bestClueDist = CLUE_INTERACT_RANGE;
    for (const c of this.clues) {
      if (c.collected) continue;
      const d = dist(p.x, p.y, c.x, c.y);
      if (d <= bestClueDist) {
        bestClueDist = d;
        bestClue = c;
      }
    }
    this.clueCandidate = bestClue;

    if (this.input.eJustPressed && bestClue && !p.rolling) {
      this.collectIntelClue(bestClue);
      return;
    }

    // 2. Closest eligible enemy for silent backstab OR last-second "?" counter-kill takedown
    let bestEnemy: Enemy | null = null;
    let bestEnemyDist = TAKEDOWN_RANGE + 10;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      const isSuspiciousWindow =
        this.alertStatus === 'STEALTH' &&
        e.state === 'patrol' &&
        e.suspicion > 0 &&
        e.suspicion < 1;
      const maxRange = isSuspiciousWindow ? TAKEDOWN_RANGE + 10 : TAKEDOWN_RANGE;
      if (d <= maxRange && d < bestEnemyDist) {
        const angleEnemyToPlayer = Math.atan2(p.y - e.y, p.x - e.x);
        const relAngle = Math.abs(angleDiff(e.angle, angleEnemyToPlayer));
        if (isSuspiciousWindow || relAngle > 1.25) {
          bestEnemyDist = d;
          bestEnemy = e;
        }
      }
    }
    this.takedownCandidate = bestEnemy;

    if (this.input.eJustPressed && bestEnemy && !p.rolling) {
      this.executeSilentTakedown(bestEnemy);
      return;
    }

    // 2b. High-risk Optional Core Intel Box / Ferry Signal Flag / Dropped Courier Telegram / Final Film Reel (press E)
    const intelDist = distPointToRect(p.x, p.y, this.coreIntelBox);
    this.coreIntelCandidate =
      this.coreIntelDropped && !this.coreIntelBox.stolen && intelDist <= CORE_INTEL_INTERACT_RANGE;
    if (this.input.eJustPressed && this.coreIntelCandidate && !p.rolling) {
      this.stealCoreIntel();
      return;
    }

    // 2bb. Level 6 Wounded Ally Assist ("扶他一把" — temporary speed boost at slight stamina cost)
    const ally = this.woundedAlly;
    this.allyAssistCandidate = Boolean(
      ally &&
        ally.hp > 0 &&
        ally.boostCooldown <= 0 &&
        dist(p.x, p.y, ally.x, ally.y) <= ALLY_ASSIST_RANGE
    );
    if (this.input.eJustPressed && this.allyAssistCandidate && ally && !p.rolling) {
      ally.boostTimer = 4.0;
      ally.boostCooldown = 5.5;
      ally.crouching = false;
      p.rollCooldown = Math.max(p.rollCooldown, ROLL_COOLDOWN * 0.65);
      soundEngine.playAllyAssist();
      this.spawnImpactSparks(ally.x, ally.y, '#4ade80', 10);
      this.spawnFloatingText(ally.x, ally.y - 26, '扶稳跟紧！移速提升', '#4ade80');
      this.pushHud(true);
      return;
    }

    // 2c. River-Crossing Landing Signal Release (press E inside unlocked landing zone -> flashes green light twice!)
    this.extractionSignalCandidate =
      Boolean(this.currentLevel.requireExtractionSignal) &&
      this.isExtractionReady() &&
      !this.extractionSignalSent &&
      pointInRect(p.x, p.y, this.currentLevel.extractionZone);
    if (this.input.eJustPressed && this.extractionSignalCandidate && !p.rolling) {
      this.sendCrossingSignal();
      return;
    }

    // 3. Searchlight Power Generator sabotage (press E -> cuts searchlights!)
    if (this.generator && !this.generator.destroyed) {
      const genDist = distPointToRect(p.x, p.y, this.generator);
      this.generatorCandidate = genDist <= GENERATOR_INTERACT_RANGE;
      if (this.input.eJustPressed && this.generatorCandidate && !p.rolling) {
        this.sabotageGenerator();
        return;
      }
    } else {
      this.generatorCandidate = false;
    }

    // 3a. Level 3 Barbed-Wire Weak Node Cutting (Hold E for 1.2s -> opens breach gap!)
    let bestWire: WireBreachNode | null = null;
    let bestWireDist = WIRE_CUT_RANGE;
    for (const wb of this.wireBreaches) {
      if (wb.cut) continue;
      const d = distPointToRect(p.x, p.y, wb);
      if (d <= bestWireDist) {
        bestWireDist = d;
        bestWire = wb;
      }
    }
    this.wireCutCandidate = bestWire;

    for (const wb of this.wireBreaches) {
      if (wb.cut) continue;
      if (wb === bestWire && this.input.eHeld && !p.rolling) {
        wb.progress = Math.min(WIRE_CUT_DURATION, wb.progress + dt);
        this.wireSnipTickAccum += dt;
        if (this.wireSnipTickAccum >= 0.28) {
          this.wireSnipTickAccum = 0;
          soundEngine.playWireSnipTick();
          this.spawnImpactSparks(wb.x + wb.w / 2, wb.y + wb.h / 2, '#e2e8f0', 4);
        }
        if (wb.progress >= WIRE_CUT_DURATION) {
          wb.cut = true;
          this.wireSnipTickAccum = 0;
          const fenceObs = this.obstacles.find((o) => o.id === wb.obstacleId);
          if (fenceObs) {
            fenceObs.destroyed = true;
          }
          const cx = wb.x + wb.w / 2;
          const cy = wb.y + wb.h / 2;
          soundEngine.playWireSnipComplete();
          this.spawnImpactSparks(cx, cy, '#fef08a', 14);
          this.spawnImpactSparks(cx, cy, '#cbd5e1', 10);
          this.spawnFloatingText(cx, cy - 22, '铁丝网缺口已剪开！剪网声惊动了哨兵', '#4ade80');
          // Level 3: wire-cutting acoustic wave attracts nearest 1 patrol soldier to inspect!
          this.emitAcousticAlert(cx, cy, 320, true, '？铁丝网有异响！');
          if (!this.wireCutRadioPlayed) {
            this.wireCutRadioPlayed = true;
            this.showRadioLine(this.currentLevel.dialogue.keyNodes.wireCut, '营部电台', 3.4);
          }
          this.syncObjectives();
          this.pushHud(true);
        }
      } else if (wb.progress > 0) {
        wb.progress = Math.max(0, wb.progress - dt * 1.4);
      }
    }

    // 3aa. Level 3 Machine-Gun Bunker Flank/Rear Timed Satchel Planting (Press E -> 3s fuse!)
    let bestBunker: Bunker | null = null;
    let bestBunkerDist = BUNKER_PLANT_RANGE;
    let frontWarnBunker: Bunker | null = null;
    for (const bk of this.bunkers) {
      if (bk.state !== 'intact') continue;
      const d = distPointToRect(p.x, p.y, bk);
      if (d <= bestBunkerDist) {
        const bx = bk.x + bk.w / 2;
        const by = bk.y + bk.h / 2;
        const angFromBunker = Math.atan2(p.y - by, p.x - bx);
        const relFront = Math.abs(angleDiff(bk.faceAngle, angFromBunker));
        if (relFront >= 0.85) {
          if (p.explosivesLeft > 0) {
            bestBunkerDist = d;
            bestBunker = bk;
          }
        } else {
          frontWarnBunker = bk;
        }
      }
    }
    this.bunkerPlantCandidate = bestBunker;
    this.bunkerFrontWarning = bestBunker ? null : frontWarnBunker;

    if (this.input.eJustPressed && !p.rolling) {
      if (bestBunker) {
        bestBunker.state = 'armed';
        bestBunker.fuseTimer = BUNKER_FUSE_DURATION;
        p.explosivesLeft = Math.max(0, p.explosivesLeft - 1);
        const bx = bestBunker.x + bestBunker.w / 2;
        const by = bestBunker.y + bestBunker.h / 2;
        soundEngine.playBombArmed();
        this.spawnImpactSparks(bx, by, '#fde047', 12);
        this.spawnFloatingText(bx, by - 32, '炸药已安放！3秒后起爆，快撤离！', '#fbbf24');
        if (!this.firstBunkerArmedRadioPlayed) {
          this.firstBunkerArmedRadioPlayed = true;
          this.showRadioLine(this.currentLevel.dialogue.keyNodes.firstBunkerArmed, '营部电台', 3.4);
        }
        this.pushHud(true);
        return;
      } else if (frontWarnBunker) {
        const bx = frontWarnBunker.x + frontWarnBunker.w / 2;
        const by = frontWarnBunker.y + frontWarnBunker.h / 2;
        this.spawnFloatingText(bx, by - 28, '避开正面枪口，绕到侧后方按 E 装药！', '#fca5a5');
        return;
      }
    }

    // 3b. Recon Point Photography / Blueprint Marking (Hold E for 1.2s in Recon chapters)
    let bestRecon: ReconPoint | null = null;
    let bestReconDist = RECON_INTERACT_RANGE;
    for (const rp of this.reconPoints) {
      if (rp.marked) continue;
      const d = dist(p.x, p.y, rp.x, rp.y);
      if (d <= bestReconDist) {
        bestReconDist = d;
        bestRecon = rp;
      }
    }
    this.reconCandidate = bestRecon;

    const reconDur = this.currentLevel.reconDuration ?? RECON_DEFAULT_DURATION;
    p.markingReconId = null;
    for (const rp of this.reconPoints) {
      if (rp.marked) continue;
      if (rp === bestRecon && this.input.eHeld && !p.rolling) {
        p.markingReconId = rp.id;
        rp.progress = Math.min(reconDur, rp.progress + dt);
        this.plantTickAccum += dt;
        if (this.plantTickAccum >= 0.24) {
          this.plantTickAccum = 0;
          soundEngine.playPlantTick(rp.progress / reconDur);
        }
        if (rp.progress >= reconDur) {
          rp.marked = true;
          p.markingReconId = null;
          this.plantTickAccum = 0;
          soundEngine.playShutterComplete();
          this.spawnImpactSparks(rp.x, rp.y, '#fef08a', 14);
          this.spawnImpactSparks(rp.x, rp.y, '#4ade80', 8);

          const markedCount = this.reconPoints.filter((pt) => pt.marked).length;
          const totalCount = this.reconPoints.length;
          this.spawnFloatingText(
            rp.x,
            rp.y - 26,
            `图纸标记完成：${rp.label} (${markedCount}/${totalCount})`,
            '#4ade80'
          );

          if (markedCount >= totalCount && !this.allReconRadioPlayed) {
            this.allReconRadioPlayed = true;
            this.firstReconRadioPlayed = true;
            this.showRadioLine(this.currentLevel.dialogue.keyNodes.allReconMarked, '营部电台', 3.4);
          } else if (markedCount === 1 && !this.firstReconRadioPlayed) {
            this.firstReconRadioPlayed = true;
            this.showRadioLine(this.currentLevel.dialogue.keyNodes.firstReconMarked, '营部电台', 3.4);
          }

          this.syncObjectives();
          this.pushHud(true);
        }
      } else if (rp.progress > 0) {
        rp.progress = Math.max(0, rp.progress - dt * 1.4);
      }
    }

    // 4. Closest intact aircraft for planting explosives (Hold E for 1.5s)
    let bestPlane: Aircraft | null = null;
    let bestPlaneDist = PLANT_RANGE;
    if (p.explosivesLeft > 0) {
      for (const a of this.aircraft) {
        if (a.state !== 'intact') continue;
        const d = distPointToRect(p.x, p.y, a.hitBox);
        if (d <= bestPlaneDist) {
          bestPlaneDist = d;
          bestPlane = a;
        }
      }
    }
    this.plantCandidate = bestPlane;

    // 5. Closest intact red oil barrel (press E to light a 1.15s quick fuse so player can roll back!)
    let bestBarrel: Barrel | null = null;
    let bestBarrelDist = BARREL_INTERACT_RANGE;
    if (!bestPlane) {
      for (const b of this.barrels) {
        if (b.state !== 'intact') continue;
        const d = dist(p.x, p.y, b.x, b.y);
        if (d <= bestBarrelDist) {
          bestBarrelDist = d;
          bestBarrel = b;
        }
      }
    }
    this.barrelCandidate = bestBarrel;

    if (this.input.eJustPressed && bestBarrel && !p.rolling) {
      this.igniteBarrel(bestBarrel, 1.15, 1);
      soundEngine.playFuseLight();
      this.spawnImpactSparks(bestBarrel.x, bestBarrel.y - 6, '#fde047', 10);
      this.spawnFloatingText(bestBarrel.x, bestBarrel.y - 24, '引信已点燃！快撤离！', '#fde047');
      return;
    }

    p.plantingAircraftId = null;
    for (const a of this.aircraft) {
      if (a.state !== 'intact') continue;
      if (a === bestPlane && this.input.eHeld && !p.rolling) {
        p.plantingAircraftId = a.id;
        a.plantProgress = Math.min(PLANT_DURATION, a.plantProgress + dt);
        this.plantTickAccum += dt;
        if (this.plantTickAccum >= 0.25) {
          this.plantTickAccum = 0;
          soundEngine.playPlantTick(a.plantProgress / PLANT_DURATION);
        }

        if (a.plantProgress >= PLANT_DURATION) {
          // Check Side Challenge #1: Ghost Action (planted bomb while undetected or before cutting power)
          if (
            !this.ghostChallengeCompleted &&
            (this.alertStatus === 'STEALTH' || !(this.generator?.destroyed ?? false))
          ) {
            this.ghostChallengeCompleted = true;
            this.spawnFloatingText(a.x, a.y - 56, '★ 幽灵行动达成！', '#38bdf8');
          }

          a.state = 'armed';
          a.fuseTimer = 1.65;
          p.explosivesLeft = Math.max(0, p.explosivesLeft - 1);
          p.plantingAircraftId = null;
          this.plantTickAccum = 0;
          soundEngine.playBombArmed();
          this.spawnFloatingText(a.x, a.y - 36, '炸药已安放！滴滴滴倒计时！', '#fbbf24');
          this.triggerAlarm('炸药安放完成，警报拉响！');
          this.pushHud(true);
        }
      } else if (a.plantProgress > 0) {
        a.plantProgress = Math.max(0, a.plantProgress - dt * 1.4);
      }
    }
  }

  private sabotageGenerator(): void {
    if (!this.generator) return;
    this.generator.destroyed = true;
    this.powerOutageTimer = this.currentLevel.powerOutageDuration;
    this.powerFlickerTimer = 0.65;
    this.searchlightExposure = 0;
    this.searchlightRedEdge = 0;

    const gx = this.generator.x + this.generator.w / 2;
    const gy = this.generator.y + this.generator.h / 2;
    soundEngine.playPowerCut();
    this.addShake(5.5);
    this.spawnImpactSparks(gx, gy, '#38bdf8', 18);
    this.spawnImpactSparks(gx, gy, '#fef08a', 12);
    this.spawnDustPuff(gx, gy, 8, '#cbd5e1');
    const powerMsg =
      this.currentLevel.powerOutageDuration >= 9000
        ? '电源切断！外围探照灯已熄灭！'
        : `电源切断！探照灯熄灭 ${Math.round(this.powerOutageTimer)} 秒！`;
    this.spawnFloatingText(gx, gy - 20, powerMsg, '#38bdf8');
    // Level 4: cutting generator power sends nearby enemies rushing quickly to inspect the generator!
    if (this.currentLevel.id === 4) {
      let alertedInspectors = 0;
      const nearby = this.enemies
        .filter((e) => e.alive && dist(e.x, e.y, gx, gy) <= 440)
        .sort((a, b) => dist(a.x, a.y, gx, gy) - dist(b.x, b.y, gx, gy));
      for (const e of nearby) {
        e.vigilantTimer = Math.max(e.vigilantTimer, 5.5);
        e.lookAtTarget = { x: gx, y: gy };
        e.lookAtTimer = 5.0;
        if (alertedInspectors < 2) {
          alertedInspectors++;
          e.state = 'alert';
          e.suspicion = 1;
          e.alertPopTimer = 1.0;
          e.rallyTarget = { x: gx, y: gy };
          this.spawnFloatingText(e.x, e.y - 26, '！发电机断电了！快去查看！', '#fbbf24');
        }
      }
    }
    this.showRadioLine(this.currentLevel.dialogue.keyNodes.powerCut);
    this.syncObjectives();
    this.pushHud(true);
  }

  private stealCoreIntel(): void {
    if (this.coreIntelBox.stolen) return;
    this.coreIntelBox.stolen = true;
    const cx = this.coreIntelBox.x + this.coreIntelBox.w / 2;
    const cy = this.coreIntelBox.y + this.coreIntelBox.h / 2;
    soundEngine.playIntelStolen();
    this.spawnImpactSparks(cx, cy, '#facc15', 16);
    this.spawnImpactSparks(cx, cy, '#fef08a', 10);
    this.intelBannerText = `${this.coreIntelBox.label}到手！评分大幅提升`;
    this.intelBannerTimer = 3.5;
    this.spawnFloatingText(cx, cy - 22, `${this.coreIntelBox.label}到手！+1500`, '#fde047');
    this.showRadioLine(this.currentLevel.dialogue.keyNodes.coreIntelStolen);
    this.syncObjectives();
    this.pushHud(true);
  }

  private sendCrossingSignal(): void {
    if (this.extractionSignalSent) return;
    this.extractionSignalSent = true;
    this.extractionSignalAnimTimer = 1.15;
    const z = this.currentLevel.extractionZone;
    const cx = z.x + z.w / 2;
    const cy = z.y + z.h / 2;
    soundEngine.playSignalFlash();
    this.waves.push({
      x: cx,
      y: cy,
      radius: 10,
      maxRadius: 96,
      life: 0.55,
      maxLife: 0.55,
      color: '#4ade80',
      lineWidth: 2.8,
    });
    this.spawnImpactSparks(cx, cy, '#86efac', 14);
    this.spawnFloatingText(cx, cy - 20, '绿光信号已发出！通路打开！', '#4ade80');
    this.showRadioLine(this.currentLevel.dialogue.keyNodes.crossingSignalSent, '营部电台', 3.4);
    this.syncObjectives();
    this.pushHud(true);
  }

  private dropOfficerClue(enemy: Enemy): void {
    const label = this.nextClueId % 2 === 1 ? '机场布防图' : '军官怀表';
    this.clues.push({
      id: `clue_${this.nextClueId++}`,
      x: enemy.x,
      y: enemy.y,
      label,
      collected: false,
      spawnTime: this.time,
    });
    this.spawnFloatingText(enemy.x, enemy.y - 34, `掉落【${label}】！按 E 拾取`, '#4ade80');
  }

  private collectIntelClue(clue: IntelClue): void {
    clue.collected = true;
    this.decapitationChallengeCompleted = true;

    const healed = this.player.hp < this.player.maxHp;
    if (healed) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
    }
    this.player.rollCooldown = 0;
    this.player.rollReadyFlash = 0.35;
    if (this.player.explosivesLeft < this.aircraft.length) {
      this.player.explosivesLeft = Math.min(this.aircraft.length, this.player.explosivesLeft + 1);
    }
    const firearmMode =
      (this.currentLevel.combatMode ??
        (this.currentLevel.allowShooting === false ? 'recon_only' : 'firearm')) === 'firearm';
    let gainedGrenade = false;
    if (firearmMode) {
      this.player.ammoReserve = Math.min(
        this.player.maxAmmoReserve,
        this.player.ammoReserve + 12
      );
      if (this.player.grenadesLeft < this.player.maxGrenades) {
        this.player.grenadesLeft++;
        gainedGrenade = true;
      }
    }

    soundEngine.playCluePickup();
    this.spawnImpactSparks(clue.x, clue.y, '#4ade80', 14);
    this.spawnFloatingText(
      clue.x,
      clue.y - 24,
      healed
        ? `★ 斩首行动达成！生命+1${gainedGrenade ? ' · 手榴弹+1' : ''}`
        : firearmMode
          ? `★ 斩首行动达成！备弹+12${gainedGrenade ? ' · 手榴弹+1' : ''}`
          : `★ 斩首行动达成！${clue.label} · 补给满载`,
      '#4ade80'
    );
    this.showRadioLine(this.currentLevel.dialogue.keyNodes.officerDown);
    this.syncObjectives();
    this.pushHud(true);
  }

  private executeSilentTakedown(enemy: Enemy): void {
    const p = this.player;
    const wasCounterKill =
      this.alertStatus === 'STEALTH' && enemy.suspicion > 0 && enemy.suspicion < 1;
    enemy.alive = false;
    enemy.assassinated = true;
    enemy.suspicion = 0;
    enemy.hp = 0;
    this.silentKills++;
    this.totalKills++;
    if (wasCounterKill) {
      this.counterKills++;
    }

    p.meleeFlash = 0.16;
    p.meleeAngle = Math.atan2(enemy.y - p.y, enemy.x - p.x);

    // Subtle lunge toward enemy
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 14) {
      p.x += (dx / d) * Math.min(14, d - 12);
      p.y += (dy / d) * Math.min(14, d - 12);
    }

    this.hitstopTimer = 0.032; // Crisp 32ms kill hitstop
    this.addShake(4.2);
    soundEngine.playSilentKill();
    this.spawnBloodMist(enemy.x, enemy.y, p.meleeAngle, 8);
    this.spawnDustPuff(enemy.x, enemy.y, 8, '#cbd5e1');
    this.spawnFloatingText(
      enemy.x,
      enemy.y - 22,
      wasCounterKill ? '极限反杀！未触发警报' : '无声暗杀',
      wasCounterKill ? '#fde047' : '#93c5fd'
    );

    if (enemy.isCourier) {
      this.dropCourierTelegram(enemy);
    } else if (enemy.kind === 'officer') {
      this.dropOfficerClue(enemy);
    } else {
      this.maybeDropEnemyLoot(enemy);
    }

    if (
      this.currentLevel.dialogue.keyNodes.firstSentryDown &&
      !this.firstSentryRadioPlayed &&
      this.totalKills === 1
    ) {
      this.firstSentryRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.firstSentryDown, '营部电台', 3.4);
    }

    this.pushHud(true);
  }

  private maybeDropEnemyLoot(enemy: Enemy): void {
    // Tightened recovery: infantry & grenadiers mainly drop scarce ammo crates, with rare medkit drops
    if (enemy.kind !== 'infantry' && enemy.kind !== 'grenadier') return;
    if (Math.random() >= 0.28) return;

    const firearmEnabled =
      (this.currentLevel.combatMode ??
        (this.currentLevel.allowShooting === false ? 'recon_only' : 'firearm')) === 'firearm';
    const medkitChance = this.player.hp < this.player.maxHp ? 0.32 : 0.16;
    const kind: LootKind = !firearmEnabled
      ? 'medkit'
      : Math.random() < medkitChance
        ? 'medkit'
        : 'ammo';
    const lx = clamp(enemy.x + (Math.random() - 0.5) * 14, 24, this.worldWidth - 24);
    const ly = clamp(enemy.y + (Math.random() - 0.5) * 14, 24, this.worldHeight - 24);

    this.lootItems.push({
      id: `loot_${this.nextLootId++}`,
      kind,
      x: lx,
      y: ly,
      collected: false,
      spawnTime: this.time,
    });

    this.spawnFloatingText(
      lx,
      ly - 26,
      kind === 'medkit' ? '掉落【战地医疗包】' : '掉落【弹药补给包】',
      kind === 'medkit' ? '#fca5a5' : '#fde047'
    );
  }

  private updateLootPickups(): void {
    const p = this.player;
    const pickupDist = p.radius + 16;

    for (const item of this.lootItems) {
      if (item.collected) continue;
      if (dist(p.x, p.y, item.x, item.y) > pickupDist) continue;

      if (item.kind === 'medkit') {
        // Auto-pickup medkit when player is injured, OR bandage wounded ally if player is full HP!
        if (p.hp < p.maxHp) {
          item.collected = true;
          p.hp = Math.min(p.maxHp, p.hp + 1);
          soundEngine.playLootPickup('medkit');
          this.spawnImpactSparks(item.x, item.y, '#fca5a5', 10);
          this.spawnImpactSparks(item.x, item.y, '#ffffff', 6);
          this.spawnFloatingText(item.x, item.y - 22, '战地医疗包 · 生命 +1', '#4ade80');
          this.pushHud(true);
        } else if (this.woundedAlly && this.woundedAlly.hp > 0 && this.woundedAlly.hp < this.woundedAlly.maxHp) {
          item.collected = true;
          this.woundedAlly.hp = Math.min(this.woundedAlly.maxHp, this.woundedAlly.hp + 1);
          soundEngine.playLootPickup('medkit');
          this.spawnImpactSparks(this.woundedAlly.x, this.woundedAlly.y, '#4ade80', 12);
          this.spawnFloatingText(
            this.woundedAlly.x,
            this.woundedAlly.y - 24,
            `为${this.woundedAlly.name}包扎 +1 血`,
            '#4ade80'
          );
          this.pushHud(true);
        } else {
          continue;
        }
      } else {
        // Auto-pickup ammo box: replenishes reserve ammo (+10), scarce grenade (+1 if below cap), and rapid-fire boost!
        item.collected = true;
        p.ammoReserve = Math.min(p.maxAmmoReserve, p.ammoReserve + 10);
        let gainedGrenade = false;
        if (p.grenadesLeft < p.maxGrenades) {
          p.grenadesLeft++;
          gainedGrenade = true;
        }
        p.rapidFireTimer = RAPID_FIRE_DURATION;
        p.fireCooldown = 0;
        soundEngine.playLootPickup('ammo');
        this.spawnImpactSparks(item.x, item.y, '#fde047', 12);
        this.spawnFloatingText(
          item.x,
          item.y - 22,
          gainedGrenade ? '弹药箱 · 备弹+10 · 手榴弹+1!' : '弹药箱 · 备弹+10 · 射速提升!',
          '#fde047'
        );
        this.pushHud(true);
      }
    }
  }

  private updateSearchlights(dt: number, detectPlayer: boolean): void {
    // When generator power is cut, all searchlights stay completely dark & inactive for 15s!
    if (this.powerOutageTimer > 0) {
      this.searchlightExposure = 0;
      return;
    }

    const p = this.player;
    const visionBlockers = this.getVisionBlockers();
    let exposed = false;

    for (const sl of this.searchlights) {
      const speedMult = this.alertStatus === 'ALERT' ? 1.55 : 1.0;
      sl.phase += dt * sl.speed * speedMult;

      if (this.alertStatus === 'ALERT' && detectPlayer) {
        // Gently track toward player when alarm is active while keeping sweep motion
        const targetA = Math.atan2(p.y - sl.y, p.x - sl.x);
        const clampedTarget = clamp(
          targetA,
          sl.baseAngle - sl.sweepRange * 1.25,
          sl.baseAngle + sl.sweepRange * 1.25
        );
        sl.angle = lerpAngle(sl.angle, clampedTarget, dt * 0.9);
      } else {
        sl.angle = sl.baseAngle + Math.sin(sl.phase) * sl.sweepRange;
      }

      if (detectPlayer) {
        const d = dist(sl.x, sl.y, p.x, p.y);
        if (d < sl.range - 6) {
          const aToP = Math.atan2(p.y - sl.y, p.x - sl.x);
          if (Math.abs(angleDiff(sl.angle, aToP)) <= sl.fov * 0.46) {
            if (hasLineOfSight(sl.x, sl.y, p.x, p.y, visionBlockers)) {
              exposed = true;
            }
          }
        }
      }
    }

    if (exposed) {
      // Immediately tint screen edges red whenever caught inside searchlight cone
      this.searchlightRedEdge = Math.min(1.0, this.searchlightRedEdge + dt * 6.5);
      if (this.alertStatus === 'STEALTH') {
        const rate = p.rolling ? 1.1 : 6.2;
        this.searchlightExposure += dt * rate;
        if (this.searchlightExposure >= 1.0) {
          this.searchlightExposure = 0;
          const localChaseDur = this.currentLevel.localAlertChaseDuration;
          if (localChaseDur && localChaseDur > 0) {
            // River-crossing searchlight: puts north-bank sentries on local hunt & 4s vigilance!
            this.alertStatus = 'ALERT';
            this.alarmCount++;
            this.alarmFlash = 0.9;
            this.addShake(5.0);
            soundEngine.playOfficerWhistle();
            for (const e of this.enemies) {
              if (!e.alive) continue;
              e.vigilantTimer = Math.max(e.vigilantTimer, 4.0);
              if (dist(e.x, e.y, p.x, p.y) <= 460) {
                e.state = 'alert';
                e.suspicion = 1;
                e.chaseTimer = localChaseDur;
                e.lastKnownPlayerPos = { x: p.x, y: p.y };
                e.alertPopTimer = 1.0;
              }
            }
            this.spawnFloatingText(p.x, p.y - 28, '被河面探照灯扫到！快借河石与芦苇脱身！', '#f87171');
            this.pushHud(true);
          } else {
            this.triggerAlarm('被探照灯扫到！警报拉响！');
          }
        }
      }
    } else {
      this.searchlightExposure = Math.max(0, this.searchlightExposure - dt * 3.0);
    }
  }

  private updatePatrolsAmbient(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.kind === 'gunner') {
        e.scanPhase += dt * 0.8;
        e.angle = e.homeAngle + Math.sin(e.scanPhase) * 0.42;
      } else if (e.waypoints.length > 1) {
        const wp = e.waypoints[e.waypointIndex];
        const d = dist(e.x, e.y, wp.x, wp.y);
        if (d < 6) {
          e.waypointIndex = (e.waypointIndex + 1) % e.waypoints.length;
        } else {
          const targetA = Math.atan2(wp.y - e.y, wp.x - e.x);
          e.angle = lerpAngle(e.angle, targetA, dt * 4.5);
          e.x += Math.cos(targetA) * e.speed * 0.75 * dt;
          e.y += Math.sin(targetA) * e.speed * 0.75 * dt;
          e.stepTimer += dt * 7;
        }
      }
    }
  }

  private updateEnemies(dt: number, solidColliders: Rect[], visionBlockers: Rect[]): void {
    const p = this.player;
    const localChaseDur = this.currentLevel.localAlertChaseDuration;
    const isLocalChaseMode = localChaseDur !== undefined && localChaseDur > 0;

    for (const e of this.enemies) {
      if (!e.alive) continue;

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.muzzleFlash > 0) e.muzzleFlash = Math.max(0, e.muzzleFlash - dt);
      if (e.fireCooldown > 0) e.fireCooldown = Math.max(0, e.fireCooldown - dt);
      if (e.alertPopTimer > 0) e.alertPopTimer = Math.max(0, e.alertPopTimer - dt);
      if (e.whistleCooldown > 0) e.whistleCooldown = Math.max(0, e.whistleCooldown - dt);
      if (e.whistleRingTimer > 0) e.whistleRingTimer = Math.max(0, e.whistleRingTimer - dt);
      if (e.grenadeCooldown > 0) e.grenadeCooldown = Math.max(0, e.grenadeCooldown - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.vigilantTimer > 0) e.vigilantTimer = Math.max(0, e.vigilantTimer - dt);

      // Destroyed wooden roadblock bridge crater slows advancing enemy troops for 3 seconds!
      if (this.roadblockBridge && this.roadblockBridge.destroyed) {
        const br = this.roadblockBridge;
        if (
          pointInRect(e.x, e.y, {
            x: br.x - 16,
            y: br.y - 8,
            w: br.w + 32,
            h: br.h + 16,
          })
        ) {
          e.slowTimer = Math.max(e.slowTimer, br.craterSlowDuration);
        }
      }

      // Apply bullet hit knockback impulse (half-step recoil)
      if (Math.hypot(e.knockbackVx, e.knockbackVy) > 4) {
        const kbPos: Vec2 = {
          x: e.x + e.knockbackVx * dt,
          y: e.y + e.knockbackVy * dt,
        };
        for (const r of solidColliders) resolveCircleRect(kbPos, e.radius, r);
        e.x = clamp(kbPos.x, 20, this.worldWidth - 20);
        e.y = clamp(kbPos.y, 20, this.worldHeight - 20);
        const decay = Math.pow(0.76, dt * 60);
        e.knockbackVx *= decay;
        e.knockbackVy *= decay;
      } else {
        e.knockbackVx = 0;
        e.knockbackVy = 0;
      }

      const dToP = dist(e.x, e.y, p.x, p.y);
      const aToP = Math.atan2(p.y - e.y, p.x - e.x);

      // Sorghum concealment shrinks detection range, but enemies within ~1.5 body widths still spot player
      const effectivePatrolVision = p.inSorghum
        ? Math.min(e.visionRange, SORGHUM_DETECT_RANGE)
        : e.visionRange;
      const effectiveFov = e.vigilantTimer > 0 ? e.visionFov * 1.45 : e.visionFov;

      // Stealth vision cone check with overhead "?" -> "!" suspicion gauge (+28% faster fill!) & counter-kill window
      if (e.state === 'patrol' && (this.alertStatus === 'STEALTH' || isLocalChaseMode)) {
        const seesPlayer =
          dToP <= effectivePatrolVision &&
          Math.abs(angleDiff(e.angle, aToP)) <= effectiveFov * 0.5 &&
          hasLineOfSight(e.x, e.y, p.x, p.y, visionBlockers);

        if (seesPlayer) {
          // Level 1: being swept by a patrol flashlight interrupts & resets active recon marking!
          if (p.markingReconId && this.currentLevel.id === 1) {
            const activeRp = this.reconPoints.find((rp) => rp.id === p.markingReconId);
            if (activeRp && !activeRp.marked && activeRp.progress > 0) {
              activeRp.progress = 0;
              p.markingReconId = null;
              soundEngine.playNoShootTick();
              this.spawnFloatingText(p.x, p.y - 30, '被手电扫到！标绘进度中断！', '#f87171');
            }
          }

          const proximityFactor = 1 - clamp(dToP / Math.max(1, effectivePatrolVision), 0, 1);
          // Suspicion fill speed raised by +28% across all chapters
          const fillRate = 1.28 + proximityFactor * 1.45;
          e.suspicion = Math.min(1, e.suspicion + dt * fillRate);

          if (!e.suspicionSoundPlayed && e.suspicion >= 0.04) {
            e.suspicionSoundPlayed = true;
            soundEngine.playSuspicionCue();
          }

          if (e.suspicion >= 1) {
            e.suspicion = 1;
            e.state = 'alert';
            e.alertPopTimer = 1.25;
            soundEngine.playEnemySpotAlert();

            // Global companion backup: call 1 nearest patrol companion to converge on player's last spotted position!
            let backupBuddy: Enemy | null = null;
            let bestBuddyDist = 380;
            for (const ally of this.enemies) {
              if (ally === e || !ally.alive || ally.state !== 'patrol') continue;
              const bd = dist(e.x, e.y, ally.x, ally.y);
              if (bd <= bestBuddyDist) {
                bestBuddyDist = bd;
                backupBuddy = ally;
              }
            }
            if (backupBuddy) {
              backupBuddy.state = 'alert';
              backupBuddy.suspicion = 1;
              backupBuddy.alertPopTimer = 1.0;
              backupBuddy.vigilantTimer = Math.max(backupBuddy.vigilantTimer, 4.0);
              backupBuddy.rallyTarget = { x: p.x, y: p.y };
              backupBuddy.lastKnownPlayerPos = { x: p.x, y: p.y };
              if (isLocalChaseMode) {
                backupBuddy.chaseTimer = localChaseDur;
              }
              this.spawnFloatingText(backupBuddy.x, backupBuddy.y - 24, '！收到协防，正在包抄！', '#fb923c');
            }

            if (isLocalChaseMode) {
              // Level 1 local pursuit: enemy blows whistle and chases player for 5s; hides in sorghum to de-escalate
              e.chaseTimer = localChaseDur;
              e.lastKnownPlayerPos = { x: p.x, y: p.y };
              e.whistleRingTimer = 0.75;
              e.fireCooldown = Math.max(e.fireCooldown, 0.55);
              soundEngine.playOfficerWhistle();

              // Nearby sentries hearing the whistle join the 5s search toward player's last spotted position
              for (const ally of this.enemies) {
                if (ally !== e && ally.alive && dist(e.x, e.y, ally.x, ally.y) <= 260) {
                  ally.state = 'alert';
                  ally.suspicion = 1;
                  ally.chaseTimer = localChaseDur;
                  ally.lastKnownPlayerPos = { x: p.x, y: p.y };
                  ally.alertPopTimer = 1.0;
                  ally.fireCooldown = Math.max(ally.fireCooldown, 0.65);
                }
              }

              if (this.alertStatus === 'STEALTH') {
                this.alertStatus = 'ALERT';
                this.alarmCount++;
                this.alarmFlash = 0.85;
                this.addShake(4.8);
                this.spawnFloatingText(
                  p.x,
                  p.y - 28,
                  this.currentLevel.terrainStyle === 'river_crossing'
                    ? '被暗哨发现了！快躲进芦苇或近身反击！'
                    : '被发现了！哨兵鸣哨追击，快躲入高粱地！',
                  '#f87171'
                );
                this.pushHud(true);
              }
            } else {
              const roleName =
                e.kind === 'officer'
                  ? '敌军军官'
                  : e.kind === 'gunner'
                    ? '机枪手'
                    : e.kind === 'grenadier'
                      ? '投弹兵'
                      : '哨兵';
              this.triggerAlarm(`被${roleName}发现！警报拉响！`);
            }
          }
        } else if (e.suspicion > 0) {
          e.suspicion = Math.max(0, e.suspicion - dt * 0.55);
          if (e.suspicion === 0) {
            e.suspicionSoundPlayed = false;
          }
        }
      }

      if (e.state === 'patrol') {
        // Level 6 forward Japanese blockade defenders snap to combat once player/ally pushes within range
        if (this.isEscortLevel()) {
          const dToAlly = this.woundedAlly
            ? dist(e.x, e.y, this.woundedAlly.x, this.woundedAlly.y)
            : Infinity;
          if (Math.min(dToP, dToAlly) <= 420) {
            e.state = 'alert';
            e.suspicion = 1;
            e.alertPopTimer = 0.9;
            e.fireCooldown = Math.max(e.fireCooldown, 0.45);
          }
        }
      }

      if (e.state === 'patrol') {
        e.aimTimer = 0;
        if (e.suspicion > 0.02) {
          // Pause patrol and turn curiously toward player while "?" fills
          e.angle = lerpAngle(e.angle, aToP, dt * 4.5);
        } else if (e.lookAtTimer > 0 && e.lookAtTarget) {
          // Temporarily turn toward an acoustic distraction (e.g. village dog bark / water splash) for 3s
          e.lookAtTimer = Math.max(0, e.lookAtTimer - dt);
          const lookAngle = Math.atan2(e.lookAtTarget.y - e.y, e.lookAtTarget.x - e.x);
          e.angle = lerpAngle(e.angle, lookAngle, dt * 5.8);
          if (e.lookAtTimer <= 0) {
            e.lookAtTarget = null;
          }
        } else if (e.waypoints.length <= 1) {
          e.scanPhase += dt * 0.85;
          e.angle = e.homeAngle + Math.sin(e.scanPhase) * 0.44;
        } else {
          if (e.waitTimer > 0) {
            e.waitTimer -= dt;
            e.angle += Math.sin(this.time * 2.5 + e.scanPhase) * 0.4 * dt;
          } else {
            const wp = e.waypoints[e.waypointIndex];
            const dWp = dist(e.x, e.y, wp.x, wp.y);
            if (dWp < 8) {
              e.waypointIndex = (e.waypointIndex + 1) % e.waypoints.length;
              e.waitTimer = e.waitDuration;
            } else {
              const targetA = Math.atan2(wp.y - e.y, wp.x - e.x);
              e.angle = lerpAngle(e.angle, targetA, dt * 5.2);
              const pos: Vec2 = {
                x: e.x + Math.cos(targetA) * e.speed * dt,
                y: e.y + Math.sin(targetA) * e.speed * dt,
              };
              for (const r of solidColliders) resolveCircleRect(pos, e.radius, r);
              e.x = clamp(pos.x, 20, this.worldWidth - 20);
              e.y = clamp(pos.y, 20, this.worldHeight - 20);
              e.stepTimer += dt * 7;
            }
          }
        }
      } else {
        // ALERT / COMBAT AI — differentiated by enemy role!
        const alertSightRange = isLocalChaseMode
          ? p.inSorghum
            ? SORGHUM_DETECT_RANGE + 8
            : 340
          : 480;
        const canSeePlayer =
          dToP <= alertSightRange && hasLineOfSight(e.x, e.y, p.x, p.y, visionBlockers);

        if (isLocalChaseMode) {
          if (canSeePlayer) {
            e.chaseTimer = localChaseDur;
            e.lastKnownPlayerPos = { x: p.x, y: p.y };
          } else {
            e.chaseTimer = Math.max(0, e.chaseTimer - dt);
            if (e.chaseTimer <= 0) {
              // Lost player in sorghum / cover — de-escalate back to patrol
              e.state = 'patrol';
              e.suspicion = 0;
              e.suspicionSoundPlayed = false;
              e.aimTimer = 0;
              e.lastKnownPlayerPos = null;
              continue;
            }
          }
        }

        // Clear rallyTarget once near it or once spotting the player (except in Level 5 where enemies press west!)
        if (
          !this.isDefenseLevel() &&
          e.rallyTarget &&
          (canSeePlayer || dist(e.x, e.y, e.rallyTarget.x, e.rallyTarget.y) < 95)
        ) {
          e.rallyTarget = null;
        }

        const defenseLineX = this.currentLevel.defenseLineX ?? 136;
        const navTargetX = this.isDefenseLevel()
          ? defenseLineX - 48
          : isLocalChaseMode
            ? (e.lastKnownPlayerPos?.x ?? p.x)
            : e.rallyTarget
              ? e.rallyTarget.x
              : p.x;
        const navTargetY = this.isDefenseLevel()
          ? e.isCourier
            ? 150
            : e.rallyTarget
              ? e.rallyTarget.y
              : e.y
          : isLocalChaseMode
            ? (e.lastKnownPlayerPos?.y ?? p.y)
            : e.rallyTarget
              ? e.rallyTarget.y
              : p.y;
        const distToNav = dist(e.x, e.y, navTargetX, navTargetY);
        const navAngle = Math.atan2(navTargetY - e.y, navTargetX - e.x);

        const turnSpeed =
          e.kind === 'gunner' ? 3.5 : e.kind === 'officer' ? 6.8 : 5.4;

        // Infantry holds steady while in 0.4s red-line aiming phase
        const isInfantryAiming = e.kind === 'infantry' && e.aimTimer > 0;

        if (!isInfantryAiming) {
          if (isLocalChaseMode && !canSeePlayer && distToNav < 24) {
            // Reached last known position: sweep flashlight side-to-side searching
            e.angle += Math.sin(this.time * 4.5 + e.scanPhase) * 2.2 * dt;
          } else {
            e.angle = lerpAngle(e.angle, canSeePlayer ? aToP : navAngle, dt * turnSpeed);
          }
        }

        const preferredDist =
          e.kind === 'gunner'
            ? 250
            : e.kind === 'grenadier'
              ? 185
              : e.kind === 'officer'
                ? 135
                : 175;
        const shouldAdvance =
          !isInfantryAiming &&
          (this.isDefenseLevel()
            ? e.isCourier
              ? true
              : e.kind === 'gunner'
                ? !canSeePlayer || dToP > 235
                : true
            : isLocalChaseMode
              ? canSeePlayer
                ? dToP > preferredDist
                : distToNav >= 24
              : !canSeePlayer || dToP > preferredDist);

        if (shouldAdvance) {
          const chaseMult = this.isDefenseLevel()
            ? e.isCourier
              ? 1.15
              : e.kind === 'gunner'
                ? 1.05
                : e.kind === 'officer'
                  ? 1.25
                  : e.kind === 'grenadier'
                    ? 1.1
                    : 1.15
            : e.kind === 'gunner'
              ? 1.05
              : e.kind === 'officer'
                ? 1.48
                : e.kind === 'grenadier'
                  ? 1.32
                  : 1.42;
          const slowMult = e.slowTimer > 0 ? 0.52 : 1.0;
          const chaseSpeed = e.speed * chaseMult * slowMult;
          let moveAngle = navAngle;

          // Obstacle avoidance probe
          const lookDist = 30;
          const probeX = e.x + Math.cos(moveAngle) * lookDist;
          const probeY = e.y + Math.sin(moveAngle) * lookDist;
          if (!hasLineOfSight(e.x, e.y, probeX, probeY, solidColliders)) {
            const leftA = moveAngle - 0.95 * e.avoidDir;
            const rightA = moveAngle + 0.95 * e.avoidDir;
            if (
              hasLineOfSight(
                e.x,
                e.y,
                e.x + Math.cos(leftA) * lookDist,
                e.y + Math.sin(leftA) * lookDist,
                solidColliders
              )
            ) {
              moveAngle = leftA;
            } else if (
              hasLineOfSight(
                e.x,
                e.y,
                e.x + Math.cos(rightA) * lookDist,
                e.y + Math.sin(rightA) * lookDist,
                solidColliders
              )
            ) {
              moveAngle = rightA;
            } else {
              moveAngle = moveAngle + Math.PI * 0.55 * e.avoidDir;
              e.stuckTimer += dt;
              if (e.stuckTimer > 0.7) {
                e.avoidDir *= -1;
                e.stuckTimer = 0;
              }
            }
          } else {
            e.stuckTimer = Math.max(0, e.stuckTimer - dt);
          }

          const pos: Vec2 = {
            x: e.x + Math.cos(moveAngle) * chaseSpeed * dt,
            y: e.y + Math.sin(moveAngle) * chaseSpeed * dt,
          };

          for (const r of solidColliders) resolveCircleRect(pos, e.radius, r);
          for (const other of this.enemies) {
            if (other === e || !other.alive) continue;
            const od = dist(pos.x, pos.y, other.x, other.y);
            const minSep = e.radius + other.radius + 4;
            if (od < minSep && od > 0.01) {
              pos.x += ((pos.x - other.x) / od) * (minSep - od) * 0.45;
              pos.y += ((pos.y - other.y) / od) * (minSep - od) * 0.45;
            }
          }

          e.x = clamp(pos.x, 20, this.worldWidth - 20);
          e.y = clamp(pos.y, 20, this.worldHeight - 20);
          e.stepTimer += dt * 9;
        }

        // Role-specific combat attacks & abilities
        if (e.kind === 'infantry') {
          // Bolt-action rifle: 0.4s red aim-line telegraph -> fast single shot
          if (e.aimTimer > 0) {
            e.aimTimer -= dt;
            // Track gently during first 0.22s, lock final 0.18s so player can dodge!
            if (e.aimTimer > 0.18 && canSeePlayer) {
              e.angle = lerpAngle(e.angle, aToP, dt * 7);
              e.aimTargetX = p.x;
              e.aimTargetY = p.y;
            }
            if (!canSeePlayer && e.aimTimer > 0.18) {
              e.aimTimer = 0; // Abort if player broke LOS early behind sandbag/sorghum
            } else if (e.aimTimer <= 0) {
              this.fireEnemyWeapon(e, 465, 0.025, false);
              e.fireCooldown = 1.35 + Math.random() * 0.35;
            }
          } else if (
            canSeePlayer &&
            e.fireCooldown <= 0 &&
            Math.abs(angleDiff(e.angle, aToP)) < 0.34
          ) {
            e.aimTimer = INFANTRY_AIM_DURATION;
            e.aimTargetX = p.x;
            e.aimTargetY = p.y;
          }
        } else if (e.kind === 'gunner') {
          // Heavy MG: 3~5 round fan-spread suppressive burst
          if (e.burstRemaining > 0) {
            e.burstTimer -= dt;
            if (e.burstTimer <= 0) {
              const shotIdx = e.burstTotal - e.burstRemaining;
              const fanSpread =
                e.burstTotal > 1
                  ? ((shotIdx / (e.burstTotal - 1)) - 0.5) * 0.44
                  : 0;
              this.fireEnemyWeapon(e, 345, 0.05, true, fanSpread);
              e.burstRemaining--;
              e.burstTimer = 0.11;
            }
          } else if (
            canSeePlayer &&
            e.fireCooldown <= 0 &&
            Math.abs(angleDiff(e.angle, aToP)) < 0.36
          ) {
            const count = 3 + Math.floor(Math.random() * 3); // 3~5 rounds
            e.burstTotal = count;
            e.burstRemaining = count;
            e.burstTimer = 0;
            e.fireCooldown = 1.75;
          }
        } else if (e.kind === 'officer') {
          // Officer: blows whistle to accelerate reinforcements (only in chapters with reinforcement gates)
          if (
            this.currentLevel.reinforcements.gates.length > 0 &&
            canSeePlayer &&
            e.whistleCooldown <= 0 &&
            dToP <= 380
          ) {
            e.whistleCooldown = 8.5;
            e.whistleRingTimer = 0.75;
            this.alarmCount++;
            soundEngine.playOfficerWhistle();
            this.accelerateReinforcements(4.5);
            this.spawnFloatingText(e.x, e.y - 26, '军官吹哨！增援加速！', '#fde047');
          }

          if (e.burstRemaining > 0) {
            e.burstTimer -= dt;
            if (e.burstTimer <= 0) {
              this.fireEnemyWeapon(e, 385, 0.08, false);
              e.burstRemaining--;
              e.burstTimer = 0.12;
            }
          } else if (
            canSeePlayer &&
            e.fireCooldown <= 0 &&
            Math.abs(angleDiff(e.angle, aToP)) < 0.35
          ) {
            e.burstTotal = 2;
            e.burstRemaining = 2;
            e.burstTimer = 0;
            e.fireCooldown = 1.15 + Math.random() * 0.25;
          }
        } else if (e.kind === 'grenadier') {
          // Grenadier: tosses hand grenades at mid-close range with 1.2s shrinking red warning ring
          if (
            dToP >= 80 &&
            dToP <= 315 &&
            e.grenadeCooldown <= 0 &&
            canSeePlayer
          ) {
            this.throwEnemyGrenade(e, p.x, p.y);
            e.grenadeCooldown = 4.2 + Math.random() * 1.1;
            e.fireCooldown = Math.max(e.fireCooldown, 1.0);
          } else if (
            canSeePlayer &&
            e.fireCooldown <= 0 &&
            Math.abs(angleDiff(e.angle, aToP)) < 0.35
          ) {
            this.fireEnemyWeapon(e, 330, 0.11, false);
            e.fireCooldown = 1.4 + Math.random() * 0.3;
          }
        }

        // Level 5 defense boundary breach check: enemy crossing west line x <= defenseLineX breaches!
        if (this.isDefenseLevel() && e.alive && e.x <= (this.currentLevel.defenseLineX ?? 136)) {
          const maxBreaches = this.currentLevel.defenseMaxBreaches ?? 5;
          e.alive = false;
          this.defenseBreaches++;
          this.alarmFlash = 0.8;
          this.addShake(6.5);
          soundEngine.playBreachWarning();
          this.spawnFloatingText(
            e.x + 56,
            clamp(e.y - 16, 48, this.worldHeight - 48),
            e.isCourier
              ? '敌军传令官突破逃脱！'
              : `敌军突破防线！(${this.defenseBreaches}/${maxBreaches})`,
            '#ef4444'
          );
          if (this.defenseBreaches >= maxBreaches) {
            this.defeatReason = '敌军增援突破王董堡阻击防线，十连撤离通道受阻！';
            this.phase = 'DEFEAT';
            soundEngine.playDefeat();
            this.pushHud(true);
            return;
          }
          this.pushHud(true);
        }
      }
    }

    // Local pursuit de-escalation: if all enemies stopped chasing, return calmly to STEALTH!
    if (isLocalChaseMode && this.alertStatus === 'ALERT') {
      const anyChasing = this.enemies.some((e) => e.alive && e.state === 'alert');
      if (!anyChasing) {
        this.alertStatus = 'STEALTH';
        this.spawnFloatingText(p.x, p.y - 26, '甩掉追兵，警戒解除', '#4ade80');
        this.pushHud(true);
      }
    }
  }

  private throwEnemyGrenade(enemy: Enemy, tx: number, ty: number): void {
    const jitterX = (Math.random() - 0.5) * 28;
    const jitterY = (Math.random() - 0.5) * 28;
    const targetX = clamp(tx + jitterX, 26, this.worldWidth - 26);
    const targetY = clamp(ty + jitterY, 26, this.worldHeight - 26);

    this.grenades.push({
      id: this.nextGrenadeId++,
      startX: enemy.x,
      startY: enemy.y,
      targetX,
      targetY,
      x: enemy.x,
      y: enemy.y,
      height: 0,
      flightTime: 0,
      flightDuration: 0.42,
      fuseTimer: GRENADE_FUSE_DURATION,
      maxFuse: GRENADE_FUSE_DURATION,
      blastRadius: 68,
    });
    soundEngine.playGrenadeThrow();
    this.spawnFloatingText(enemy.x, enemy.y - 24, '手榴弹！', '#fb923c');
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuseTimer -= dt;

      if (g.flightTime < g.flightDuration) {
        g.flightTime = Math.min(g.flightDuration, g.flightTime + dt);
        const t = g.flightTime / g.flightDuration;
        g.x = g.startX + (g.targetX - g.startX) * t;
        g.y = g.startY + (g.targetY - g.startY) * t;
        g.height = Math.sin(t * Math.PI) * 34;
      } else {
        g.x = g.targetX;
        g.y = g.targetY;
        g.height = 0;
      }

      if (g.fuseTimer <= 0) {
        this.detonateGrenade(g);
        this.grenades.splice(i, 1);
      }
    }
  }

  private detonateGrenade(g: Grenade): void {
    this.lastExplosionPos = { x: g.x, y: g.y };
    this.createExplosionVisuals(g.x, g.y, g.blastRadius + 14, Boolean(g.fromPlayer));
    this.addShake(g.fromPlayer ? 10.5 : 8.5);
    soundEngine.playExplosion(Boolean(g.fromPlayer));

    if (g.fromPlayer) {
      // Player hand grenade blasts enemy clusters cleanly without destroying friendly sandbags
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (dist(g.x, g.y, e.x, e.y) <= g.blastRadius + 12) {
          const knockAngle = Math.atan2(e.y - g.y, e.x - g.x);
          this.damageEnemy(e, 5, knockAngle);
        }
      }
    } else {
      // Enemy grenade: damage player if inside blast circle and not rolling (invulnerable)
      if (
        dist(g.x, g.y, this.player.x, this.player.y) <= g.blastRadius &&
        this.player.invulnTimer <= 0
      ) {
        this.damagePlayer(1);
      }

      // Enemy grenade also endangers wounded escort ally if caught in radius
      if (
        this.woundedAlly &&
        this.woundedAlly.hp > 0 &&
        dist(g.x, g.y, this.woundedAlly.x, this.woundedAlly.y) <= g.blastRadius &&
        this.woundedAlly.invulnTimer <= 0
      ) {
        this.damageWoundedAlly(1);
      }

      // Shatter / breach nearby sandbags caught in enemy grenade blast!
      this.damageSandbagsInBlast(g.x, g.y, g.blastRadius + 24);
    }

    // Can also ignite nearby red oil barrels!
    for (const b of this.barrels) {
      if (b.state === 'intact' && dist(g.x, g.y, b.x, b.y) <= g.blastRadius + 18) {
        this.igniteBarrel(b, 0.12, 1);
      }
    }

    // Collapses Level 5 wooden roadblock bridge if blasted right on it!
    if (this.roadblockBridge && !this.roadblockBridge.destroyed) {
      const br = this.roadblockBridge;
      const bcx = br.x + br.w / 2;
      const bcy = br.y + br.h / 2;
      if (dist(g.x, g.y, bcx, bcy) <= (g.fromPlayer ? 124 : 96)) {
        this.collapseRoadblockBridge();
      }
    }
  }

  private fireEnemyWeapon(
    enemy: Enemy,
    speed: number,
    randomSpread: number,
    isHeavy: boolean,
    angleOffset = 0
  ): void {
    enemy.muzzleFlash = 0.08;
    const spread = (Math.random() - 0.5) * randomSpread + angleOffset;
    const shotAngle = enemy.angle + spread;
    const muzzleDist = isHeavy ? 21 : 17;
    const sx = enemy.x + Math.cos(enemy.angle) * muzzleDist;
    const sy = enemy.y + Math.sin(enemy.angle) * muzzleDist;
    const weaponKind: BulletWeaponKind = isHeavy
      ? 'mg'
      : enemy.kind === 'officer'
        ? 'pistol'
        : 'rifle';

    this.bullets.push({
      id: this.nextBulletId++,
      x: sx,
      y: sy,
      prevX: enemy.x,
      prevY: enemy.y,
      originX: sx,
      originY: sy,
      vx: Math.cos(shotAngle) * speed,
      vy: Math.sin(shotAngle) * speed,
      fromPlayer: false,
      weaponKind,
      damage: 1,
      life: 1.8,
    });

    this.spawnShellCasing(
      enemy.x + Math.cos(enemy.angle) * 5,
      enemy.y + Math.sin(enemy.angle) * 5,
      enemy.angle,
      true
    );
    soundEngine.playEnemyShot(isHeavy);
  }

  private damageSandbag(
    o: Obstacle,
    dmg: number,
    hitX: number,
    hitY: number,
    splashAngle: number,
    fromExplosion = false
  ): void {
    if (o.kind !== 'sandbag' || o.destroyed) return;
    const wasAboveHalf = o.hp >= o.maxHp * 0.5;
    o.hp = Math.max(0, o.hp - dmg);
    o.hitFlash = 0.09;

    // Splash sand & burlap grit particles opposite the bullet impact vector
    const sandPalette = ['#d6c198', '#bfa77a', '#9c855a', '#786240'];
    const particleCount = fromExplosion ? 16 : 6;
    for (let i = 0; i < particleCount; i++) {
      const a = fromExplosion
        ? Math.random() * Math.PI * 2
        : splashAngle + (Math.random() - 0.5) * 1.1;
      const spd = (fromExplosion ? 60 : 45) + Math.random() * (fromExplosion ? 120 : 85);
      this.particles.push({
        x: hitX + (Math.random() - 0.5) * 6,
        y: hitY + (Math.random() - 0.5) * 6,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 2.5,
        color: sandPalette[Math.floor(Math.random() * sandPalette.length)],
        alpha: 0.92,
        life: 0.24 + Math.random() * 0.24,
        maxLife: 0.48,
        drag: 0.87,
      });
    }

    // Leave tiny scattered sand debris bits on the ground (within 400 FIFO cap)
    const debrisCount = fromExplosion ? 6 : 2;
    for (let i = 0; i < debrisCount; i++) {
      const a = fromExplosion ? Math.random() * Math.PI * 2 : splashAngle + (Math.random() - 0.5) * 1.2;
      const d = 6 + Math.random() * (fromExplosion ? 24 : 15);
      this.addGroundDebris({
        seq: this.nextGroundMarkSeq++,
        x: clamp(hitX + Math.cos(a) * d, 14, this.worldWidth - 14),
        y: clamp(hitY + Math.sin(a) * d, 14, this.worldHeight - 14),
        w: 2 + Math.floor(Math.random() * 3),
        h: 2 + Math.floor(Math.random() * 2),
        color: fromExplosion && i < 2 ? '#3f362d' : sandPalette[i % sandPalette.length],
        alpha: 0.82,
        angle: Math.random() * Math.PI,
      });
    }

    if (o.hp <= 0) {
      o.destroyed = true;
      o.blocksVision = false;
      o.blocksBullets = false;
      soundEngine.playSandbagBreak();
      this.addShake(fromExplosion ? 6 : 3.5);
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      this.spawnDustPuff(cx, cy, 12, '#bfa77a');
      this.spawnDustPuff(cx, cy, 6, '#574a38');
      if (!fromExplosion) {
        this.spawnFloatingText(cx, cy - 14, '沙袋掩体被打穿！', '#fde047');
      }
    } else if (wasAboveHalf && o.hp < o.maxHp * 0.5) {
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      this.spawnDustPuff(cx, cy, 7, '#bfa77a');
      soundEngine.playSandbagHit();
    } else if (!fromExplosion) {
      soundEngine.playSandbagHit();
    }
  }

  private damageSandbagsInBlast(cx: number, cy: number, radius: number): void {
    for (const o of this.obstacles) {
      if (o.kind !== 'sandbag' || o.destroyed) continue;
      if (distPointToRect(cx, cy, o) <= radius) {
        const ox = o.x + o.w / 2;
        const oy = o.y + o.h / 2;
        const outAngle = Math.atan2(oy - cy, ox - cx);
        this.damageSandbag(o, o.maxHp + 20, ox, oy, outAngle, true);
      }
    }
  }

  private updateBullets(dt: number): void {
    const p = this.player;

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.prevX = b.x;
      b.prevY = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (
        b.life <= 0 ||
        b.x < 0 ||
        b.x > this.worldWidth ||
        b.y < 0 ||
        b.y > this.worldHeight
      ) {
        this.bullets.splice(i, 1);
        continue;
      }

      // Check solid obstacle, aircraft, and generator collision (find closest hit along ray)
      let bestSolidT = 2;
      let hitObstacle: Obstacle | null = null;
      let hitNonObstacle = false;

      for (const o of this.obstacles) {
        if (o.destroyed || !o.blocksBullets) continue;
        const t = rayRectIntersectT(b.prevX, b.prevY, b.x, b.y, o);
        if (t !== null && t < bestSolidT) {
          bestSolidT = t;
          hitObstacle = o;
          hitNonObstacle = false;
        }
      }
      for (const a of this.aircraft) {
        const t = rayRectIntersectT(b.prevX, b.prevY, b.x, b.y, a.hitBox);
        if (t !== null && t < bestSolidT) {
          bestSolidT = t;
          hitObstacle = null;
          hitNonObstacle = true;
        }
      }
      for (const bk of this.bunkers) {
        if (bk.state === 'destroyed') continue;
        const t = rayRectIntersectT(b.prevX, b.prevY, b.x, b.y, bk);
        if (t !== null && t < bestSolidT) {
          bestSolidT = t;
          hitObstacle = null;
          hitNonObstacle = true;
        }
      }
      if (this.generator) {
        const t = rayRectIntersectT(b.prevX, b.prevY, b.x, b.y, this.generator);
        if (t !== null && t < bestSolidT) {
          bestSolidT = t;
          hitObstacle = null;
          hitNonObstacle = true;
        }
      }
      if (this.coreIntelDropped) {
        const t = rayRectIntersectT(b.prevX, b.prevY, b.x, b.y, this.coreIntelBox);
        if (t !== null && t < bestSolidT) {
          bestSolidT = t;
          hitObstacle = null;
          hitNonObstacle = true;
        }
      }

      if (hitObstacle || hitNonObstacle) {
        const hx = b.prevX + (b.x - b.prevX) * bestSolidT;
        const hy = b.prevY + (b.y - b.prevY) * bestSolidT;
        if (hitObstacle && hitObstacle.kind === 'sandbag') {
          const travelDist = dist(b.originX, b.originY, hx, hy);
          const closeRange = travelDist <= 155;
          const baseSandDmg =
            b.weaponKind === 'mg'
              ? closeRange
                ? 24
                : 16
              : closeRange
                ? 16
                : 9;
          const sandDmg = Math.round(baseSandDmg * (this.currentLevel.sandbagDamageMult ?? 1.0));
          const backAngle = Math.atan2(-b.vy, -b.vx);
          this.damageSandbag(hitObstacle, sandDmg, hx, hy, backAngle, false);
        } else {
          this.spawnImpactSparks(hx, hy, '#fde68a', 5);
        }
        this.bullets.splice(i, 1);
        continue;
      }

      // Check red oil barrel hit (both player and stray enemy bullets can detonate barrels!)
      let hitBarrel = false;
      for (const barrel of this.barrels) {
        if (barrel.state === 'exploded') continue;
        if (dist(b.x, b.y, barrel.x, barrel.y) <= barrel.radius + 4) {
          this.igniteBarrel(barrel, 0.05, 1);
          this.spawnImpactSparks(b.x, b.y, '#fb923c', 7);
          hitBarrel = true;
          break;
        }
      }
      if (hitBarrel) {
        this.bullets.splice(i, 1);
        continue;
      }

      if (b.fromPlayer) {
        let hitEnemy = false;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (dist(b.x, b.y, e.x, e.y) <= e.radius + 4) {
            const impactAngle = Math.atan2(b.vy, b.vx);
            this.damageEnemy(e, b.damage, impactAngle);
            this.spawnImpactSparks(b.x, b.y, '#fef08a', 6);
            this.spawnBloodMist(e.x, e.y, impactAngle, 9);
            hitEnemy = true;
            break;
          }
        }
        if (hitEnemy) {
          this.bullets.splice(i, 1);
          continue;
        }
      } else {
        // Enemy bullet hitting player
        if (dist(b.x, b.y, p.x, p.y) <= p.radius + 3) {
          if (p.invulnTimer <= 0) {
            this.damagePlayer(b.damage);
            this.bullets.splice(i, 1);
          }
          // If rolling (invulnerable), bullet passes cleanly over!
        } else if (
          this.woundedAlly &&
          this.woundedAlly.hp > 0 &&
          dist(b.x, b.y, this.woundedAlly.x, this.woundedAlly.y) <= this.woundedAlly.radius + 3
        ) {
          if (this.woundedAlly.invulnTimer <= 0) {
            this.damageWoundedAlly(b.damage);
            this.bullets.splice(i, 1);
          }
        }
      }
    }
  }

  private damageEnemy(e: Enemy, amount: number, impactAngle?: number): void {
    if (!e.alive) return;
    const wasCounterKillWindow =
      this.alertStatus === 'STEALTH' && e.state === 'patrol' && e.suspicion > 0 && e.suspicion < 1;
    e.hp -= amount;
    e.hitFlash = 0.13;

    // Knockback half-step along bullet direction
    if (impactAngle !== undefined) {
      const kbForce = e.kind === 'gunner' ? 125 : 175;
      e.knockbackVx = Math.cos(impactAngle) * kbForce;
      e.knockbackVy = Math.sin(impactAngle) * kbForce;
    }

    if (e.hp <= 0) {
      e.alive = false;
      e.suspicion = 0;
      this.totalKills++;
      this.hitstopTimer = 0.032; // 30ms crisp kill hitstop
      this.addShake(4.8);
      if (wasCounterKillWindow) {
        this.counterKills++;
        this.spawnFloatingText(e.x, e.y - 24, '极限反杀！未触发警报', '#fde047');
      }
      if (impactAngle !== undefined) {
        this.spawnBloodMist(e.x, e.y, impactAngle, 12);
      }
      this.spawnDustPuff(e.x, e.y, 10, '#b45309');
      if (e.isCourier) {
        this.dropCourierTelegram(e);
      } else if (e.kind === 'officer') {
        this.dropOfficerClue(e);
      } else {
        this.maybeDropEnemyLoot(e);
      }
      if (
        this.currentLevel.dialogue.keyNodes.firstSentryDown &&
        !this.firstSentryRadioPlayed &&
        this.totalKills === 1
      ) {
        this.firstSentryRadioPlayed = true;
        this.showRadioLine(this.currentLevel.dialogue.keyNodes.firstSentryDown, '营部电台', 3.4);
      }
      this.pushHud(true);
    } else {
      if (wasCounterKillWindow) {
        e.suspicion = Math.min(0.95, e.suspicion + 0.22);
      }
      this.addShake(1.8);
    }
  }

  private dropCourierTelegram(enemy: Enemy): void {
    this.courierKilled = true;
    this.coreIntelBox.x = clamp(enemy.x - 14, 152, this.worldWidth - 60);
    this.coreIntelBox.y = clamp(enemy.y - 11, 56, this.worldHeight - 56);
    this.coreIntelBox.stolen = false;
    this.coreIntelDropped = true;
    soundEngine.playCluePickup();
    this.spawnImpactSparks(enemy.x, enemy.y, '#facc15', 16);
    this.spawnFloatingText(
      enemy.x,
      enemy.y - 30,
      '传令军官击毙！掉落【敌军增援电报】按 E 拾取',
      '#fde047'
    );
    this.syncObjectives();
  }

  private damagePlayer(amount: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || this.phase !== 'PLAYING') return;

    p.hp = Math.max(0, p.hp - amount);
    p.invulnTimer = 1.05;
    p.hitFlash = 0.22;
    this.damageFlash = 0.85;
    this.addShake(9);
    soundEngine.playPlayerHit();
    this.spawnImpactSparks(p.x, p.y, '#ef4444', 10);

    if (p.hp <= 0) {
      this.defeatReason =
        this.currentLevel.id === 1
          ? '侦察行动暴露，我方侦察员在巡逻哨围追中光荣负伤。'
          : this.currentLevel.id === 2
            ? '渡河先头部队在河岸暗哨交火中光荣负伤。'
            : this.currentLevel.id === 5
              ? '王董堡公路火力猛烈，我方阻击战士光荣负伤。'
              : this.currentLevel.id === 6
                ? '火海突围中敌军火力封锁了退路，我方突击队员光荣负伤。'
                : '敌军火力封锁了机场跑道，我方突击队员光荣负伤。';
      this.phase = 'DEFEAT';
      soundEngine.playDefeat();
    }
    this.pushHud(true);
  }

  private igniteBarrel(barrel: Barrel, delay: number, chainDepth: number): void {
    if (barrel.state !== 'intact') return;
    barrel.state = 'igniting';
    barrel.igniteTimer = delay;
    barrel.chainDepth = chainDepth;
  }

  private updateBarrels(dt: number): void {
    for (const b of this.barrels) {
      if (b.state !== 'igniting') continue;
      b.igniteTimer -= dt;
      if (b.igniteTimer <= 0) {
        this.detonateBarrel(b);
      }
    }
  }

  private detonateBarrel(b: Barrel): void {
    b.state = 'exploded';
    this.lastExplosionPos = { x: b.x, y: b.y };
    const blastRadius = 114;
    const chainRadius = 132;

    if (b.chainDepth >= 2) {
      this.chainExplosions++;
      this.spawnFloatingText(b.x, b.y - 26, `连环爆炸 ×${b.chainDepth}!`, '#fb923c');
    } else {
      this.spawnFloatingText(b.x, b.y - 24, '油桶引爆!', '#f97316');
    }

    this.createExplosionVisuals(b.x, b.y, blastRadius, false);
    this.addShake(b.chainDepth >= 2 ? 12 : 9.5);
    soundEngine.playExplosion(false);
    this.triggerAlarm('油桶爆炸，警报拉响！');

    // Damage enemies in blast radius (knocks down nearby patrols!)
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(b.x, b.y, e.x, e.y) <= blastRadius + (b.isFuelDepot ? 24 : 0)) {
        const knockAngle = Math.atan2(e.y - b.y, e.x - b.x);
        this.damageEnemy(e, 5, knockAngle);
      }
    }

    // Damage player if standing dangerously close and not rolling
    if (dist(b.x, b.y, this.player.x, this.player.y) <= 68 && this.player.invulnTimer <= 0) {
      this.damagePlayer(1);
    }

    // Damage wounded ally if caught right beside exploding barrel
    if (
      this.woundedAlly &&
      this.woundedAlly.hp > 0 &&
      dist(b.x, b.y, this.woundedAlly.x, this.woundedAlly.y) <= 62 &&
      this.woundedAlly.invulnTimer <= 0
    ) {
      this.damageWoundedAlly(1);
    }

    // Trigger chain reaction in nearby intact barrels
    for (const other of this.barrels) {
      if (other !== b && other.state === 'intact') {
        if (dist(b.x, b.y, other.x, other.y) <= chainRadius) {
          this.igniteBarrel(other, 0.16, b.chainDepth + 1);
        }
      }
    }

    // Shatter sandbag cover caught in barrel explosion!
    this.damageSandbagsInBlast(b.x, b.y, blastRadius + 12);

    // Aviation fuel depot chain-detonates adjacent enemy aircraft!
    for (const a of this.aircraft) {
      if (a.state !== 'destroyed' && dist(b.x, b.y, a.x, a.y) <= 122) {
        this.chainExplosions++;
        this.detonateAircraft(a, true);
      }
    }

    // Level 5 roadblock barrels collapse the adjacent wooden roadblock bridge!
    if (this.roadblockBridge && !this.roadblockBridge.destroyed) {
      const br = this.roadblockBridge;
      const bcx = br.x + br.w / 2;
      const bcy = br.y + br.h / 2;
      if (dist(b.x, b.y, bcx, bcy) <= 155) {
        this.collapseRoadblockBridge();
      }
    }

    this.pushHud(true);
  }

  private collapseRoadblockBridge(): void {
    const br = this.roadblockBridge;
    if (!br || br.destroyed) return;
    br.destroyed = true;
    const bcx = br.x + br.w / 2;
    const bcy = br.y + br.h / 2;

    this.createExplosionVisuals(bcx, bcy - 44, 118, true);
    this.createExplosionVisuals(bcx, bcy + 44, 118, true);
    this.addShake(15);
    soundEngine.playExplosion(true);

    // Massive blast wipes advancing enemy troops on or near the bridge
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(bcx, bcy, e.x, e.y) <= 145) {
        const knockAngle = Math.atan2(e.y - bcy, e.x - bcx);
        this.damageEnemy(e, 6, knockAngle);
      }
    }

    // Chain-ignite any remaining intact barrel right beside the bridge
    for (const other of this.barrels) {
      if (other.state === 'intact' && dist(bcx, bcy, other.x, other.y) <= 150) {
        this.igniteBarrel(other, 0.14, 2);
      }
    }

    this.spawnFloatingText(bcx, bcy - 40, '木质路桥炸塌！弹坑大幅拖慢敌军！', '#fbbf24');
    this.showRadioLine(this.currentLevel.dialogue.keyNodes.bridgeDestroyed, '营部电台', 4.0);
    this.syncObjectives();
    this.pushHud(true);
  }

  private updateAircraft(dt: number): void {
    let anyArmed = false;
    let minFuse = 99;

    for (const a of this.aircraft) {
      if (a.state === 'armed') {
        anyArmed = true;
        a.fuseTimer -= dt;
        minFuse = Math.min(minFuse, a.fuseTimer);

        // Fuse sparks while armed
        if (Math.random() < 0.65) {
          this.particles.push({
            x: a.x + (Math.random() - 0.5) * 8,
            y: a.y + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 90,
            vy: (Math.random() - 0.5) * 90 - 20,
            size: 2.5,
            color: Math.random() < 0.5 ? '#fde047' : '#f97316',
            alpha: 1,
            life: 0.22,
            maxLife: 0.22,
            drag: 0.92,
          });
        }

        if (a.fuseTimer <= 0) {
          this.detonateAircraft(a, false);
        }
      }
    }

    // Crisp "di-di-di" countdown beeps while any explosive satchel is armed!
    if (anyArmed) {
      const interval = minFuse < 0.65 ? 0.14 : 0.28;
      this.bombBeepAccum += dt;
      if (this.bombBeepAccum >= interval) {
        this.bombBeepAccum = 0;
        soundEngine.playBombBeep(minFuse < 0.65);
      }
    } else {
      this.bombBeepAccum = 0;
    }
  }

  private updateBunkers(dt: number, visionBlockers: Rect[]): void {
    if (this.bunkers.length === 0) return;
    const p = this.player;
    let anyArmed = false;
    let minFuse = 99;

    for (const bk of this.bunkers) {
      if (bk.state === 'destroyed') continue;

      if (bk.muzzleFlash > 0) bk.muzzleFlash = Math.max(0, bk.muzzleFlash - dt);
      if (bk.fireCooldown > 0) bk.fireCooldown = Math.max(0, bk.fireCooldown - dt);
      if (bk.alertTimer > 0) bk.alertTimer = Math.max(0, bk.alertTimer - dt);

      const bx = bk.x + bk.w / 2;
      const by = bk.y + bk.h / 2;

      // Check player visibility inside bunker frontal firing arc (excluding bunker itself from ray blockers)
      const d = dist(bx, by, p.x, p.y);
      const angToP = Math.atan2(p.y - by, p.x - bx);
      const effectiveRange = p.inSorghum ? Math.min(bk.range, SORGHUM_DETECT_RANGE + 22) : bk.range;
      let canSeePlayer = false;

      if (d <= effectiveRange) {
        const diffSweep = Math.abs(angleDiff(bk.currentAngle, angToP));
        const diffSector = Math.abs(angleDiff(bk.faceAngle, angToP));
        if (diffSweep <= bk.fov * 0.52 && diffSector <= bk.sweepRange + bk.fov * 0.55) {
          const otherBlockers = visionBlockers.filter((r) => r !== bk);
          const muzzleX = bx + Math.cos(angToP) * (bk.w * 0.45);
          const muzzleY = by + Math.sin(angToP) * (bk.h * 0.45);
          if (hasLineOfSight(muzzleX, muzzleY, p.x, p.y, otherBlockers)) {
            canSeePlayer = true;
          }
        }
      }

      if (canSeePlayer) {
        bk.alertTimer = 1.1;
        // Track player smoothly within the bunker's frontal embrasure traverse limit
        const clampedOffset = clamp(
          angleDiff(bk.faceAngle, angToP),
          -(bk.sweepRange + 0.16),
          bk.sweepRange + 0.16
        );
        const targetAng = bk.faceAngle + clampedOffset;
        bk.currentAngle = lerpAngle(bk.currentAngle, targetAng, Math.min(1, dt * 6.5));

        if (bk.burstRemaining <= 0 && bk.fireCooldown <= 0) {
          bk.burstRemaining = 4;
          bk.burstTimer = 0.03;
          bk.fireCooldown = 0.72;
        }
      } else {
        // Rhythmic frontal machine-gun sector sweep
        const desiredAngle =
          bk.faceAngle + Math.sin(this.time * bk.sweepSpeed + bk.sweepPhase) * bk.sweepRange;
        bk.currentAngle = lerpAngle(bk.currentAngle, desiredAngle, Math.min(1, dt * 3.8));
      }

      // Execute active MG burst rounds from bunker embrasure
      if (bk.burstRemaining > 0) {
        bk.burstTimer -= dt;
        if (bk.burstTimer <= 0) {
          bk.burstRemaining--;
          bk.burstTimer = 0.085;
          bk.muzzleFlash = 0.08;
          const spread = (Math.random() - 0.5) * 0.12;
          const shotAngle = bk.currentAngle + spread;
          const speed = 475;
          const mx = bx + Math.cos(shotAngle) * 28;
          const my = by + Math.sin(shotAngle) * 24;
          this.bullets.push({
            id: this.nextBulletId++,
            x: mx,
            y: my,
            prevX: mx,
            prevY: my,
            originX: mx,
            originY: my,
            vx: Math.cos(shotAngle) * speed,
            vy: Math.sin(shotAngle) * speed,
            fromPlayer: false,
            weaponKind: 'mg',
            damage: 1,
            life: 0.72,
          });
          soundEngine.playEnemyShot(true);
          this.spawnShellCasing(mx, my, shotAngle, false);
        }
      }

      // Timed explosive fuse countdown (3.0s)
      if (bk.state === 'armed') {
        anyArmed = true;
        bk.fuseTimer -= dt;
        minFuse = Math.min(minFuse, bk.fuseTimer);

        // Sparkling satchel fuse particles
        if (Math.random() < 0.7) {
          const sx = bx - Math.cos(bk.faceAngle) * 20;
          const sy = by - Math.sin(bk.faceAngle) * 18;
          this.particles.push({
            x: sx + (Math.random() - 0.5) * 8,
            y: sy + (Math.random() - 0.5) * 8,
            vx: (Math.random() - 0.5) * 90,
            vy: (Math.random() - 0.5) * 90 - 22,
            size: 2.5,
            color: Math.random() < 0.5 ? '#fde047' : '#f97316',
            alpha: 1,
            life: 0.22,
            maxLife: 0.22,
            drag: 0.92,
          });
        }

        if (bk.fuseTimer <= 0) {
          this.detonateBunker(bk);
        }
      }
    }

    if (anyArmed) {
      const interval = minFuse < 1.0 ? 0.17 : 0.42;
      this.bunkerBeepAccum += dt;
      if (this.bunkerBeepAccum >= interval) {
        this.bunkerBeepAccum = 0;
        soundEngine.playBombBeep(minFuse < 1.0);
      }
    } else {
      this.bunkerBeepAccum = 0;
    }
  }

  private detonateBunker(bk: Bunker): void {
    if (bk.state === 'destroyed') return;
    bk.state = 'destroyed';
    const bx = bk.x + bk.w / 2;
    const by = bk.y + bk.h / 2;
    const blastRadius = 124;
    this.lastExplosionPos = { x: bx, y: by };

    this.createExplosionVisuals(bx, by, blastRadius, true);
    this.addShake(14);
    soundEngine.playExplosion(true);

    // Blast damages player if they failed to roll clear!
    if (
      dist(bx, by, this.player.x, this.player.y) <= blastRadius - 10 &&
      this.player.invulnTimer <= 0
    ) {
      this.damagePlayer(1);
    }

    // Wipe enemies caught near exploding bunker
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(bx, by, e.x, e.y) <= blastRadius + 16) {
        const knockAngle = Math.atan2(e.y - by, e.x - bx);
        this.damageEnemy(e, 6, knockAngle);
      }
    }

    // Shatter adjacent sandbags & chain nearby barrels
    this.damageSandbagsInBlast(bx, by, blastRadius + 12);
    for (const b of this.barrels) {
      if (b.state === 'intact' && dist(bx, by, b.x, b.y) <= blastRadius + 24) {
        this.igniteBarrel(b, 0.18, 2);
      }
    }

    // Loud blast startles nearby patrols & raises perimeter alert
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(bx, by, e.x, e.y) <= 380) {
        e.state = 'alert';
        e.suspicion = 1;
        e.alertPopTimer = 0.85;
        e.rallyTarget = { x: bx, y: by };
      }
    }
    this.triggerAlarm('机枪碉堡剧烈爆炸！附近日军已惊动！');

    this.syncObjectives();

    const remaining = this.bunkers.filter((b) => b.state !== 'destroyed').length;
    // Level 3: destroying the 1st bunker dispatches 2 elite infantry at the north gate to block entry!
    if (this.currentLevel.id === 3 && !this.l3BunkerAmbushSpawned) {
      this.l3BunkerAmbushSpawned = true;
      const eliteSpawns: Vec2[] = [
        { x: 548, y: 48 },
        { x: 652, y: 48 },
      ];
      for (const sp of eliteSpawns) {
        const elite = buildEnemyUnit(
          `l3_elite_${this.nextReinforcementId++}`,
          'infantry',
          [sp, { x: sp.x, y: 175 }],
          'alert',
          Math.PI * 0.5,
          { x: this.player.x, y: this.player.y }
        );
        elite.hp = 3;
        elite.maxHp = 3;
        elite.speed = 84;
        this.enemies.push(elite);
      }
      this.spawnFloatingText(600, 74, '警告！北侧入口冲出 2 名敌军精锐堵截！', '#f87171');
    }

    if (remaining === 0) {
      if (!this.allBunkersRadioPlayed) {
        this.allBunkersRadioPlayed = true;
        this.showRadioLine(this.currentLevel.dialogue.keyNodes.allBunkersDestroyed, '营部电台', 4.0);
      }
      this.spawnFloatingText(bx, by - 36, '两座碉堡全毁！直扑北侧入口！', '#4ade80');
    } else {
      this.spawnFloatingText(bx, by - 34, `${bk.label}已炸毁！(剩余 ${remaining} 座)`, '#fbbf24');
    }

    this.pushHud(true);
  }

  private detonateAircraft(a: Aircraft, fromFuelChain = false): void {
    if (a.state === 'destroyed') return;
    a.state = 'destroyed';
    this.lastExplosionPos = { x: a.x, y: a.y };
    const blastRadius = 140;

    this.createExplosionVisuals(a.x, a.y, blastRadius, true);
    this.addShake(15);
    soundEngine.playExplosion(true);

    // Wipe enemies near the exploding plane
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(a.x, a.y, e.x, e.y) <= blastRadius) {
        const knockAngle = Math.atan2(e.y - a.y, e.x - a.x);
        this.damageEnemy(e, 6, knockAngle);
      }
    }

    // Ignite any barrels near the plane & shatter nearby sandbags
    this.damageSandbagsInBlast(a.x, a.y, blastRadius + 10);
    for (const b of this.barrels) {
      if (b.state === 'intact' && dist(a.x, a.y, b.x, b.y) <= blastRadius + 24) {
        this.igniteBarrel(b, 0.18, 2);
      }
    }

    this.syncObjectives();

    const remaining = this.aircraft.filter((p) => p.state !== 'destroyed').length;
    if (remaining === 0) {
      const limitSec = Math.round(this.currentLevel.extractionTimeLimit);
      // PHASE 3: Trigger Total Alarm + 45s extraction countdown + open north barbed-wire breach!
      if (!this.extractionCountdownActive) {
        this.extractionCountdownActive = true;
        this.extractionCountdown = this.currentLevel.extractionTimeLimit;
        this.northBreachOpen = true;
        this.lastCountdownBeepSec = 11;
        if (this.alertStatus === 'STEALTH') {
          this.triggerAlarm(`总警报！北侧缺口已打开，${limitSec}秒内撤离！`);
        } else {
          this.alarmFlash = 1.0;
          soundEngine.playAlarmSiren();
        }
        this.accelerateReinforcements(5.0);
        this.showRadioLine(this.currentLevel.dialogue.keyNodes.allPlanesDestroyed, '营部电台', 4.2);
      }
      // Level 4: spawn 1 interceptor squad along the extraction corridor!
      if (this.currentLevel.id === 4 && !this.l4InterceptorSpawned) {
        this.l4InterceptorSpawned = true;
        const interceptors: Array<{ x: number; y: number; kind: EnemyKind }> = [
          { x: 288, y: 78, kind: 'infantry' },
          { x: 344, y: 146, kind: 'infantry' },
          { x: 244, y: 256, kind: 'grenadier' },
        ];
        for (const spec of interceptors) {
          const unit = buildEnemyUnit(
            `l4_interc_${this.nextReinforcementId++}`,
            spec.kind,
            [
              { x: spec.x, y: spec.y },
              { x: 112, y: 184 },
            ],
            'alert',
            Math.PI,
            { x: 112, y: 184 }
          );
          this.enemies.push(unit);
        }
        this.spawnFloatingText(280, 118, '敌军拦截小队正在封锁撤离缺口！', '#f87171');
      }
      this.spawnFloatingText(
        a.x,
        a.y - 44,
        `全部敌机已摧毁！北侧缺口已开，${limitSec}秒内撤离！`,
        '#4ade80'
      );
    } else if (fromFuelChain) {
      this.firstPlaneRadioPlayed = true;
      this.showRadioLine(this.currentLevel.dialogue.keyNodes.fuelDepotChain);
      this.spawnFloatingText(
        a.x,
        a.y - 40,
        `航空油库连环引爆！敌机摧毁！(余 ${remaining} 架)`,
        '#fb923c'
      );
    } else {
      if (!this.firstPlaneRadioPlayed) {
        this.firstPlaneRadioPlayed = true;
        this.showRadioLine(this.currentLevel.dialogue.keyNodes.firstPlaneDestroyed);
      }
      this.spawnFloatingText(a.x, a.y - 38, `敌机已炸毁！(剩余 ${remaining} 架)`, '#fbbf24');
    }

    this.pushHud(true);
  }

  private createExplosionVisuals(x: number, y: number, radius: number, heavy: boolean): void {
    // Charred blast crater with persistent lingering embers & smoke
    this.scorches.push({
      x,
      y,
      radius: heavy ? 56 : 38,
      alpha: 0.85,
      burnTimer: heavy ? 22 : 11,
      smokeTick: 0,
      seed: Math.random() * 100,
    });

    // Brief intense night-lighting explosion flash
    this.explosionLights.push({
      x,
      y,
      radius: heavy ? 290 : 210,
      life: heavy ? 0.55 : 0.38,
      maxLife: heavy ? 0.55 : 0.38,
    });

    // Multi-layer orange & white expanding fire rings
    // 1. Blinding white-yellow core flash
    this.waves.push({
      x,
      y,
      radius: 8,
      maxRadius: radius * 0.52,
      life: heavy ? 0.18 : 0.14,
      maxLife: heavy ? 0.18 : 0.14,
      color: '#fffbeb',
      filled: true,
    });
    // 2. Thick blazing orange-gold shockwave ring
    this.waves.push({
      x,
      y,
      radius: 12,
      maxRadius: radius * 0.88,
      life: heavy ? 0.34 : 0.26,
      maxLife: heavy ? 0.34 : 0.26,
      color: '#fb923c',
      lineWidth: heavy ? 9 : 6,
    });
    // 3. Wide crimson-amber outer pressure ring
    this.waves.push({
      x,
      y,
      radius: 14,
      maxRadius: radius * 1.12,
      life: heavy ? 0.48 : 0.36,
      maxLife: heavy ? 0.48 : 0.36,
      color: '#ef4444',
      lineWidth: heavy ? 5 : 3.5,
    });

    // High-energy white/orange fire sparks + billowing black smoke particles
    const fireCount = heavy ? 42 : 26;
    const smokeCount = heavy ? 24 : 15;
    const firePalette = ['#ffffff', '#fef08a', '#fbbf24', '#f97316', '#ef4444'];
    const smokePalette = ['#0f172a', '#1e293b', '#334155'];

    for (let i = 0; i < fireCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (heavy ? 75 : 55) + Math.random() * (heavy ? 260 : 195);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * (heavy ? 5.5 : 4.5),
        color: firePalette[Math.floor(Math.random() * firePalette.length)],
        alpha: 1,
        life: 0.24 + Math.random() * 0.34,
        maxLife: 0.58,
        drag: 0.88,
      });
    }

    for (let i = 0; i < smokeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * (heavy ? 115 : 85);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 20,
        y: y + (Math.random() - 0.5) * 20,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 14,
        size: 7 + Math.random() * (heavy ? 9 : 6),
        color: smokePalette[Math.floor(Math.random() * smokePalette.length)],
        alpha: 0.82,
        life: 0.8 + Math.random() * 0.75,
        maxLife: 1.55,
        drag: 0.93,
      });
    }
  }

  private enforceGroundMarksCap(): void {
    while (this.casings.length + this.groundDebris.length > MAX_CASINGS_AND_DEBRIS) {
      const oldestCasing = this.casings[0];
      const oldestDebris = this.groundDebris[0];
      if (oldestCasing && (!oldestDebris || oldestCasing.seq <= oldestDebris.seq)) {
        this.casings.shift();
      } else if (oldestDebris) {
        this.groundDebris.shift();
      } else {
        break;
      }
    }
  }

  private addGroundDebris(debris: GroundDebris): void {
    this.groundDebris.push(debris);
    this.enforceGroundMarksCap();
  }

  private spawnShellCasing(x: number, y: number, weaponAngle: number, isBrass: boolean): void {
    const ejectAngle = weaponAngle + Math.PI * 0.52 + (Math.random() - 0.5) * 0.55;
    const spd = 42 + Math.random() * 44;
    this.casings.push({
      seq: this.nextGroundMarkSeq++,
      x,
      y,
      z: 6 + Math.random() * 3,
      vz: 46 + Math.random() * 28,
      angle: Math.random() * Math.PI,
      vAngle: (Math.random() < 0.5 ? 1 : -1) * (12 + Math.random() * 10),
      vx: Math.cos(ejectAngle) * spd,
      vy: Math.sin(ejectAngle) * spd,
      bounces: 0,
      settled: false,
      isBrass,
    });
    this.enforceGroundMarksCap();
  }

  private spawnBloodMist(x: number, y: number, impactAngle: number, count: number): void {
    const bloodColors = ['#ef4444', '#dc2626', '#991b1b', '#7f1d1d'];
    for (let i = 0; i < count; i++) {
      const a = impactAngle + (Math.random() - 0.5) * 1.15;
      const spd = 55 + Math.random() * 145;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.5 + Math.random() * 2.5,
        color: bloodColors[Math.floor(Math.random() * bloodColors.length)],
        alpha: 0.95,
        life: 0.22 + Math.random() * 0.2,
        maxLife: 0.42,
        drag: 0.86,
      });
    }

    // Persistent pixel blood splatters behind hit point
    for (let i = 0; i < 2; i++) {
      const d = 6 + Math.random() * 16;
      const a = impactAngle + (Math.random() - 0.5) * 0.7;
      this.bloodDecals.push({
        x: clamp(x + Math.cos(a) * d, 16, this.worldWidth - 16),
        y: clamp(y + Math.sin(a) * d, 16, this.worldHeight - 16),
        size: 3 + Math.floor(Math.random() * 4),
        alpha: 0.55 + Math.random() * 0.2,
      });
    }
    if (this.bloodDecals.length > 120) {
      this.bloodDecals.splice(0, this.bloodDecals.length - 120);
    }
  }

  private spawnImpactSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 125;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2 + Math.random() * 2,
        color,
        alpha: 1,
        life: 0.16 + Math.random() * 0.12,
        maxLife: 0.28,
        drag: 0.88,
      });
    }
  }

  private spawnDustPuff(x: number, y: number, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 24 + Math.random() * 64;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * 3,
        color,
        alpha: 0.8,
        life: 0.28 + Math.random() * 0.22,
        maxLife: 0.5,
        drag: 0.9,
      });
    }
  }

  private updateAmbientParticlesAndWrecks(dt: number): void {
    // Update bouncing brass casings settling permanently onto the airfield ground
    for (const c of this.casings) {
      if (c.settled) continue;
      c.x = clamp(c.x + c.vx * dt, 14, this.worldWidth - 14);
      c.y = clamp(c.y + c.vy * dt, 14, this.worldHeight - 14);
      c.angle += c.vAngle * dt;
      c.vz -= 290 * dt;
      c.z += c.vz * dt;
      if (c.z <= 0) {
        c.z = 0;
        if (c.bounces < 2 && Math.abs(c.vz) > 22) {
          c.vz = -c.vz * 0.42;
          c.vx *= 0.58;
          c.vy *= 0.58;
          c.vAngle *= 0.55;
          c.bounces++;
        } else {
          c.vx = 0;
          c.vy = 0;
          c.vz = 0;
          c.vAngle = 0;
          c.settled = true;
        }
      }
    }

    // Update brief dynamic explosion light flashes
    for (let i = this.explosionLights.length - 1; i >= 0; i--) {
      this.explosionLights[i].life -= dt;
      if (this.explosionLights[i].life <= 0) {
        this.explosionLights.splice(i, 1);
      }
    }

    // Lingering embers & dark smoke from burning blast craters (barrels & planes)
    for (const sc of this.scorches) {
      if (sc.burnTimer <= 0) continue;
      sc.burnTimer -= dt;
      sc.smokeTick -= dt;
      if (sc.smokeTick <= 0) {
        sc.smokeTick = 0.14 + Math.random() * 0.14;
        const isSpark = Math.random() < 0.45;
        this.particles.push({
          x: sc.x + (Math.random() - 0.5) * sc.radius * 0.7,
          y: sc.y + (Math.random() - 0.5) * sc.radius * 0.7,
          vx: (Math.random() - 0.5) * 18 + 6,
          vy: -14 - Math.random() * 24,
          size: isSpark ? 2.5 + Math.random() * 2 : 5 + Math.random() * 5,
          color: isSpark
            ? Math.random() < 0.5
              ? '#fb923c'
              : '#fef08a'
            : '#1e293b',
          alpha: isSpark ? 0.92 : 0.5,
          life: isSpark ? 0.34 + Math.random() * 0.25 : 0.75 + Math.random() * 0.4,
          maxLife: isSpark ? 0.6 : 1.15,
          drag: 0.96,
        });
      }
    }

    // Exploded oil barrel wrecks emit occasional subtle wisps of smoke or tiny embers all mission long
    for (const b of this.barrels) {
      if (b.state !== 'exploded') continue;
      b.smokeTimer -= dt;
      if (b.smokeTimer <= 0) {
        b.smokeTimer = 0.75 + Math.random() * 1.1;
        const isEmber = Math.random() < 0.32;
        this.particles.push({
          x: b.x + (Math.random() - 0.5) * 12,
          y: b.y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 10 + 4,
          vy: isEmber ? -18 - Math.random() * 14 : -10 - Math.random() * 12,
          size: isEmber ? 2 : 4 + Math.random() * 3,
          color: isEmber ? '#fb923c' : '#334155',
          alpha: isEmber ? 0.78 : 0.36,
          life: isEmber ? 0.42 : 0.95,
          maxLife: isEmber ? 0.42 : 0.95,
          drag: 0.97,
        });
      }
    }

    // Destroyed aircraft emit continual subtle pixel flames, drifting embers & wisps of smoke
    for (const a of this.aircraft) {
      if (a.state !== 'destroyed') continue;
      a.smokeTimer -= dt;
      if (a.smokeTimer <= 0) {
        a.smokeTimer = 0.09 + Math.random() * 0.08;
        const r = Math.random();
        const isFire = r < 0.45;
        const isEmber = r >= 0.45 && r < 0.7;
        this.particles.push({
          x: a.x + (Math.random() - 0.5) * 48,
          y: a.y + (Math.random() - 0.5) * 26,
          vx: (Math.random() - 0.5) * 18 + 9,
          vy: isEmber ? -26 - Math.random() * 32 : -15 - Math.random() * 22,
          size: isEmber ? 2 : isFire ? 3 + Math.random() * 3 : 6 + Math.random() * 5,
          color: isEmber
            ? '#fef08a'
            : isFire
              ? Math.random() < 0.5
                ? '#fb923c'
                : '#facc15'
              : Math.random() < 0.5
                ? '#1e293b'
                : '#334155',
          alpha: isFire || isEmber ? 0.92 : 0.52,
          life: isEmber ? 0.62 : isFire ? 0.35 : 0.95,
          maxLife: isEmber ? 0.62 : isFire ? 0.35 : 0.95,
          drag: 0.97,
        });
      }
    }

    // Destroyed MG bunkers emit continual dark smoke plumes & occasional glowing timber embers
    for (const bk of this.bunkers) {
      if (bk.state !== 'destroyed') continue;
      bk.smokeTimer -= dt;
      if (bk.smokeTimer <= 0) {
        bk.smokeTimer = 0.12 + Math.random() * 0.1;
        const bx = bk.x + bk.w / 2;
        const by = bk.y + bk.h / 2;
        const isEmber = Math.random() < 0.35;
        this.particles.push({
          x: bx + (Math.random() - 0.5) * 34,
          y: by + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.5) * 16 + 7,
          vy: isEmber ? -22 - Math.random() * 24 : -14 - Math.random() * 20,
          size: isEmber ? 2.2 : 5 + Math.random() * 5,
          color: isEmber
            ? Math.random() < 0.5
              ? '#fb923c'
              : '#fde047'
            : Math.random() < 0.5
              ? '#1e293b'
              : '#334155',
          alpha: isEmber ? 0.9 : 0.5,
          life: isEmber ? 0.52 : 0.95,
          maxLife: isEmber ? 0.52 : 0.95,
          drag: 0.97,
        });
      }
    }

    // Level 5: drifting fire embers blowing westward from the burning Yangmingbao Airfield in the east
    if (this.currentLevel.terrainStyle === 'roadblock_defense') {
      this.emberSpawnTimer -= dt;
      if (this.emberSpawnTimer <= 0) {
        this.emberSpawnTimer = 0.16 + Math.random() * 0.22;
        this.particles.push({
          x: this.worldWidth - 4,
          y: 40 + Math.random() * (this.worldHeight - 80),
          vx: -38 - Math.random() * 44,
          vy: (Math.random() - 0.5) * 18 - 6,
          size: 1.8 + Math.random() * 1.8,
          color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
          alpha: 0.78,
          life: 1.8 + Math.random() * 1.2,
          maxLife: 3.0,
          drag: 0.995,
        });
      }
    }

    // Level 6: burning airfield wreckage plumes + fire embers blowing eastward from left edge!
    for (const wreck of this.burningWrecks) {
      wreck.smokeTimer -= dt;
      if (wreck.smokeTimer <= 0) {
        wreck.smokeTimer = 0.11 + Math.random() * 0.1;
        const r = Math.random();
        const isFire = r < 0.42;
        const isEmber = r >= 0.42 && r < 0.68;
        this.particles.push({
          x: wreck.x + (Math.random() - 0.5) * wreck.radius * 0.9,
          y: wreck.y + (Math.random() - 0.5) * wreck.radius * 0.7,
          vx: 14 + Math.random() * 22,
          vy: isEmber ? -24 - Math.random() * 26 : -14 - Math.random() * 18,
          size: isEmber ? 2 : isFire ? 3.5 + Math.random() * 3 : 6 + Math.random() * 5,
          color: isEmber
            ? '#fef08a'
            : isFire
              ? Math.random() < 0.5
                ? '#fb923c'
                : '#f97316'
              : Math.random() < 0.5
                ? '#1e293b'
                : '#334155',
          alpha: isFire || isEmber ? 0.9 : 0.48,
          life: isEmber ? 0.65 : isFire ? 0.36 : 1.05,
          maxLife: isEmber ? 0.65 : isFire ? 0.36 : 1.05,
          drag: 0.97,
        });
      }
    }
    if (this.currentLevel.terrainStyle === 'fire_breakout') {
      this.emberSpawnTimer -= dt;
      if (this.emberSpawnTimer <= 0) {
        this.emberSpawnTimer = 0.14 + Math.random() * 0.18;
        this.particles.push({
          x: 6,
          y: 45 + Math.random() * (this.worldHeight - 90),
          vx: 42 + Math.random() * 52,
          vy: (Math.random() - 0.5) * 20 - 8,
          size: 2 + Math.random() * 1.8,
          color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
          alpha: 0.82,
          life: 1.8 + Math.random() * 1.2,
          maxLife: 3.0,
          drag: 0.995,
        });
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const damp = Math.pow(pt.drag, dt * 60);
      pt.vx *= damp;
      pt.vy *= damp;
      pt.alpha = clamp(pt.life / pt.maxLife, 0, 1);
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.waves.splice(i, 1);
        continue;
      }
      const progress = 1 - w.life / w.maxLife;
      w.radius = 8 + (w.maxRadius - 8) * (1 - Math.pow(1 - progress, 2));
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y -= 24 * dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private updateShake(dt: number): void {
    if (this.shakeMagnitude > 0.1) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMagnitude;
      this.shakeMagnitude = Math.max(0, this.shakeMagnitude - dt * 28);
    } else {
      this.shakeMagnitude = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }
}
