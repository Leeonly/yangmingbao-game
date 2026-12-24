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
  instantiateDefenseBridge,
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
  ArmoredTruck,
  Barrel,
  BloodDecal,
  Bullet,
  BulletWeaponKind,
  Bunker,
  BurningWreck,
  CoreIntelBox,
  DefenseBridge,
  DogPost,
  EndlessBestRecord,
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
  SpeechBubble,
  Vec2,
  WireBreachNode,
  WoundedAlly,
} from './types';
import {
  isLevelUnlockedInSave,
  loadSave,
  recordEndlessResult,
  saveMuteSetting,
} from '../save';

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
export const MELEE_SLASH_COOLDOWN = 0.45;
export const MELEE_SLASH_DURATION = 0.22;
export const MELEE_STAGGER_DURATION = 0.42;
export const CORPSE_WEAPON_RANGE = 48;
export const WIRE_CUT_DURATION = 2.2; // Hold E for 2.2 seconds to cut perimeter barbed wire
export const WIRE_CUT_RANGE = 42;
export const BUNKER_PLANT_RANGE = 44;
export const BUNKER_FUSE_DURATION = 3.0; // 3-second countdown after arming bunker charge
export const ROLL_DURATION = 0.24;
export const ROLL_COOLDOWN = 1.5;
export const RELOAD_DURATION = 1.3;
export const GUNSHOT_ALERT_RADIUS = 320;
export const PROXIMITY_SENSE_RADIUS = 0; // Disabled 360° close-quarters intuition ring
export const COLLISION_ALERT_RADIUS = 20; // True physical face-to-face overlap radius (< 20px)
export const REAR_STEALTH_ANGLE_MIN = (Math.PI * 2) / 3; // Rear 120° stealth backstab sector (±60° from straight behind)
export const MAX_SUSPICION_GAIN_PER_SEC = 0.92; // Hard lock: max +92/100 per sec (~1.09s from 0 to "!")
export const ENEMY_SMOOTH_TURN_SPEED = 6.3; // Smooth ~0.5s 180° rotation speed (rad/s)
export const RUN_FOOTSTEP_RADIUS = 88; // Running footsteps investigation range (non-rear only, "?" only)
export const SNEAK_FOOTSTEP_RADIUS = 0; // Crouch / slow-walk footsteps are silent
export const ROLL_LAND_SOUND_RADIUS = 135; // Land roll takeoff / landing acoustic investigation radius ("?" only)
export const GRENADE_HEAR_RADIUS = 650; // Screen-wide grenade & barrel explosion hearing radius
export const TAKEDOWN_RANGE = 54;
export const ASSASSINATION_PROMPT_RANGE = 65; // Rear 120° stealth assassination visual indicator & strike range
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

/** Crisp constant-rate angular turn helper (~20 rad/s turns 180° in ~0.157s). */
function rotateToward(current: number, target: number, maxStep: number): number {
  const diff = angleDiff(current, target);
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  crouchHeld: boolean;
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
  // Mobile touch controls state (inert on desktop)
  touchActive: boolean;
  joyX: number;
  joyY: number;
  joyMagnitude: number;
  touchManualAimActive: boolean;
  touchManualAimTimer: number;
}

export class GameEngine {
  public viewWidth = VIEWPORT_WIDTH;
  public viewHeight = VIEWPORT_HEIGHT;
  public cameraX = 0;
  public cameraY = 0;
  private lastViewportCssW = VIEWPORT_WIDTH;
  private lastViewportCssH = VIEWPORT_HEIGHT;
  private lastViewportIsTouch = false;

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
  public defenseBridge: DefenseBridge | null = null;
  public armoredTruck: ArmoredTruck | null = null;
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
  public speechBubbles: SpeechBubble[] = [];
  private speechCooldowns: Map<string, number> = new Map();
  private nextSpeechBubbleId = 1;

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
  public openingTipActive = false;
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

  // Level 5: 90s highway defense + wooden bridge + armored truck state
  public defenseCountdown = 0;
  public defenseBreaches = 0;
  public courierSpawned = false;
  public courierKilled = false;
  public coreIntelDropped = true;
  public ammoDepotCandidate = false;
  public armoredTruckSpawned = false;
  public armoredTruckDestroyed = false;
  public truckBombCandidate = false;
  private ricochetHintCooldown = 0;
  private artilleryTimer = 3.2;
  private emberSpawnTimer = 0;

  // Level 6: Fire breakout + advancing fire front + wounded ally escort + 15s riverbank hold state
  public allyAssistCandidate = false;
  public fireFrontX = -100;
  private fireBurnTimer = 0;
  private fireParticleTimer = 0;
  public riverHoldActive = false;
  public riverHoldCountdown = 0;
  private riverHoldWaveTimer = 0;
  private lastRiverHoldBeepSec = 6;
  private nextMortarId = 1;
  private mortarSpawnTimer = 5.5;
  private breakoutStartRadioPlayed = false;
  private allyLagRadioPlayed = false;
  private blockadeBrokenRadioPlayed = false;
  private riverWaitNoticeCooldown = 0;

  // Level 7: Endless Last Stand state
  public endlessWave = 1;
  public endlessBest: EndlessBestRecord = { bestTime: 0, bestKills: 0, bestWave: 1 };
  public endlessNewRecord = false;
  private endlessBarrelTimer = 28;

  public takedownCandidate: Enemy | null = null;
  public assassinationCandidate: Enemy | null = null;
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
  public corpseWeaponCandidate: Enemy | null = null;
  public weaponToastText: string | null = null;
  private weaponToastTimer = 0;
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
  private runSoundTimer = 0;
  private lastCountdownBeepSec = 11;
  private hudCallback: ((snap: HudSnapshot) => void) | null = null;
  private lastHudPush = 0;

  public input: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    crouchHeld: false,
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
    touchActive: false,
    joyX: 0,
    joyY: 0,
    joyMagnitude: 0,
    touchManualAimActive: false,
    touchManualAimTimer: 0,
  };

  public resetTouchInputs(): void {
    this.input.joyX = 0;
    this.input.joyY = 0;
    this.input.joyMagnitude = 0;
    this.input.touchManualAimActive = false;
    this.input.touchManualAimTimer = 0;
    this.input.mouseDown = false;
    this.input.eHeld = false;
  }

  public setViewportSize(cssWidth: number, cssHeight: number, isTouchDevice: boolean): void {
    if (cssWidth <= 0 || cssHeight <= 0) return;
    this.lastViewportCssW = cssWidth;
    this.lastViewportCssH = cssHeight;
    this.lastViewportIsTouch = isTouchDevice;

    const refWorldW = Math.min(VIEWPORT_WIDTH, this.worldWidth);
    const refWorldH = this.worldHeight;
    // Aspect-preserving cover scale: fills 100% of screen with zero black bars & zero stretching
    const baseCoverScale = Math.max(cssWidth / refWorldW, cssHeight / refWorldH);
    let desiredScale = baseCoverScale;
    if (isTouchDevice) {
      // On mobile screens, zoom in slightly so pixel sprites remain crisp & substantial while keeping >= 440 world height
      const minMobileZoom = cssWidth / 1000;
      const maxMobileZoom = cssHeight / 440;
      desiredScale = Math.max(baseCoverScale, Math.min(minMobileZoom, maxMobileZoom));
    }

    this.viewWidth = Math.min(this.worldWidth, cssWidth / desiredScale);
    this.viewHeight = Math.min(this.worldHeight, cssHeight / desiredScale);

    const maxCamX = Math.max(0, this.worldWidth - this.viewWidth);
    const maxCamY = Math.max(0, this.worldHeight - this.viewHeight);
    if (this.player) {
      const leadX = this.isEscortLevel() ? this.viewWidth * 0.42 : this.viewWidth * 0.5;
      this.cameraX = clamp(this.player.x - leadX, 0, maxCamX);
      this.cameraY = clamp(this.player.y - this.viewHeight * 0.5, 0, maxCamY);
    } else {
      this.cameraX = clamp(this.cameraX, 0, maxCamX);
      this.cameraY = clamp(this.cameraY, 0, maxCamY);
    }
    this.input.mouseX = this.input.mouseScreenX + this.cameraX;
    this.input.mouseY = this.input.mouseScreenY + this.cameraY;
  }

  public get worldWidth(): number {
    return this.currentLevel.mapSize.width;
  }

  public get worldHeight(): number {
    return this.currentLevel.mapSize.height;
  }

  constructor(onHudUpdate?: (snap: HudSnapshot) => void) {
    this.hudCallback = onHudUpdate ?? null;
    const saved = loadSave();
    soundEngine.setMuted(saved.settings.isMuted);
    const startId = Math.max(1, Math.min(6, saved.unlockedLevel));
    this.currentLevel = getLevelById(startId);
    this.resetWorld('TITLE');
  }

  private createInitialPlayer(): Player {
    const spawn = this.currentLevel.playerSpawn;
    const maxGrenades = this.currentLevel.playerMaxGrenades ?? 0;
    const magSize = this.currentLevel.playerMagSize ?? 8;
    const startReserve = this.currentLevel.playerStartAmmo ?? 24;
    const maxReserve = this.currentLevel.playerMaxAmmo ?? 40;
    const initMode =
      this.currentLevel.combatMode ??
      (this.currentLevel.allowShooting === false ? 'recon_only' : 'firearm');
    const startsWithFirearm = this.currentLevel.id !== 1 && initMode === 'firearm';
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
      magAmmo: startsWithFirearm ? magSize : 0,
      magSize,
      ammoReserve: startsWithFirearm ? startReserve : 0,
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
      meleeDuration: MELEE_SLASH_DURATION,
      meleeAngle: 0,
      meleeSwingDir: 1,
      meleeIsAssassination: false,
      hasFirearm: startsWithFirearm,
      capturedWeapon: false,
      plantingAircraftId: null,
      markingReconId: null,
      rapidFireTimer: 0,
      inSorghum: false,
      inWater: false,
      sneaking: false,
      waterNoiseTimer: 0,
      vx: 0,
      vy: 0,
      rollRecoverTimer: 0,
    };
  }

  public isDefenseLevel(): boolean {
    return Boolean(this.currentLevel.defenseDuration && this.currentLevel.defenseDuration > 0);
  }

  public isEscortLevel(): boolean {
    return Boolean(this.currentLevel.woundedAllySpawn);
  }

  public isEndlessLevel(): boolean {
    return Boolean(this.currentLevel.isEndless);
  }

  private loadEndlessBest(): EndlessBestRecord {
    const saved = loadSave().endlessBest;
    return {
      bestTime: saved.bestSurvivalSeconds,
      bestKills: saved.bestKills,
      bestWave: saved.bestWave,
    };
  }

  private recordEndlessBest(): void {
    const { save, isNewRecord } = recordEndlessResult(
      this.elapsedTime,
      this.totalKills,
      this.endlessWave
    );
    this.endlessBest = {
      bestTime: save.endlessBest.bestSurvivalSeconds,
      bestKills: save.endlessBest.bestKills,
      bestWave: save.endlessBest.bestWave,
    };
    this.endlessNewRecord = isNewRecord;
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
    this.defenseBridge = instantiateDefenseBridge(lvl);
    this.armoredTruck = null;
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
    this.setViewportSize(
      this.lastViewportCssW,
      this.lastViewportCssH,
      this.lastViewportIsTouch
    );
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
    this.speechBubbles = [];
    this.speechCooldowns.clear();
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
    this.openingTipActive = nextPhase === 'PLAYING' && lvl.id === 1;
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
    this.armoredTruckSpawned = false;
    this.armoredTruckDestroyed = false;
    this.truckBombCandidate = false;
    this.ricochetHintCooldown = 0;
    this.artilleryTimer = 3.2;
    this.emberSpawnTimer = 0;
    this.allyAssistCandidate = false;
    this.fireFrontX = lvl.advancingFireFront ? lvl.advancingFireFront.startX : -100;
    this.fireBurnTimer = 0;
    this.fireParticleTimer = 0;
    this.riverHoldActive = false;
    this.riverHoldCountdown = lvl.riverHoldDuration ?? 0;
    this.riverHoldWaveTimer = 0;
    this.lastRiverHoldBeepSec = 6;
    this.mortarSpawnTimer = 5.5;
    this.breakoutStartRadioPlayed = false;
    this.allyLagRadioPlayed = false;
    this.blockadeBrokenRadioPlayed = false;
    this.riverWaitNoticeCooldown = 0;
    this.endlessWave = 1;
    this.endlessBest = this.loadEndlessBest();
    this.endlessNewRecord = false;
    this.endlessBarrelTimer = 28;
    this.takedownCandidate = null;
    this.assassinationCandidate = null;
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
    this.corpseWeaponCandidate = null;
    this.weaponToastText = null;
    this.weaponToastTimer = 0;
    this.searchlightExposure = 0;
    this.plantTickAccum = 0;
    this.wireSnipTickAccum = 0;
    this.bombBeepAccum = 0;
    this.bunkerBeepAccum = 0;
    this.lastCountdownBeepSec = 11;
    this.input.eJustPressed = false;
    this.input.shiftJustPressed = false;
    this.input.grenadeJustPressed = false;
    this.input.reloadJustPressed = false;
    this.input.mouseDown = false;
    this.input.eHeld = false;
    this.input.joyX = 0;
    this.input.joyY = 0;
    this.input.joyMagnitude = 0;
    this.input.touchManualAimActive = false;
    this.input.touchManualAimTimer = 0;

    // Level 5 (Roadblock Defense), Level 6 (Fire Breakout), & Level 7 (Endless) begin immediately in combat!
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
      } else if (this.isEndlessLevel()) {
        for (const e of this.enemies) {
          e.state = 'alert';
          e.suspicion = 1;
          e.fireCooldown = 0.75 + Math.random() * 0.45;
        }
        this.activateReinforcements(3.6);
      }
    }

    this.syncObjectives();
    this.pushHud(true);
  }

  public loadLevel(levelId: number, nextPhase: GamePhase = 'PLAYING'): boolean {
    const target = getLevelById(levelId);
    const saved = loadSave();
    if (
      nextPhase === 'PLAYING' &&
      (!target.playable || !isLevelUnlockedInSave(target.id, saved))
    ) {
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
    this.resetWorld('TITLE');
    soundEngine.setBgmPaused(false);
    this.syncBgmMode();
  }

  public syncFromResetSave(): void {
    soundEngine.setMuted(false);
    soundEngine.setBgmPaused(true);
    this.currentLevel = getLevelById(1);
    this.endlessBest = this.loadEndlessBest();
    this.endlessNewRecord = false;
    this.resetWorld('TITLE');
  }

  public advanceToNextLevel(): { started: boolean; nextLevel: LevelConfig | null } {
    const next = getNextLevel(this.currentLevel.id);
    const saved = loadSave();
    if (next && next.playable && isLevelUnlockedInSave(next.id, saved)) {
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
    if (this.phase === 'PLAYING' || this.phase === 'TITLE') {
      soundEngine.setBgmPaused(false);
      this.syncBgmMode();
    }
  }

  public dismissOpeningTip(): void {
    if (!this.openingTipActive) return;
    this.openingTipActive = false;
    this.input.eJustPressed = false;
    this.input.shiftJustPressed = false;
    this.input.grenadeJustPressed = false;
    this.input.reloadJustPressed = false;
    this.input.mouseDown = false;
    this.unlockAudio();
    this.pushHud(true);
  }

  public togglePause(): void {
    if (this.openingTipActive) return;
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
    saveMuteSetting(muted);
    this.pushHud(true);
    return muted;
  }

  public toggleBgmMute(): boolean {
    const bgmMuted = soundEngine.toggleBgmMute();
    if (!bgmMuted && (this.phase === 'PLAYING' || this.phase === 'TITLE')) {
      soundEngine.setBgmPaused(false);
      this.syncBgmMode();
    }
    this.pushHud(true);
    return bgmMuted;
  }

  private syncBgmMode(): void {
    if (this.phase === 'TITLE') {
      soundEngine.setBgmMode('STEALTH');
      return;
    }
    if (this.phase !== 'PLAYING') return;

    const anyEnemyAlerted = this.enemies.some(
      (e) => e.alive && (e.state === 'alert' || e.suspicion >= 1)
    );

    if (
      (this.extractionCountdownActive && this.extractionCountdown <= 15) ||
      (this.isDefenseLevel() &&
        (this.defenseCountdown <= 15 || Boolean(this.armoredTruck && this.armoredTruck.alive))) ||
      (this.isEscortLevel() &&
        (this.riverHoldActive ||
          this.player.x >= 980 ||
          (this.woundedAlly !== null && this.woundedAlly.hp <= 2))) ||
      (this.isEndlessLevel() && this.endlessWave >= 4)
    ) {
      soundEngine.setBgmMode('URGENT');
    } else if (
      this.alertStatus === 'ALERT' ||
      anyEnemyAlerted ||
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
      } else if (obj.id === 'obj_endless_survive') {
        obj.current = this.totalKills;
        obj.target = Math.max(10, this.endlessWave * 10);
        obj.completed = false;
        obj.badgeText = `第${this.endlessWave}波`;
      } else if (obj.id === 'obj_escort_ally') {
        const ally = this.woundedAlly;
        const allyInExt = ally ? pointInRect(ally.x, ally.y, extZone) : false;
        const bothInExt = inExtraction && allyInExt;
        const hasRiverHold = Boolean(this.currentLevel.riverHoldDuration);
        const holdDone = hasRiverHold
          ? this.riverHoldActive && this.riverHoldCountdown <= 0
          : bothInExt;
        obj.current = ally ? ally.hp : 0;
        obj.target = ally ? ally.maxHp : 5;
        obj.completed = Boolean(ally && ally.hp > 0 && holdDone);
        if (ally) {
          const lagging = dist(this.player.x, this.player.y, ally.x, ally.y) > 250;
          obj.badgeText =
            ally.hp <= 0
              ? '阵亡'
              : ally.kneeling
                ? '半跪按E'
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
          const hasRiverHold = Boolean(this.currentLevel.riverHoldDuration);
          const holdDone = hasRiverHold
            ? Boolean(ally && ally.hp > 0 && this.riverHoldActive && this.riverHoldCountdown <= 0)
            : bothInExt;
          obj.current = holdDone ? 1 : 0;
          obj.completed = holdDone;
          obj.badgeText = holdDone
            ? '全体归队'
            : hasRiverHold && this.riverHoldActive
              ? `死守 ${Math.ceil(this.riverHoldCountdown)}s`
              : inExtraction && !allyInExt
                ? '等林小栓'
                : hasRiverHold
                  ? '东岸死守'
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

  private getInteractPrompt(): HudSnapshot['interactPrompt'] {
    if (this.phase !== 'PLAYING') return null;
    if (this.allyAssistCandidate && this.woundedAlly) {
      return this.woundedAlly.kneeling
        ? { label: '拉起战友', urgent: true, hold: false }
        : { label: '扶战友', urgent: false, hold: false };
    }
    if (this.takedownCandidate) {
      return { label: '暗杀', urgent: true, hold: false };
    }
    if (this.clueCandidate) {
      return { label: '拾情报', urgent: true, hold: false };
    }
    if (this.coreIntelCandidate) {
      return { label: '窃密', urgent: true, hold: false };
    }
    if (this.corpseWeaponCandidate) {
      return {
        label: this.player.hasFirearm ? '缴获弹药' : '缴获武器',
        urgent: !this.player.hasFirearm,
        hold: false,
      };
    }
    if (this.truckBombCandidate) {
      return { label: '贴炸药', urgent: true, hold: false };
    }
    if (this.extractionSignalCandidate) {
      return { label: '发信号', urgent: true, hold: false };
    }
    if (this.generatorCandidate) {
      return { label: '断电源', urgent: true, hold: false };
    }
    if (this.wireCutCandidate) {
      return { label: '按住剪网', urgent: true, hold: true };
    }
    if (this.bunkerPlantCandidate) {
      return { label: '炸碉堡', urgent: true, hold: false };
    }
    if (this.reconCandidate) {
      return { label: '按住标记', urgent: true, hold: true };
    }
    if (this.plantCandidate) {
      return { label: '按住装药', urgent: true, hold: true };
    }
    if (this.barrelCandidate) {
      return { label: '点油桶', urgent: false, hold: false };
    }
    if (this.ammoDepotCandidate) {
      return { label: '补弹药', urgent: false, hold: false };
    }
    return null;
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
      openingTipActive: this.openingTipActive,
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
      hasFirearm: this.player.hasFirearm,
      activeWeaponMode:
        this.player.hasFirearm && this.player.magAmmo > 0 && this.player.reloadTimer <= 0
          ? 'firearm'
          : 'melee',
      assassinationReady: this.assassinationCandidate !== null,
      capturedWeapon: this.player.capturedWeapon,
      weaponToastText: this.weaponToastText,
      bridgeDestroyed: this.roadblockBridge?.destroyed ?? false,
      hasDefenseBridge: this.defenseBridge !== null,
      defenseBridgeHp: this.defenseBridge?.hp ?? 0,
      defenseBridgeMaxHp: this.defenseBridge?.maxHp ?? 100,
      armoredTruckActive: Boolean(this.armoredTruck && this.armoredTruck.alive),
      armoredTruckHp: this.armoredTruck?.hp ?? 0,
      armoredTruckMaxHp: this.armoredTruck?.maxHp ?? 100,
      armoredTruckDestroyed: this.armoredTruckDestroyed,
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
      allyKneeling: Boolean(this.woundedAlly?.kneeling),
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
      hasFireFront: Boolean(this.currentLevel.advancingFireFront),
      fireFrontX: this.fireFrontX,
      riverHoldActive: this.riverHoldActive,
      riverHoldCountdown: this.riverHoldCountdown,
      riverHoldDuration: this.currentLevel.riverHoldDuration ?? 0,
      isEndlessLevel: this.isEndlessLevel(),
      endlessWave: this.endlessWave,
      endlessBest: { ...this.endlessBest },
      endlessNewRecord: this.endlessNewRecord,
      campaignSummary: this.currentLevel.dialogue.campaignSummary,
      combatMode,
      allowShooting: this.currentLevel.allowShooting !== false,
      inSorghum: this.player.inSorghum,
      inWater: this.player.inWater,
      isRiverLevel: this.currentLevel.terrainStyle === 'river_crossing',
      extractionSignalSent: this.extractionSignalSent,
      coreIntelLabel: this.coreIntelBox.label,
      aliveEnemies: this.getAliveEnemyCount(),
      maxEnemiesCap: this.isEndlessLevel()
        ? Math.min(20, 8 + this.endlessWave * 2)
        : this.currentLevel.reinforcements.maxAliveEnemies,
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
      rollCooldownLeft: this.player.rollCooldown,
      interactPrompt: this.getInteractPrompt(),
      rapidFireLeft: this.player.rapidFireTimer,
      playerNearTopLeft:
        this.player.x - this.cameraX < 310 && this.player.y - this.cameraY < 210,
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

  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    duration = 1.35
  ): void {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: duration,
      maxLife: duration,
    });
  }

  private randomReinforceDelay(): number {
    const { minInterval, maxInterval } = this.currentLevel.reinforcements;
    if (this.isEndlessLevel()) {
      const lo = Math.max(2.6, minInterval - (this.endlessWave - 1) * 0.55);
      const hi = Math.max(4.4, maxInterval - (this.endlessWave - 1) * 0.72);
      return lo + Math.random() * Math.max(0.4, hi - lo);
    }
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
        enemy.lostTargetTimer = 0;
        enemy.stagnantTimer = 0;
        enemy.returningHome = false;
        enemy.disengageGraceTimer = 0;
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

    // Level 1 opening stealth tip card pauses enemy movement & mission timer until dismissed
    if (this.openingTipActive) {
      this.input.eJustPressed = false;
      this.input.shiftJustPressed = false;
      this.input.grenadeJustPressed = false;
      this.input.reloadJustPressed = false;
      this.input.mouseDown = false;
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

    // Decay sandbag & bridge hit flash timers
    for (const o of this.obstacles) {
      if (o.hitFlash > 0) o.hitFlash = Math.max(0, o.hitFlash - dt);
    }
    if (this.defenseBridge && this.defenseBridge.hitFlash > 0) {
      this.defenseBridge.hitFlash = Math.max(0, this.defenseBridge.hitFlash - dt);
    }
    if (this.ricochetHintCooldown > 0) {
      this.ricochetHintCooldown = Math.max(0, this.ricochetHintCooldown - dt);
    }

    this.updateDefenseMode(dt);
    if (this.phase !== 'PLAYING') return;
    this.updateEndlessMode(dt);
    if (this.phase !== 'PLAYING') return;

    this.updatePlayer(dt, solidColliders, visionBlockers);
    this.updateCamera(dt);
    this.updateEscortAndMortars(dt, solidColliders, visionBlockers);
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

    // Sync generic mission objectives & check victory (endless mode has no victory endpoint)
    this.syncObjectives();
    if (
      !this.isEndlessLevel() &&
      this.objectives.filter((o) => !o.optional).every((o) => o.completed)
    ) {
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
        this.triggerPlayerSpeech('loot');
        this.pushHud(true);
      }
    }

    // Level 5 Armored Truck arrival at ~45s remaining
    const truckSpawnAt = this.currentLevel.armoredTruckSpawnTime ?? 0;
    if (truckSpawnAt > 0 && !this.armoredTruckSpawned && this.defenseCountdown <= truckSpawnAt) {
      this.armoredTruckSpawned = true;
      this.armoredTruck = {
        id: 'l5_armored_truck',
        x: this.worldWidth - 36,
        y: 400,
        w: 98,
        h: 54,
        angle: Math.PI,
        hp: 100,
        maxHp: 100,
        speed: 33,
        alive: true,
        hitFlash: 0,
        fireCooldown: 1.5,
        burstRemaining: 0,
        burstTimer: 0,
        muzzleFlash: 0,
        ramCooldown: 0.9,
        smokeTimer: 0,
      };
      soundEngine.playTruckHorn();
      this.addShake(7.5);
      this.showRadioLine(
        '警告！东侧公路驶入日军装甲卡车！正面步枪跳弹，用手榴弹炸侧翼或引爆公路油桶！',
        '营部电台',
        4.6
      );
      this.spawnFloatingText(
        this.worldWidth - 260,
        348,
        '日军装甲卡车来袭！正面跳弹，用手榴弹或油桶摧毁！',
        '#f87171'
      );
      this.pushHud(true);
    }

    this.updateArmoredTruck(dt);
  }

  private updateArmoredTruck(dt: number): void {
    const truck = this.armoredTruck;
    if (!truck || !truck.alive) return;

    if (truck.hitFlash > 0) truck.hitFlash = Math.max(0, truck.hitFlash - dt);
    if (truck.muzzleFlash > 0) truck.muzzleFlash = Math.max(0, truck.muzzleFlash - dt);
    if (truck.fireCooldown > 0) truck.fireCooldown = Math.max(0, truck.fireCooldown - dt);
    if (truck.ramCooldown > 0) truck.ramCooldown = Math.max(0, truck.ramCooldown - dt);

    const stopX = (this.defenseBridge ? this.defenseBridge.x + this.defenseBridge.w : 146) + 54;
    if (truck.x > stopX) {
      // Slows over collapsed roadblock crater!
      const overCrater =
        this.roadblockBridge?.destroyed && truck.x >= 595 && truck.x <= 720;
      const moveSpeed = overCrater ? truck.speed * 0.52 : truck.speed;
      truck.x = Math.max(stopX, truck.x - moveSpeed * dt);

      // Crush any sandbags directly in the armored truck's path
      const truckRect: Rect = {
        x: truck.x - truck.w / 2,
        y: truck.y - truck.h / 2,
        w: truck.w,
        h: truck.h,
      };
      for (const o of this.obstacles) {
        if (o.kind !== 'sandbag' || o.destroyed) continue;
        const overlaps =
          o.x < truckRect.x + truckRect.w &&
          o.x + o.w > truckRect.x &&
          o.y < truckRect.y + truckRect.h &&
          o.y + o.h > truckRect.y;
        if (overlaps) {
          this.damageSandbag(o, o.maxHp + 20, o.x + o.w / 2, o.y + o.h / 2, Math.PI, true);
        }
      }
    } else if (this.defenseBridge && this.defenseBridge.hp > 0 && truck.ramCooldown <= 0) {
      truck.ramCooldown = 2.0;
      this.damageDefenseBridge(16, '装甲卡车冲撞轰击木桥！');
      if (this.phase !== 'PLAYING') return;
    }

    // Engine exhaust / damage smoke
    truck.smokeTimer -= dt;
    if (truck.smokeTimer <= 0) {
      truck.smokeTimer = truck.hp <= 50 ? 0.08 : 0.22;
      this.particles.push({
        x: truck.x + truck.w * 0.44,
        y: truck.y - 12 + (Math.random() - 0.5) * 14,
        vx: 16 + Math.random() * 18,
        vy: -14 - Math.random() * 16,
        size: truck.hp <= 50 ? 5.5 : 3.5,
        color: truck.hp <= 50 ? '#3f3f46' : '#94a3b8',
        alpha: truck.hp <= 50 ? 0.65 : 0.35,
        life: 0.65,
        maxLife: 0.65,
        drag: 0.94,
      });
    }

    // Roof MG turret fires short 3-round bursts at player when within range
    const p = this.player;
    const dToP = dist(truck.x, truck.y, p.x, p.y);
    const aToP = Math.atan2(p.y - truck.y, p.x - truck.x);
    if (truck.burstRemaining > 0) {
      truck.burstTimer -= dt;
      if (truck.burstTimer <= 0) {
        truck.burstRemaining--;
        truck.burstTimer = 0.13;
        truck.muzzleFlash = 0.08;
        const spread = (Math.random() - 0.5) * 0.14;
        const ang = aToP + spread;
        const sx = truck.x - 10 + Math.cos(ang) * 20;
        const sy = truck.y + Math.sin(ang) * 20;
        this.bullets.push({
          id: this.nextBulletId++,
          x: sx,
          y: sy,
          prevX: truck.x - 10,
          prevY: truck.y,
          originX: sx,
          originY: sy,
          vx: Math.cos(ang) * 355,
          vy: Math.sin(ang) * 355,
          fromPlayer: false,
          weaponKind: 'mg',
          damage: 1,
          life: 1.7,
        });
        soundEngine.playEnemyShot(true);
      }
    } else if (dToP <= 410 && truck.fireCooldown <= 0) {
      truck.burstRemaining = 3;
      truck.burstTimer = 0;
      truck.fireCooldown = 2.35;
    }
  }

  public damageDefenseBridge(amount: number, sourceLabel?: string): void {
    const br = this.defenseBridge;
    if (!br || br.hp <= 0 || this.phase !== 'PLAYING') return;
    br.hp = Math.max(0, br.hp - amount);
    br.hitFlash = 0.28;
    this.addShake(6.5);
    soundEngine.playBridgeHit();
    const cx = br.x + br.w / 2;
    const cy = br.y + br.h / 2;
    this.spawnImpactSparks(cx + br.w * 0.35, cy + (Math.random() - 0.5) * 60, '#d97706', 10);
    this.spawnImpactSparks(cx + br.w * 0.35, cy + (Math.random() - 0.5) * 60, '#fde047', 6);
    this.spawnFloatingText(
      cx + 26,
      br.y - 12,
      sourceLabel ? `${sourceLabel} (木桥 ${Math.round(br.hp)}%)` : `木桥受损！耐久 ${Math.round(br.hp)}%`,
      '#f87171'
    );
    if (br.hp <= 0) {
      this.createExplosionVisuals(cx, cy, 118, true);
      soundEngine.playExplosion(true);
      this.defeatReason = '王董堡撤离木桥耐久归零并坍塌，十连主力断绝撤离退路！';
      this.phase = 'DEFEAT';
      soundEngine.playDefeat();
    }
    this.pushHud(true);
  }

  private damageArmoredTruck(amount: number, reasonText?: string): void {
    const truck = this.armoredTruck;
    if (!truck || !truck.alive) return;
    truck.hp = Math.max(0, truck.hp - amount);
    truck.hitFlash = 0.16;
    this.addShake(amount >= 40 ? 9.5 : 3.5);
    this.spawnImpactSparks(truck.x, truck.y, '#fb923c', amount >= 40 ? 16 : 7);
    if (reasonText && truck.hp > 0) {
      this.spawnFloatingText(truck.x, truck.y - 38, `${reasonText} (-${amount})`, '#fde047');
    }
    if (truck.hp <= 0) {
      truck.alive = false;
      this.armoredTruckDestroyed = true;
      this.totalKills += 3;
      this.createExplosionVisuals(truck.x, truck.y, 134, true);
      this.addShake(16);
      soundEngine.playExplosion(true);
      this.spawnFloatingText(truck.x, truck.y - 42, '日军装甲卡车彻底摧毁！', '#4ade80');
      this.showRadioLine('干得漂亮！日军装甲卡车已被炸毁，继续守住木桥！', '营部电台', 3.8);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (dist(truck.x, truck.y, e.x, e.y) <= 118) {
          const knockA = Math.atan2(e.y - truck.y, e.x - truck.x);
          this.damageEnemy(e, 5, knockA);
        }
      }
      this.pushHud(true);
    }
  }

  private updateEndlessMode(dt: number): void {
    if (!this.isEndlessLevel()) return;

    const nextWave = 1 + Math.floor(this.elapsedTime / 30);
    if (nextWave > this.endlessWave) {
      this.endlessWave = nextWave;
      soundEngine.playReinforcementWarning();
      this.addShake(5.5);
      const waveNote =
        nextWave === 2
          ? '第 2 波：敌军重机枪手加入围攻！'
          : nextWave === 3
            ? '第 3 波：日军军官压上！击杀军官夺取补给！'
            : nextWave === 4
              ? '第 4 波：投弹兵与刺刀兵全面合围！死守阵地！'
              : `第 ${nextWave} 波敌军狂潮压上！血战到底！`;
      this.spawnFloatingText(
        this.player.x,
        clamp(this.player.y - 42, 60, this.worldHeight - 60),
        waveNote,
        '#fde047'
      );
      this.showRadioLine(waveNote, '赵崇德营长', 3.6);
      this.pushHud(true);
    }

    // Periodically replenish 1 exploded oil barrel every 30s so tactical blasts stay viable
    this.endlessBarrelTimer -= dt;
    if (this.endlessBarrelTimer <= 0) {
      this.endlessBarrelTimer = 30;
      const exploded = this.barrels.filter((b) => b.state === 'exploded');
      if (exploded.length > 0) {
        const picked = exploded[Math.floor(Math.random() * exploded.length)];
        if (dist(picked.x, picked.y, this.player.x, this.player.y) > 70) {
          picked.state = 'intact';
          picked.igniteTimer = 0;
          picked.chainDepth = 0;
          this.spawnFloatingText(picked.x, picked.y - 22, '新油桶补给到位', '#fb923c');
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    const maxCamX = Math.max(0, this.worldWidth - this.viewWidth);
    const maxCamY = Math.max(0, this.worldHeight - this.viewHeight);
    const smooth = Math.min(1, dt * 8.0);

    if (maxCamX <= 0) {
      this.cameraX = 0;
    } else {
      const leadX = this.isEscortLevel() ? this.viewWidth * 0.42 : this.viewWidth * 0.5;
      const targetCamX = clamp(this.player.x - leadX, 0, maxCamX);
      this.cameraX += (targetCamX - this.cameraX) * smooth;
    }

    if (maxCamY <= 0) {
      this.cameraY = 0;
    } else {
      const targetCamY = clamp(this.player.y - this.viewHeight * 0.5, 0, maxCamY);
      this.cameraY += (targetCamY - this.cameraY) * smooth;
    }

    this.input.mouseX = this.input.mouseScreenX + this.cameraX;
    this.input.mouseY = this.input.mouseScreenY + this.cameraY;
  }

  private updateEscortAndMortars(
    dt: number,
    solidColliders: Rect[],
    visionBlockers: Rect[]
  ): void {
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

    // 0. Advancing Fire Front (Level 6 creeping wall of flames from left airfield)
    const fireCfg = this.currentLevel.advancingFireFront;
    if (fireCfg) {
      this.fireFrontX = Math.min(fireCfg.maxX, this.fireFrontX + fireCfg.speed * dt);
      this.fireParticleTimer -= dt;
      if (this.fireParticleTimer <= 0) {
        this.fireParticleTimer = 0.06;
        for (let k = 0; k < 3; k++) {
          const fy = 26 + Math.random() * (this.worldHeight - 52);
          this.particles.push({
            x: this.fireFrontX - 4 + (Math.random() - 0.5) * 18,
            y: fy,
            vx: 22 + Math.random() * 34,
            vy: -26 - Math.random() * 36,
            size: 3 + Math.random() * 4.5,
            color: Math.random() < 0.45 ? '#fde047' : Math.random() < 0.78 ? '#f97316' : '#dc2626',
            alpha: 0.9,
            life: 0.45 + Math.random() * 0.35,
            maxLife: 0.8,
            drag: 0.94,
          });
        }
      }

      if (this.player.x < this.fireFrontX + 10) {
        this.fireBurnTimer += dt;
        if (this.fireBurnTimer >= 0.85) {
          this.fireBurnTimer = 0;
          if (this.player.invulnTimer <= 0) {
            this.damagePlayer(1);
            this.spawnFloatingText(
              this.player.x,
              this.player.y - 32,
              '烈焰火线灼烧！快向右突围！',
              '#fb923c'
            );
            if (this.phase !== 'PLAYING') return;
          }
        }
      } else {
        this.fireBurnTimer = Math.max(0, this.fireBurnTimer - dt * 1.4);
      }
    }

    // 1. Update Wounded Ally NPC (林小栓) — Smart trailing follow, hazard evasion & cover fire!
    const ally = this.woundedAlly;
    if (ally && ally.hp > 0) {
      if (ally.invulnTimer > 0) ally.invulnTimer = Math.max(0, ally.invulnTimer - dt);
      if (ally.hitFlash > 0) ally.hitFlash = Math.max(0, ally.hitFlash - dt);
      if (ally.boostTimer > 0) ally.boostTimer = Math.max(0, ally.boostTimer - dt);
      if (ally.boostCooldown > 0) ally.boostCooldown = Math.max(0, ally.boostCooldown - dt);
      if (ally.kneelCooldown > 0) ally.kneelCooldown = Math.max(0, ally.kneelCooldown - dt);
      if (ally.coverFireCooldown > 0) {
        ally.coverFireCooldown = Math.max(0, ally.coverFireCooldown - dt);
      }
      if (ally.muzzleFlash > 0) ally.muzzleFlash = Math.max(0, ally.muzzleFlash - dt);
      if (ally.coverShoutCooldown > 0) {
        ally.coverShoutCooldown = Math.max(0, ally.coverShoutCooldown - dt);
      }
      if (ally.lagShoutCooldown > 0) {
        ally.lagShoutCooldown = Math.max(0, ally.lagShoutCooldown - dt);
      }
      if (this.riverWaitNoticeCooldown > 0) {
        this.riverWaitNoticeCooldown = Math.max(0, this.riverWaitNoticeCooldown - dt);
      }

      // Check fire front threatening ally
      if (fireCfg && ally.x < this.fireFrontX + 12) {
        if (!ally.kneeling) {
          ally.x = Math.min(this.worldWidth - 20, ally.x + 26 * dt);
        }
        if (ally.x < this.fireFrontX - 6 && ally.invulnTimer <= 0) {
          this.damageWoundedAlly(1);
          if (this.phase !== 'PLAYING') return;
        }
      }

      // Check nearby enemies threatening the wounded ally & close threats to player
      let nearestEnemyDist = Infinity;
      let nearestEnemyToPlayer: Enemy | null = null;
      let nearestEnemyToPlayerDist = Infinity;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = dist(ally.x, ally.y, e.x, e.y);
        if (d < nearestEnemyDist) nearestEnemyDist = d;
        // Close-quarters enemy hit on unattended wounded ally
        if (d <= e.radius + ally.radius + 10 && ally.invulnTimer <= 0) {
          this.damageWoundedAlly(1);
          if (this.phase !== 'PLAYING') return;
        }
        const dp = dist(this.player.x, this.player.y, e.x, e.y);
        if (dp < nearestEnemyToPlayerDist) {
          nearestEnemyToPlayerDist = dp;
          nearestEnemyToPlayer = e;
        }
      }

      // Crouches defensively when enemy closes in (unless player is actively assisting him)
      ally.crouching = nearestEnemyDist < 148 && ally.boostTimer <= 0;

      const extZone = this.currentLevel.extractionZone;
      const playerInExt = pointInRect(this.player.x, this.player.y, extZone);
      const allyInExt = pointInRect(ally.x, ally.y, extZone);
      const dToPlayer = dist(ally.x, ally.y, this.player.x, this.player.y);

      // Lagging behind or kneeling callout + radio prompt
      if (ally.kneeling) {
        if (ally.lagShoutCooldown <= 0) {
          ally.lagShoutCooldown = 4.2;
          this.spawnFloatingText(ally.x, ally.y - 28, '喘不过气了…快按 E 拉我一把！', '#fde047');
        }
      } else if (dToPlayer > 255 && !allyInExt) {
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
          ally.kneeling
            ? `${ally.name}半跪在路上！回去按 E 拉起他！`
            : `掩护${ally.name}进入河岸接应点！`,
          '#4ade80'
        );
      }

      // Trigger 15-second Riverbank Hold once both player and ally reach the Hutuo River extraction zone!
      const riverHoldDur = this.currentLevel.riverHoldDuration ?? 0;
      if (riverHoldDur > 0 && playerInExt && allyInExt && !this.riverHoldActive) {
        this.riverHoldActive = true;
        this.riverHoldCountdown = riverHoldDur;
        this.riverHoldWaveTimer = 1.3;
        this.lastRiverHoldBeepSec = 6;
        ally.kneeling = false;
        soundEngine.playAlarmSiren();
        this.addShake(6.5);
        this.showRadioLine(
          '全员抵达滹沱河岸！接应木船正在靠岸，死守河岸 15 秒击退反扑日军！',
          '营部电台',
          4.5
        );
        this.spawnFloatingText(
          this.player.x - 40,
          this.player.y - 38,
          '死守河岸 15 秒！等待接应船靠岸！',
          '#fbbf24'
        );
        this.pushHud(true);
      }

      // Throttled Ally Tactical Decision (every 0.25~0.32s): safe trailing spot + mortar/grenade dodge
      ally.aiDecisionTimer -= dt;
      if (ally.aiDecisionTimer <= 0) {
        ally.aiDecisionTimer = 0.25 + Math.random() * 0.07;

        // 1) Hazard check: evade BOTH mortar red circles AND active hand grenades!
        let escapeVx = 0;
        let escapeVy = 0;
        for (const m of this.mortarStrikes) {
          const dm = dist(ally.x, ally.y, m.x, m.y);
          if (dm < m.radius + 24) {
            const awayA = dm > 2 ? Math.atan2(ally.y - m.y, ally.x - m.x) : 0;
            escapeVx += Math.cos(awayA);
            escapeVy += Math.sin(awayA);
          }
        }
        for (const g of this.grenades) {
          const dg = dist(ally.x, ally.y, g.targetX, g.targetY);
          if (dg < g.blastRadius + 24) {
            const awayA = dg > 2 ? Math.atan2(ally.y - g.targetY, ally.x - g.targetX) : 0;
            escapeVx += Math.cos(awayA);
            escapeVy += Math.sin(awayA);
          }
        }
        const escLen = Math.hypot(escapeVx, escapeVy);
        if (escLen > 0.01) {
          // Bias slightly east if fire front is close behind
          let dx = escapeVx / escLen;
          let dy = escapeVy / escLen;
          if (fireCfg && ally.x < this.fireFrontX + 90 && dx < 0) {
            dx = 0.35;
            const n = Math.hypot(dx, dy) || 1;
            dx /= n;
            dy /= n;
          }
          ally.cachedDodgeDir = { x: dx, y: dy };
        } else {
          ally.cachedDodgeDir = null;
        }

        // 2) Smart trailing position behind player's aim line so ally never blocks muzzle!
        if (playerInExt) {
          ally.cachedFollowPos = {
            x: extZone.x + extZone.w * 0.56,
            y: clamp(this.player.y + (this.player.y > 400 ? -42 : 42), extZone.y + 30, extZone.y + extZone.h - 30),
          };
        } else {
          const backAngle = this.player.angle + Math.PI;
          const sideAngle = backAngle + (this.player.y > 400 ? -Math.PI * 0.45 : Math.PI * 0.45);
          let fx = this.player.x + Math.cos(backAngle) * 52 + Math.cos(sideAngle) * 24;
          let fy = this.player.y + Math.sin(backAngle) * 52 + Math.sin(sideAngle) * 24;
          if (fireCfg && fx < this.fireFrontX + 48) {
            fx = Math.max(this.fireFrontX + 54, this.player.x - 10);
          }
          ally.cachedFollowPos = {
            x: clamp(fx, 32, this.worldWidth - 32),
            y: clamp(fy, 32, this.worldHeight - 32),
          };
        }
      }

      // 3) Cover Fire Support: when player is reloading OR pressed by close/bayonet enemies, ally shoots to cover!
      const playerNeedsCover =
        this.player.reloadTimer > 0 ||
        (nearestEnemyToPlayer !== null &&
          (nearestEnemyToPlayerDist <= 165 || nearestEnemyToPlayer.kind === 'bayonet'));
      if (!ally.kneeling && ally.coverFireCooldown <= 0 && (playerNeedsCover || nearestEnemyDist <= 185)) {
        let bestTarget: Enemy | null = null;
        let bestScore = Infinity;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const dAlly = dist(ally.x, ally.y, e.x, e.y);
          if (dAlly > 295) continue;
          if (!hasLineOfSight(ally.x, ally.y, e.x, e.y, visionBlockers)) continue;
          const dPl = dist(this.player.x, this.player.y, e.x, e.y);
          // Strongly prioritize bayonet troopers or enemies right next to the player
          const priorityBonus = e.kind === 'bayonet' || e.reloadRushTimer > 0 ? -95 : 0;
          const score = dPl + dAlly * 0.35 + priorityBonus;
          if (score < bestScore) {
            bestScore = score;
            bestTarget = e;
          }
        }
        if (bestTarget) {
          const aimA = Math.atan2(bestTarget.y - ally.y, bestTarget.x - ally.x);
          ally.angle = aimA;
          ally.muzzleFlash = 0.1;
          ally.coverFireCooldown = this.player.reloadTimer > 0 ? 0.78 : 1.18;
          const spread = (Math.random() - 0.5) * 0.08;
          const sx = ally.x + Math.cos(aimA) * 14;
          const sy = ally.y + Math.sin(aimA) * 14;
          this.bullets.push({
            id: this.nextBulletId++,
            x: sx,
            y: sy,
            prevX: ally.x,
            prevY: ally.y,
            originX: sx,
            originY: sy,
            vx: Math.cos(aimA + spread) * 620,
            vy: Math.sin(aimA + spread) * 620,
            fromPlayer: true,
            weaponKind: 'pistol',
            damage: 1,
            life: 0.72,
          });
          soundEngine.playEnemyShot(false);
          if (ally.coverShoutCooldown <= 0) {
            ally.coverShoutCooldown = 4.6;
            const shout =
              this.player.reloadTimer > 0
                ? '你换弹，我来掩护！'
                : bestTarget.kind === 'bayonet' || bestTarget.reloadRushTimer > 0
                  ? '小心刺刀，我掩护你！'
                  : '掩护射击！';
            this.spawnFloatingText(ally.x, ally.y - 26, shout, '#7dd3fc');
          }
        }
      }

      const targetX = ally.cachedFollowPos
        ? ally.cachedFollowPos.x
        : playerInExt
          ? extZone.x + extZone.w * 0.48
          : this.player.x;
      const targetY = ally.cachedFollowPos
        ? ally.cachedFollowPos.y
        : playerInExt
          ? extZone.y + extZone.h * 0.5
          : this.player.y;
      const distToTarget = dist(ally.x, ally.y, targetX, targetY);

      const dodgeAngle = ally.cachedDodgeDir
        ? Math.atan2(ally.cachedDodgeDir.y, ally.cachedDodgeDir.x)
        : null;

      const shouldMove =
        !ally.kneeling && (dodgeAngle !== null || distToTarget > (playerInExt ? 16 : 26));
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
        const dodgeMult = dodgeAngle !== null ? 1.25 : 1.0;
        const boostMult = ally.boostTimer > 0 ? 1.45 : ally.crouching ? 0.72 : 1.0;
        const waterMult = inWater ? 0.78 : 1.0;
        const spd = ally.speed * boostMult * waterMult * dodgeMult;

        const prevX = ally.x;
        const prevY = ally.y;
        const pos: Vec2 = {
          x: ally.x + Math.cos(moveAngle) * spd * dt,
          y: ally.y + Math.sin(moveAngle) * spd * dt,
        };
        for (const r of solidColliders) resolveCircleRect(pos, ally.radius, r);
        ally.x = clamp(pos.x, 20, this.worldWidth - 20);
        ally.y = clamp(pos.y, 20, this.worldHeight - 20);
        if (ally.muzzleFlash <= 0) {
          ally.angle = lerpAngle(ally.angle, moveAngle, dt * 8);
        }
        ally.stepTimer += dt * (ally.boostTimer > 0 ? 11 : 7);

        // Exhaustion fatigue: after advancing ~300px, wounded comrade kneels panting until pulled up with E!
        if (!allyInExt && !this.riverHoldActive && ally.kneelCooldown <= 0 && ally.boostTimer <= 0) {
          ally.exhaustDist += Math.hypot(ally.x - prevX, ally.y - prevY);
          if (ally.exhaustDist >= 300) {
            ally.kneeling = true;
            ally.exhaustDist = 0;
            this.spawnFloatingText(
              ally.x,
              ally.y - 30,
              `${ally.name}体力不支半跪！按 E 拉起领补给`,
              '#fde047'
            );
            this.pushHud(true);
          }
        }
      } else {
        const lookA = Math.atan2(this.player.y - ally.y, this.player.x - ally.x);
        ally.angle = lerpAngle(ally.angle, lookA, dt * 5);
      }
    }

    // 1b. Active 15-second Riverbank Hold countdown + heavier counterattack waves!
    if (this.riverHoldActive) {
      this.riverHoldCountdown = Math.max(0, this.riverHoldCountdown - dt);
      const ceilSec = Math.ceil(this.riverHoldCountdown);
      if (ceilSec <= 5 && ceilSec > 0 && ceilSec < this.lastRiverHoldBeepSec) {
        this.lastRiverHoldBeepSec = ceilSec;
        soundEngine.playBombBeep(true);
      }
      this.riverHoldWaveTimer -= dt;
      if (this.riverHoldWaveTimer <= 0 && this.riverHoldCountdown > 1.2) {
        this.riverHoldWaveTimer = 3.5;
        const alive = this.getAliveEnemyCount();
        const cap = 14;
        const toSpawn = Math.min(3, cap - alive);
        const spawnX = clamp(Math.max(this.fireFrontX + 54, 960), 920, 1135);
        const classes: EnemyKind[] = ['bayonet', 'infantry', 'grenadier', 'gunner'];
        for (let k = 0; k < toSpawn; k++) {
          const kind = classes[(this.nextReinforcementId + k) % classes.length];
          const sy = clamp(180 + k * 215 + (Math.random() - 0.5) * 90, 90, this.worldHeight - 90);
          const enemy = buildEnemyUnit(
            `river_hold_${this.nextReinforcementId++}`,
            kind,
            [{ x: spawnX, y: sy }],
            'alert',
            0,
            { x: this.player.x, y: this.player.y }
          );
          enemy.fireCooldown = 0.5 + Math.random() * 0.4;
          this.enemies.push(enemy);
        }
        if (toSpawn > 0) {
          soundEngine.playReinforcementWarning();
          this.spawnFloatingText(
            this.player.x - 120,
            130,
            '日军反扑波次逼近河岸！守住！',
            '#f87171'
          );
        }
      }
    }

    // 2. Enemy Mortar Barrage (normal ~8s corridor barrage; faster ~3.4s barrage during 15s River Hold!)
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

      if (this.player.x < 1290 || this.riverHoldActive) {
        this.mortarSpawnTimer -= dt;
        if (this.mortarSpawnTimer <= 0) {
          const effInterval = this.riverHoldActive ? 3.5 : mortarInterval;
          this.mortarSpawnTimer = effInterval * (0.9 + Math.random() * 0.2);
          const count = this.riverHoldActive
            ? 2
            : this.player.x > 460 && Math.random() < 0.65
              ? 2
              : 1;
          const placed: Vec2[] = [];
          for (let k = 0; k < count; k++) {
            let mx = this.riverHoldActive
              ? clamp(1210 + Math.random() * 205, 1185, this.worldWidth - 68)
              : clamp(
                  this.player.x - 175 + Math.random() * 210,
                  115,
                  Math.min(1255, this.worldWidth - 220)
                );
            let my = clamp(
              this.player.y + (Math.random() - 0.5) * 260,
              105,
              this.worldHeight - 105
            );
            // Avoid overlapping another shell or spawning dead-center on wounded ally
            if (ally && dist(mx, my, ally.x, ally.y) < 50) {
              mx = clamp(mx - 68, 115, this.worldWidth - 68);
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

    // Taking a hit can drop wounded comrade to one knee (requires E pull-up -> grants supply!)
    if (ally.hp > 0 && !ally.kneeling && ally.kneelCooldown <= 0 && !this.riverHoldActive) {
      ally.kneeling = true;
      ally.exhaustDist = 0;
    }

    this.spawnFloatingText(
      ally.x,
      ally.y - 26,
      ally.hp > 0
        ? ally.kneeling
          ? `${ally.name}中弹半跪！按 E 拉起领补给`
          : `${ally.name}负伤！(血量 ${ally.hp}/${ally.maxHp})`
        : `${ally.name}倒下了！`,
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

    // In stealth/infiltration missions (non-startInCombat, outside extraction countdown),
    // pause alert reinforcement countdowns when NO enemy currently has active visual contact
    // so newly spawned alert troops never sabotage the 5-second disengage & alarm reset!
    const isStealthMission =
      !this.currentLevel.startInCombat && !this.extractionCountdownActive;
    if (isStealthMission && this.alertStatus === 'ALERT') {
      const hasActiveContact = this.enemies.some(
        (e) => e.alive && e.state === 'alert' && e.lostTargetTimer < 1.5
      );
      if (!hasActiveContact) {
        return;
      }
    }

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
        : this.isEndlessLevel()
          ? Math.min(20, 8 + this.endlessWave * 2)
          : rCfg.maxAliveEnemies;

      if (alive >= effectiveMaxAlive || rCfg.gates.length === 0) {
        // Respect active enemy cap — recheck shortly once player creates an opening
        this.reinforcementTimer = this.isDefenseLevel() || this.isEndlessLevel() ? 1.6 : 2.6;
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
        : this.isEndlessLevel()
          ? Math.min(5, 2 + Math.floor(this.endlessWave / 2))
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
      : this.isEndlessLevel()
        ? Math.min(20, 8 + this.endlessWave * 2)
        : rCfg.maxAliveEnemies;
    const spawnCount = Math.min(pending.count, effectiveMaxAlive - alive);
    if (spawnCount <= 0) return;

    const aliveOfficers = this.enemies.filter((e) => e.alive && e.kind === 'officer' && !e.isCourier).length;
    const aliveGrenadiers = this.enemies.filter((e) => e.alive && e.kind === 'grenadier').length;
    const aliveGunners = this.enemies.filter((e) => e.alive && e.kind === 'gunner').length;
    const aliveSappers = this.enemies.filter((e) => e.alive && e.kind === 'sapper').length;

    const breachTargetX = (this.currentLevel.defenseLineX ?? 136) - 44;
    const rallyPoint: Vec2 = this.isDefenseLevel()
      ? { x: breachTargetX, y: pending.gate.y }
      : this.lastExplosionPos
        ? { x: this.lastExplosionPos.x, y: this.lastExplosionPos.y }
        : { x: this.player.x, y: this.player.y };

    // Wave-scaled class composition for Level 5 Roadblock Defense
    const ratios = this.isDefenseLevel()
      ? wave === 1
        ? { officer: 0, grenadier: 0.25, gunner: 0, maxOfficers: 0, maxGrenadiers: 2, maxGunners: 0 }
        : wave === 2
          ? { officer: 0, grenadier: 0.24, gunner: 0.24, maxOfficers: 0, maxGrenadiers: 3, maxGunners: 2 }
          : { officer: 0.14, grenadier: 0.34, gunner: 0.2, maxOfficers: 2, maxGrenadiers: 4, maxGunners: 3 }
      : rCfg.ratios;

    const { officer, grenadier, gunner, maxOfficers, maxGrenadiers, maxGunners } = ratios;

    for (let i = 0; i < spawnCount; i++) {
      // Pick varied enemy class according to level/wave ratio config
      let kind: EnemyKind = 'infantry';
      const roll = Math.random();
      if (this.isEndlessLevel()) {
        const ew = this.endlessWave;
        if (ew === 1) {
          kind = roll < 0.45 ? 'bayonet' : 'infantry';
        } else if (ew === 2) {
          kind = roll < 0.32 ? 'gunner' : roll < 0.68 ? 'bayonet' : 'infantry';
        } else if (ew === 3) {
          kind =
            roll < 0.2 && aliveOfficers < 3
              ? 'officer'
              : roll < 0.46
                ? 'gunner'
                : roll < 0.76
                  ? 'bayonet'
                  : 'infantry';
        } else {
          kind =
            roll < 0.16 && aliveOfficers < 3
              ? 'officer'
              : roll < 0.38
                ? 'grenadier'
                : roll < 0.6
                  ? 'gunner'
                  : roll < 0.84
                    ? 'bayonet'
                    : 'infantry';
        }
      } else if (this.isDefenseLevel()) {
        if (this.defenseBridge && this.defenseBridge.hp > 0 && roll < 0.24 && aliveSappers < 2) {
          kind = 'sapper';
        } else if (roll < 0.42) {
          kind = 'bayonet';
        } else if (i === 0 && roll < 0.42 + officer && aliveOfficers < maxOfficers) {
          kind = 'officer';
        } else if (roll < 0.42 + officer + grenadier && aliveGrenadiers < maxGrenadiers) {
          kind = 'grenadier';
        } else if (roll < 0.42 + officer + grenadier + gunner && aliveGunners < maxGunners) {
          kind = 'gunner';
        }
      } else {
        if (i === 0 && roll < officer && aliveOfficers < maxOfficers) {
          kind = 'officer';
        } else if (roll < officer + grenadier && aliveGrenadiers < maxGrenadiers) {
          kind = 'grenadier';
        } else if (roll < officer + grenadier + gunner && aliveGunners < maxGunners) {
          kind = 'gunner';
        } else if (this.currentLevel.id >= 3 && roll > 0.78) {
          kind = 'bayonet';
        }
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

      const isStealthMission =
        !this.currentLevel.startInCombat && !this.extractionCountdownActive;
      const hasActiveContact = this.enemies.some(
        (e) => e.alive && e.state === 'alert' && e.lostTargetTimer < 2.0
      );
      const state: 'patrol' | 'alert' =
        this.alertStatus === 'ALERT' && (!isStealthMission || hasActiveContact)
          ? 'alert'
          : 'patrol';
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


  private updatePlayer(dt: number, solidColliders: Rect[], visionBlockers: Rect[]): void {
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
    if (this.weaponToastTimer > 0) {
      this.weaponToastTimer = Math.max(0, this.weaponToastTimer - dt);
      if (this.weaponToastTimer === 0 && this.weaponToastText) {
        this.weaponToastText = null;
        this.pushHud(true);
      }
    }
    if (p.waterNoiseTimer > 0) p.waterNoiseTimer = Math.max(0, p.waterNoiseTimer - dt);
    if (p.rollRecoverTimer > 0) p.rollRecoverTimer = Math.max(0, p.rollRecoverTimer - dt);
    if (this.runSoundTimer > 0) this.runSoundTimer = Math.max(0, this.runSoundTimer - dt);
    if (this.input.touchManualAimTimer > 0 && !this.input.touchManualAimActive) {
      this.input.touchManualAimTimer = Math.max(0, this.input.touchManualAimTimer - dt);
    }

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

    // Movement vector: desktop WASD or mobile 360° analog virtual joystick
    let mx = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    let my = (this.input.down ? 1 : 0) - (this.input.up ? 1 : 0);
    let mLen = Math.hypot(mx, my);
    let analogSpeedMult = 1.0;
    if (mLen > 0) {
      mx /= mLen;
      my /= mLen;
    } else if (this.input.joyMagnitude > 0.08) {
      const jLen = Math.hypot(this.input.joyX, this.input.joyY);
      if (jLen > 0.001) {
        mx = this.input.joyX / jLen;
        my = this.input.joyY / jLen;
        mLen = 1;
        // Pushing joystick all the way to the rim gives a crisp slight boost (1.06x)
        analogSpeedMult =
          this.input.joyMagnitude >= 0.9 ? 1.06 : clamp(0.45 + this.input.joyMagnitude * 0.62, 0.45, 1.0);
      }
    }

    // Aim logic: desktop cursor vs mobile touch (manual right-screen drag OR joystick + subtle forward-cone aim assist)
    if (
      this.input.touchActive &&
      !this.input.touchManualAimActive &&
      this.input.touchManualAimTimer <= 0
    ) {
      const baseAngle = mLen > 0 ? Math.atan2(my, mx) : p.angle;
      const usingLoadedFirearm = p.hasFirearm && p.magAmmo > 0 && p.reloadTimer <= 0;

      let assistedTarget: { x: number; y: number; dist: number; angle: number } | null = null;
      {
        const maxRange = usingLoadedFirearm ? 380 : 145;
        const coneHalfAngle = 0.96; // ~55° forward cone
        const closeConeHalfAngle = 1.85; // ~106° close emergency cone
        let bestScore = Infinity;

        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = dist(p.x, p.y, e.x, e.y);
          if (d > maxRange || d < 4) continue;
          const ang = Math.atan2(e.y - p.y, e.x - p.x);
          const diff = Math.abs(angleDiff(baseAngle, ang));
          const allowedCone = d <= 175 ? closeConeHalfAngle : coneHalfAngle;
          if (diff > allowedCone) continue;
          if (!hasLineOfSight(p.x, p.y, e.x, e.y, visionBlockers)) continue;
          const score = d + diff * 135;
          if (score < bestScore) {
            bestScore = score;
            assistedTarget = { x: e.x, y: e.y, dist: d, angle: ang };
          }
        }

        if (this.armoredTruck && this.armoredTruck.alive && usingLoadedFirearm) {
          const td = dist(p.x, p.y, this.armoredTruck.x, this.armoredTruck.y);
          if (td <= maxRange) {
            const ang = Math.atan2(this.armoredTruck.y - p.y, this.armoredTruck.x - p.x);
            const diff = Math.abs(angleDiff(baseAngle, ang));
            if (diff <= coneHalfAngle) {
              const score = td + diff * 120;
              if (score < bestScore) {
                bestScore = score;
                assistedTarget = {
                  x: this.armoredTruck.x,
                  y: this.armoredTruck.y,
                  dist: td,
                  angle: ang,
                };
              }
            }
          }
        }
      }

      if (assistedTarget) {
        if (this.input.mouseDown || this.input.grenadeJustPressed) {
          p.angle = assistedTarget.angle;
        } else {
          const turn = angleDiff(p.angle, assistedTarget.angle);
          p.angle += turn * Math.min(1, dt * 14);
        }
        this.input.mouseX = assistedTarget.x;
        this.input.mouseY = assistedTarget.y;
      } else {
        if (mLen > 0) {
          const turn = angleDiff(p.angle, baseAngle);
          p.angle += turn * Math.min(1, dt * 16);
        }
        const aimLead = 190;
        this.input.mouseX = clamp(p.x + Math.cos(p.angle) * aimLead, 10, this.worldWidth - 10);
        this.input.mouseY = clamp(p.y + Math.sin(p.angle) * aimLead, 10, this.worldHeight - 10);
      }
      this.input.mouseScreenX = this.input.mouseX - this.cameraX;
      this.input.mouseScreenY = this.input.mouseY - this.cameraY;
    } else {
      // Desktop cursor or active mobile right-screen manual drag
      p.angle = Math.atan2(this.input.mouseY - p.y, this.input.mouseX - p.x);
    }

    const currentlyInWater = this.waterZones.some((wz) => pointInRect(p.x, p.y, wz));
    const softTouchSneak =
      this.input.touchActive &&
      this.input.joyMagnitude > 0.08 &&
      this.input.joyMagnitude < 0.65;
    const isSneaking =
      !p.rolling &&
      (this.input.crouchHeld ||
        softTouchSneak ||
        p.inSorghum ||
        currentlyInWater ||
        mLen === 0);
    p.sneaking = isSneaking;

    // Trigger tactical roll on Shift / Space / Mobile Roll button
    if (this.input.shiftJustPressed && !p.rolling && p.rollCooldown <= 0) {
      p.rolling = true;
      p.sneaking = false;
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
        this.notifySoundInvestigation(p.x, p.y, WATER_SPLASH_HEAR_RANGE, 0.18);
      } else {
        soundEngine.playRoll();
        this.spawnDustPuff(p.x, p.y, 7, '#94a3b8');
        // Rolling on land emits an acoustic cue placing nearby patrols into "?" investigation (never instant "!")
        this.notifySoundInvestigation(p.x, p.y, ROLL_LAND_SOUND_RADIUS, 0.14);
        this.waves.push({
          x: p.x,
          y: p.y,
          radius: 6,
          maxRadius: 44,
          life: 0.3,
          maxLife: 0.3,
          color: '#cbd5e1',
          lineWidth: 1.4,
        });
      }
    }

    const prevPx = p.x;
    const prevPy = p.y;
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
        p.rollRecoverTimer = 0.65; // Brief post-roll opening detectable by bayonet troopers
        if (currentlyInWater) {
          this.spawnWaterSplash(p.x, p.y, false);
          this.notifySoundInvestigation(p.x, p.y, WATER_SPLASH_HEAR_RANGE, 0.16);
        } else {
          this.spawnDustPuff(p.x, p.y, 5, '#64748b');
          this.notifySoundInvestigation(p.x, p.y, ROLL_LAND_SOUND_RADIUS, 0.12);
        }
      }
    } else if (mLen > 0) {
      // Slower while crouching/sneaking (0.54x), planting/marking (0.35x), reloading (~0.78x), or wading in river (65%)
      let moveScale = (p.plantingAircraftId || p.markingReconId ? 0.35 : 1.0) * analogSpeedMult;
      if (this.input.crouchHeld) {
        moveScale *= 0.54;
      }
      if (p.reloadTimer > 0) {
        moveScale *= 0.78;
      }
      if (currentlyInWater) {
        moveScale *= WATER_SPEED_MULT;
      }
      p.x += mx * p.speed * moveScale * dt;
      p.y += my * p.speed * moveScale * dt;
      p.stepTimer += dt * (currentlyInWater || this.input.crouchHeld ? 6.2 : 10);

      // Differentiated footstep acoustics:
      // - Normal running: gentle "?" investigation only (never instant "!", ignored inside enemy rear 120° backstab cone)
      // - Crouch / slow-sneak: completely silent for smooth backstabbing
      if (!isSneaking && this.runSoundTimer <= 0) {
        this.runSoundTimer = 0.34;
        this.notifySoundInvestigation(p.x, p.y, RUN_FOOTSTEP_RADIUS, 0.1, true);
      }
    }
    p.vx = dt > 0.0001 ? (p.x - prevPx) / dt : 0;
    p.vy = dt > 0.0001 ? (p.y - prevPy) / dt : 0;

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

    // Manual reload with R key whenever player owns a firearm (starting or captured)
    if (
      this.input.reloadJustPressed &&
      p.hasFirearm &&
      !p.rolling &&
      p.reloadTimer <= 0 &&
      p.magAmmo < p.magSize
    ) {
      if (p.ammoReserve > 0) {
        this.startPlayerReload();
      } else if (this.dryClickCooldown <= 0) {
        this.dryClickCooldown = 0.5;
        soundEngine.playDryClick();
        this.spawnFloatingText(p.x, p.y - 26, '无备用弹药！可左键近战挥砍或搜寻补给', '#fca5a5');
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

    this.updateAssassinationCandidate(solidColliders);

    // Left mouse click / Mobile Attack button:
    // Triggers instant rear stealth assassination when behind an unalerted enemy (<= 65px);
    // otherwise shoots loaded firearm or performs melee slash when unarmed/empty/reloading!
    if (this.input.mouseDown && !p.rolling && p.fireCooldown <= 0) {
      if (this.assassinationCandidate && this.alertStatus === 'STEALTH') {
        this.performMeleeDefenseSlash(solidColliders);
      } else if (p.hasFirearm && p.magAmmo > 0 && p.reloadTimer <= 0) {
        this.firePlayerWeapon();
      } else {
        this.performMeleeDefenseSlash(solidColliders);
      }
    }
  }

  private updateAssassinationCandidate(solidColliders: Rect[]): void {
    const p = this.player;
    const prev = this.assassinationCandidate;
    let best: Enemy | null = null;
    let bestDist = ASSASSINATION_PROMPT_RANGE;
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'alert') continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d > bestDist) continue;
      const angleEnemyToPlayer = Math.atan2(p.y - e.y, p.x - e.x);
      const relAngle = Math.abs(angleDiff(e.angle, angleEnemyToPlayer));
      if (relAngle < REAR_STEALTH_ANGLE_MIN) continue;
      if (!hasLineOfSight(p.x, p.y, e.x, e.y, solidColliders)) continue;
      bestDist = d;
      best = e;
    }
    this.assassinationCandidate = best;
    if ((prev !== null) !== (best !== null)) {
      this.pushHud(true);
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

    // Nearby enemies react in panic and scatter outward from the incoming grenade!
    let panickedCount = 0;
    for (const e of this.enemies) {
      if (!e.alive || e.kind === 'sapper' || e.kind === 'gunner') continue;
      const dg = dist(e.x, e.y, targetX, targetY);
      if (dg <= 152) {
        const awayA = dg > 2 ? Math.atan2(e.y - targetY, e.x - targetX) : Math.random() * Math.PI * 2;
        e.panicDodgeTimer = 0.85;
        e.panicDodgeDir = { x: Math.cos(awayA), y: Math.sin(awayA) };
        e.alertPopTimer = Math.max(e.alertPopTimer, 0.9);
        e.aimTimer = 0;
        if (panickedCount === 0) {
          this.spawnFloatingText(e.x, e.y - 26, '！手榴弹，快散开！', '#fde047');
        }
        panickedCount++;
      }
    }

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

  private seizeEnemyWeapon(enemy: Enemy): void {
    if (this.currentLevel.id === 1) return;
    const p = this.player;
    enemy.weaponLooted = true;
    const wasUnarmed = !p.hasFirearm;
    const grantedMag = Math.max(6, this.currentLevel.playerMagSize ?? 6);
    const grantedReserve = 6;

    if (wasUnarmed) {
      p.hasFirearm = true;
      p.capturedWeapon = true;
      p.magSize = grantedMag;
      p.maxAmmoReserve = Math.max(24, this.currentLevel.playerMaxAmmo ?? 24);
      p.magAmmo = grantedMag;
      p.ammoReserve = Math.min(p.maxAmmoReserve, p.ammoReserve + grantedReserve);
      p.reloadTimer = 0;
      this.weaponToastText = '已缴获敌军武器';
      this.weaponToastTimer = 2.6;
      this.spawnFloatingText(p.x, p.y - 30, '已缴获敌军武器！', '#fde047');
    } else {
      const gained = Math.min(p.magSize - p.magAmmo, grantedMag);
      if (gained > 0) {
        p.magAmmo += gained;
      } else {
        p.ammoReserve = Math.min(p.maxAmmoReserve, p.ammoReserve + grantedReserve);
      }
      p.reloadTimer = 0;
      this.weaponToastText = '已缴获敌军弹药';
      this.weaponToastTimer = 2.0;
      this.spawnFloatingText(p.x, p.y - 28, `缴获敌军弹药 +${grantedMag}`, '#fde047');
    }

    soundEngine.playWeaponCapture();
    this.spawnImpactSparks(p.x, p.y, '#fde047', 10);
    this.triggerPlayerSpeech('loot');
    this.pushHud(true);
  }

  private performMeleeDefenseSlash(solidColliders: Rect[]): void {
    const p = this.player;
    const localChaseDur = this.currentLevel.localAlertChaseDuration;
    const isLocalChaseMode = localChaseDur !== undefined && localChaseDur > 0;

    p.fireCooldown = MELEE_SLASH_COOLDOWN;
    p.meleeDuration = MELEE_SLASH_DURATION;
    p.meleeFlash = MELEE_SLASH_DURATION;
    p.meleeAngle = p.angle;
    p.meleeSwingDir = p.meleeSwingDir >= 0 ? -1 : 1;
    p.meleeIsAssassination = false;

    const hitTargets: Enemy[] = [];
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d > MELEE_DEFENSE_RANGE + e.radius * 0.42) continue;
      const aToE = Math.atan2(e.y - p.y, e.x - p.x);
      if (d > 34 && Math.abs(angleDiff(p.angle, aToE)) > 1.18) continue;
      if (!hasLineOfSight(p.x, p.y, e.x, e.y, solidColliders)) continue;
      hitTargets.push(e);
    }
    // Guarantee clean rear assassination connect whenever the red dagger prompt is active
    if (
      this.assassinationCandidate &&
      this.assassinationCandidate.alive &&
      !hitTargets.includes(this.assassinationCandidate) &&
      dist(p.x, p.y, this.assassinationCandidate.x, this.assassinationCandidate.y) <=
        ASSASSINATION_PROMPT_RANGE + 2
    ) {
      hitTargets.push(this.assassinationCandidate);
    }

    let hitAny = false;
    let silentKillAny = false;
    let capturedCorpse: Enemy | null = null;

    for (const target of hitTargets) {
      hitAny = true;
      const slashAngle = Math.atan2(target.y - p.y, target.x - p.x);
      const angleEnemyToPlayer = Math.atan2(p.y - target.y, p.x - target.x);
      const relFacing = Math.abs(angleDiff(target.angle, angleEnemyToPlayer));
      const isStealthKill =
        target.state !== 'alert' &&
        (relFacing > 0.95 ||
          (this.alertStatus === 'STEALTH' && target.suspicion > 0 && target.suspicion < 1));

      if (isStealthKill) {
        silentKillAny = true;
        const wasCounter =
          this.alertStatus === 'STEALTH' && target.suspicion > 0 && target.suspicion < 1;
        target.alive = false;
        target.assassinated = true;
        target.suspicion = 0;
        target.hp = 0;
        target.hitFlash = 0.16;
        if (this.assassinationCandidate === target) {
          this.assassinationCandidate = null;
        }
        this.silentKills++;
        this.totalKills++;
        if (wasCounter) {
          this.counterKills++;
        }
        p.meleeIsAssassination = true;
        p.meleeDuration = 0.24;
        p.meleeFlash = 0.24;
        p.meleeAngle = slashAngle;
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.05);
        this.addShake(3.2);
        this.spawnImpactSparks(target.x, target.y, '#ffffff', 9);
        this.spawnImpactSparks(target.x, target.y, '#ef4444', 6);
        this.spawnBloodMist(target.x, target.y, slashAngle, 9);
        this.spawnDustPuff(target.x, target.y, 7, '#cbd5e1');
        this.spawnFloatingText(
          target.x,
          target.y - 24,
          wasCounter ? '暗杀! 极限反杀' : '暗杀!',
          wasCounter ? '#fde047' : '#f87171',
          0.72
        );
        this.triggerEnemySpeech(target, 'assassinated', true);
        this.triggerPlayerSpeech('assassinate');

        if (target.isCourier) {
          this.dropCourierTelegram(target);
        } else if (target.kind === 'officer') {
          if (this.isEndlessLevel()) {
            this.dropEndlessOfficerSupplies(target);
          } else {
            this.dropOfficerClue(target);
          }
        } else {
          this.maybeDropEnemyLoot(target);
        }

        if (
          this.currentLevel.dialogue.keyNodes.firstSentryDown &&
          !this.firstSentryRadioPlayed &&
          this.totalKills === 1
        ) {
          this.firstSentryRadioPlayed = true;
          this.showRadioLine(this.currentLevel.dialogue.keyNodes.firstSentryDown, '营部电台', 3.4);
        }

        if (this.currentLevel.id !== 1 && !p.hasFirearm && target.kind !== 'sapper' && !capturedCorpse) {
          capturedCorpse = target;
        }
      } else {
        // Frontal / alerted combat: 2 hits to kill infantry, knockback + 0.42s stagger interrupting gunfire!
        this.damageEnemy(target, 1, slashAngle);
        target.hitFlash = 0.16;
        this.spawnImpactSparks(target.x, target.y, '#ffffff', 8);
        this.spawnImpactSparks(target.x, target.y, '#fef08a', 7);
        this.spawnBloodMist(target.x, target.y, slashAngle, 8);

        if (target.alive) {
          // Stronger melee knockback + brief stagger interrupting enemy shooting/aiming
          const kbForce = target.kind === 'gunner' ? 165 : 235;
          target.knockbackVx = Math.cos(slashAngle) * kbForce;
          target.knockbackVy = Math.sin(slashAngle) * kbForce;
          target.staggerTimer = MELEE_STAGGER_DURATION;
          target.aimTimer = 0;
          target.burstRemaining = 0;
          target.reloadRushTimer = 0;
          target.fireCooldown = Math.max(target.fireCooldown, 0.55);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
          this.addShake(3.4);
          this.spawnFloatingText(target.x, target.y - 24, '击退·僵直', '#fde047');

          if (target.state === 'patrol') {
            this.triggerEnemyFullAlert(
              target,
              angleEnemyToPlayer,
              isLocalChaseMode,
              localChaseDur,
              '！近身遇袭！',
              false
            );
          }
        } else {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.055);
          this.addShake(5.0);
          if (
            this.currentLevel.id !== 1 &&
            target.kind !== 'sapper' &&
            !capturedCorpse &&
            (!p.hasFirearm || (p.magAmmo <= 0 && p.ammoReserve <= 0))
          ) {
            capturedCorpse = target;
          }
        }
      }
    }

    if (silentKillAny) {
      soundEngine.playSilentKill();
    } else {
      soundEngine.playBladeSlash(hitAny);
      if (!p.hasFirearm || p.magAmmo <= 0) {
        this.triggerPlayerSpeech('melee_desperate');
      }
    }

    if (capturedCorpse) {
      this.seizeEnemyWeapon(capturedCorpse);
    } else if (hitAny) {
      this.pushHud(true);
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

  private notifySoundInvestigation(
    x: number,
    y: number,
    radius: number,
    suspicionFloor = 0.12,
    isFootstep = false
  ): void {
    if (radius <= 0) return;
    // Cap initial sound suspicion nudge so patrols always start in "?" with >= 0.8s reaction window
    const safeFloor = Math.min(0.2, Math.max(0.05, suspicionFloor));
    for (const e of this.enemies) {
      if (!e.alive || e.state !== 'patrol') continue;
      const d = dist(e.x, e.y, x, y);
      if (d <= radius) {
        const soundAngle = Math.atan2(y - e.y, x - e.x);
        // Protect rear 120° stealth backstab approach: footsteps behind an enemy never make them spin around
        if (isFootstep && Math.abs(angleDiff(e.angle, soundAngle)) >= REAR_STEALTH_ANGLE_MIN) {
          continue;
        }
        e.waitTimer = 0; // Interrupt patrol idle pause and smoothly turn toward sound in updateEnemies
        e.investigatePos = { x, y };
        e.investigateScanTimer = 0;
        e.lookAtTarget = { x, y };
        e.lookAtTimer = Math.max(e.lookAtTimer, 2.5);
        e.suspicion = Math.max(e.suspicion, safeFloor);
        if (!e.suspicionSoundPlayed) {
          e.suspicionSoundPlayed = true;
          soundEngine.playSuspicionCue();
          this.triggerEnemySpeech(e, 'suspicious');
        }
      }
    }
  }

  private emitAcousticAlert(
    x: number,
    y: number,
    radius: number,
    alertNearestPatrol: boolean,
    reasonText?: string
  ): void {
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
          e.waitTimer = 0;
          e.investigatePos = { x, y };
          e.investigateScanTimer = 0;
          e.lookAtTarget = { x, y };
          e.lookAtTimer = Math.max(e.lookAtTimer, 3.5);
          e.suspicion = Math.max(e.suspicion, 0.2);
          if (!e.suspicionSoundPlayed) {
            e.suspicionSoundPlayed = true;
            soundEngine.playSuspicionCue();
            this.triggerEnemySpeech(e, 'suspicious');
          }
          if (d < nearestDist) {
            nearestDist = d;
            nearestPatrol = e;
          }
        }
      }
    }

    if (nearestPatrol) {
      if (alertNearestPatrol) {
        nearestPatrol.state = 'alert';
        nearestPatrol.suspicion = 1;
        nearestPatrol.alertPopTimer = 1.0;
        nearestPatrol.rallyTarget = { x, y };
        nearestPatrol.lastKnownPlayerPos = { x, y };
        if (this.currentLevel.localAlertChaseDuration) {
          nearestPatrol.chaseTimer = this.currentLevel.localAlertChaseDuration;
        }
      }
      if (reasonText) {
        this.spawnFloatingText(
          nearestPatrol.x,
          nearestPatrol.y - 26,
          reasonText,
          alertNearestPatrol ? '#fca5a5' : '#fde047'
        );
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

    // Gunshots emit a 320px acoustic alert: full crimson ring on stealth chapters (L1-3) and immediate turn/check on all chapters
    if (this.currentLevel.id <= 3) {
      this.emitAcousticAlert(p.x, p.y, GUNSHOT_ALERT_RADIUS, true, '！听到枪声！');
    } else {
      this.notifySoundInvestigation(p.x, p.y, GUNSHOT_ALERT_RADIUS, 0.55);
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

    // 2ba. Downed armed enemy corpse weapon capture (when unarmed OR completely dry on ammo, press E!)
    let bestCorpse: Enemy | null = null;
    if (this.currentLevel.id !== 1 && (!p.hasFirearm || (p.magAmmo <= 0 && p.ammoReserve <= 0))) {
      let bestCorpseDist = CORPSE_WEAPON_RANGE;
      for (const e of this.enemies) {
        if (e.alive || e.weaponLooted || e.kind === 'sapper') continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d <= bestCorpseDist) {
          bestCorpseDist = d;
          bestCorpse = e;
        }
      }
    }
    this.corpseWeaponCandidate = bestCorpse;
    if (this.input.eJustPressed && bestCorpse && !p.rolling) {
      this.seizeEnemyWeapon(bestCorpse);
      return;
    }

    // 2bb. Level 6 Wounded Ally Pull-up (when kneeling -> grants comrade supply!) or Speed Assist ("扶他一把")
    const ally = this.woundedAlly;
    this.allyAssistCandidate = Boolean(
      ally &&
        ally.hp > 0 &&
        (ally.kneeling || ally.boostCooldown <= 0) &&
        dist(p.x, p.y, ally.x, ally.y) <= ALLY_ASSIST_RANGE
    );
    if (this.input.eJustPressed && this.allyAssistCandidate && ally && !p.rolling) {
      const wasKneeling = ally.kneeling;
      ally.kneeling = false;
      ally.exhaustDist = 0;
      ally.boostTimer = wasKneeling ? 4.4 : 4.0;
      ally.boostCooldown = 5.5;
      ally.crouching = false;
      soundEngine.playAllyAssist();
      this.spawnImpactSparks(ally.x, ally.y, '#4ade80', 12);
      if (wasKneeling) {
        ally.kneelCooldown = 8.5;
        if (p.grenadesLeft < p.maxGrenades) {
          p.grenadesLeft = Math.min(p.maxGrenades, p.grenadesLeft + 1);
          this.spawnFloatingText(
            ally.x,
            ally.y - 28,
            `拉起${ally.name}！战友递来手榴弹 +1`,
            '#fde047'
          );
        } else {
          const added = Math.min(p.maxAmmoReserve - p.ammoReserve, p.magSize);
          p.ammoReserve = Math.min(p.maxAmmoReserve, p.ammoReserve + p.magSize);
          this.spawnFloatingText(
            ally.x,
            ally.y - 28,
            added > 0
              ? `拉起${ally.name}！战友递来步枪弹药 +${added}`
              : `拉起${ally.name}！振作精神加速突围`,
            '#4ade80'
          );
        }
      } else {
        p.rollCooldown = Math.max(p.rollCooldown, ROLL_COOLDOWN * 0.65);
        this.spawnFloatingText(ally.x, ally.y - 26, '扶稳跟紧！移速提升', '#4ade80');
      }
      this.triggerPlayerSpeech('rescue');
      this.pushHud(true);
      return;
    }

    // 2bbb. Level 5 Armored Truck Side/Rear Flank Satchel Bomb (press E near flank with grenade!)
    const truck = this.armoredTruck;
    if (truck && truck.alive && p.grenadesLeft > 0) {
      const truckRect: Rect = {
        x: truck.x - truck.w / 2,
        y: truck.y - truck.h / 2,
        w: truck.w,
        h: truck.h,
      };
      const nearFlank = distPointToRect(p.x, p.y, truckRect) <= 44 && p.x >= truck.x - 18;
      this.truckBombCandidate = nearFlank;
      if (this.input.eJustPressed && nearFlank && !p.rolling) {
        p.grenadesLeft = Math.max(0, p.grenadesLeft - 1);
        this.createExplosionVisuals(truck.x + 12, truck.y, 72, true);
        soundEngine.playExplosion(true);
        this.damageArmoredTruck(58, '侧翼贴炸装甲卡车！');
        this.pushHud(true);
        return;
      }
    } else {
      this.truckBombCandidate = false;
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
          // Level 3: wire-cutting acoustic wave attracts nearest patrol soldier to investigate in "?" state (no instant "!")
          this.emitAcousticAlert(cx, cy, 320, false, '？铁丝网有异响！');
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
    const firearmMode = this.player.hasFirearm;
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
    if (this.assassinationCandidate === enemy) {
      this.assassinationCandidate = null;
    }
    this.silentKills++;
    this.totalKills++;
    if (wasCounterKill) {
      this.counterKills++;
    }

    p.meleeDuration = 0.24;
    p.meleeFlash = 0.24;
    p.meleeAngle = Math.atan2(enemy.y - p.y, enemy.x - p.x);
    p.meleeSwingDir = p.meleeSwingDir >= 0 ? -1 : 1;
    p.meleeIsAssassination = true;

    // Subtle lunge toward enemy
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 14) {
      p.x += (dx / d) * Math.min(14, d - 12);
      p.y += (dy / d) * Math.min(14, d - 12);
    }

    this.hitstopTimer = Math.max(this.hitstopTimer, 0.05); // Crisp 50ms assassination hit-stop
    this.addShake(3.2);
    soundEngine.playSilentKill();
    this.spawnImpactSparks(enemy.x, enemy.y, '#ffffff', 8);
    this.spawnImpactSparks(enemy.x, enemy.y, '#ef4444', 6);
    this.spawnBloodMist(enemy.x, enemy.y, p.meleeAngle, 8);
    this.spawnDustPuff(enemy.x, enemy.y, 8, '#cbd5e1');
    this.spawnFloatingText(
      enemy.x,
      enemy.y - 22,
      wasCounterKill ? '暗杀! 极限反杀' : '暗杀!',
      wasCounterKill ? '#fde047' : '#f87171',
      0.72
    );
    this.triggerEnemySpeech(enemy, 'assassinated', true);
    this.triggerPlayerSpeech('assassinate');

    if (enemy.isCourier) {
      this.dropCourierTelegram(enemy);
    } else if (enemy.kind === 'officer') {
      if (this.isEndlessLevel()) {
        this.dropEndlessOfficerSupplies(enemy);
      } else {
        this.dropOfficerClue(enemy);
      }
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

  private dropEndlessOfficerSupplies(enemy: Enemy): void {
    // Level 7 Endless Mode: killing an officer drops rich battlefield supplies!
    const lx1 = clamp(enemy.x - 10, 28, this.worldWidth - 28);
    const ly1 = clamp(enemy.y, 28, this.worldHeight - 28);
    this.lootItems.push({
      id: `loot_${this.nextLootId++}`,
      kind: 'ammo',
      x: lx1,
      y: ly1,
      collected: false,
      spawnTime: this.time,
    });
    if (this.player.grenadesLeft < this.player.maxGrenades) {
      this.player.grenadesLeft = Math.min(this.player.maxGrenades, this.player.grenadesLeft + 1);
    }
    const dropMedkit = this.player.hp < this.player.maxHp ? Math.random() < 0.65 : Math.random() < 0.25;
    if (dropMedkit) {
      const lx2 = clamp(enemy.x + 16, 28, this.worldWidth - 28);
      const ly2 = clamp(enemy.y + 8, 28, this.worldHeight - 28);
      this.lootItems.push({
        id: `loot_${this.nextLootId++}`,
        kind: 'medkit',
        x: lx2,
        y: ly2,
        collected: false,
        spawnTime: this.time,
      });
    }
    this.spawnImpactSparks(enemy.x, enemy.y, '#fde047', 12);
    this.spawnFloatingText(
      enemy.x,
      enemy.y - 30,
      dropMedkit ? '击毙军官！掉落弹药+医疗包 (手榴弹+1)' : '击毙军官！掉落弹药补给 (手榴弹+1)',
      '#fde047'
    );
  }

  private maybeDropEnemyLoot(enemy: Enemy): void {
    // Tightened recovery: standard troops drop scarce ammo crates, with rare medkit drops
    if (
      enemy.kind !== 'infantry' &&
      enemy.kind !== 'grenadier' &&
      enemy.kind !== 'bayonet' &&
      enemy.kind !== 'sapper'
    ) {
      return;
    }
    const dropThreshold = this.isEndlessLevel() ? 0.34 : 0.28;
    if (Math.random() >= dropThreshold) return;

    const firearmEnabled = this.player.hasFirearm;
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
          this.triggerPlayerSpeech('rescue');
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
        this.triggerPlayerSpeech('loot');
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

  // Throttled helper: find a nearby cover position behind sandbags/crates/aircraft opposite the player
  private findNearbyCoverPoint(
    enemy: Enemy,
    threatX: number,
    threatY: number,
    solidColliders: Rect[],
    visionBlockers: Rect[]
  ): Vec2 | null {
    let bestSpot: Vec2 | null = null;
    let bestScore = Infinity;

    for (const obs of this.obstacles) {
      if (obs.destroyed || !obs.blocksBullets) continue;
      const cx = obs.x + obs.w / 2;
      const cy = obs.y + obs.h / 2;
      const dToCover = dist(enemy.x, enemy.y, cx, cy);
      if (dToCover > 190 || dToCover < 12) continue;

      const awayAngle = Math.atan2(cy - threatY, cx - threatX);
      const offsetDist = Math.max(obs.w, obs.h) * 0.5 + enemy.radius + 10;
      const candX = clamp(cx + Math.cos(awayAngle) * offsetDist, 28, this.worldWidth - 28);
      const candY = clamp(cy + Math.sin(awayAngle) * offsetDist, 28, this.worldHeight - 28);

      // Must not sit inside another collider and should block direct sight from player
      if (solidColliders.some((r) => pointInRect(candX, candY, r))) continue;
      const blocksShot = !hasLineOfSight(candX, candY, threatX, threatY, visionBlockers);
      const score = dist(enemy.x, enemy.y, candX, candY) + (blocksShot ? -60 : 40);
      if (score < bestScore) {
        bestScore = score;
        bestSpot = { x: candX, y: candY };
      }
    }

    // Also consider aircraft fuselages/wrecks as tactical cover!
    for (const a of this.aircraft) {
      const dToPlane = dist(enemy.x, enemy.y, a.x, a.y);
      if (dToPlane > 210 || dToPlane < 24) continue;
      const awayAngle = Math.atan2(a.y - threatY, a.x - threatX);
      const candX = clamp(a.x + Math.cos(awayAngle) * 44, 28, this.worldWidth - 28);
      const candY = clamp(a.y + Math.sin(awayAngle) * 44, 28, this.worldHeight - 28);
      if (solidColliders.some((r) => pointInRect(candX, candY, r))) continue;
      const score = dist(enemy.x, enemy.y, candX, candY) - 25;
      if (score < bestScore) {
        bestScore = score;
        bestSpot = { x: candX, y: candY };
      }
    }

    return bestSpot;
  }

  private triggerEnemyFullAlert(
    e: Enemy,
    aToP: number,
    isLocalChaseMode: boolean,
    localChaseDur: number | undefined,
    calloutText = '！发现目标，包抄！',
    isCloseBump = false
  ): void {
    const p = this.player;
    e.suspicion = 1;
    e.state = 'alert';
    e.alertPopTimer = 1.25;
    e.investigatePos = null;
    e.investigateScanTimer = 0;
    e.waitTimer = 0;
    e.lastKnownPlayerPos = { x: p.x, y: p.y };
    e.losLostTimer = 0;
    e.lostTargetTimer = 0;
    e.stagnantTimer = 0;
    e.returningHome = false;
    e.disengageGraceTimer = 0;
    if (isCloseBump) {
      // Smooth turning handles rotation (~0.5s); only tighten response readiness
      e.fireCooldown = Math.min(e.fireCooldown, 0.35);
    }
    soundEngine.playEnemySpotAlert();
    this.triggerEnemySpeech(e, 'spotted');
    this.triggerPlayerSpeech('spotted');

    // Cooperative Shout (传声筒机制): visual shout ring + chain-alert companions within 220px to flank!
    this.waves.push({
      x: e.x,
      y: e.y,
      radius: 10,
      maxRadius: 220,
      life: 0.45,
      maxLife: 0.45,
      color: '#fb923c',
      lineWidth: 2.0,
    });
    this.spawnFloatingText(e.x, e.y - 26, calloutText, '#fb923c');

    const chainBuddies = this.enemies.filter(
      (ally) =>
        ally !== e &&
        ally.alive &&
        ally.state === 'patrol' &&
        !ally.returningHome &&
        ally.disengageGraceTimer <= 0 &&
        dist(e.x, e.y, ally.x, ally.y) <= 220
    );
    chainBuddies.forEach((backupBuddy, idx) => {
      const side = idx % 2 === 0 ? 1 : -1;
      const flankAng = aToP + side * Math.PI * 0.42;
      const flankX = clamp(p.x + Math.cos(flankAng) * 72, 28, this.worldWidth - 28);
      const flankY = clamp(p.y + Math.sin(flankAng) * 72, 28, this.worldHeight - 28);
      backupBuddy.state = 'alert';
      backupBuddy.suspicion = 1;
      backupBuddy.waitTimer = 0;
      backupBuddy.alertPopTimer = 1.05;
      backupBuddy.vigilantTimer = Math.max(backupBuddy.vigilantTimer, 4.5);
      backupBuddy.rallyTarget = { x: flankX, y: flankY };
      backupBuddy.lastKnownPlayerPos = { x: p.x, y: p.y };
      backupBuddy.losLostTimer = 0;
      backupBuddy.lostTargetTimer = 0;
      backupBuddy.stagnantTimer = 0;
      if (isLocalChaseMode && localChaseDur !== undefined) {
        backupBuddy.chaseTimer = localChaseDur;
      }
      this.spawnFloatingText(backupBuddy.x, backupBuddy.y - 24, '！包抄合围！', '#fb923c');
    });

    if (isLocalChaseMode && localChaseDur !== undefined) {
      e.chaseTimer = localChaseDur;
      e.whistleRingTimer = 0.75;
      e.fireCooldown = isCloseBump ? Math.min(e.fireCooldown, 0.28) : Math.max(e.fireCooldown, 0.45);
      soundEngine.playOfficerWhistle();

      if (this.alertStatus === 'STEALTH') {
        this.alertStatus = 'ALERT';
        this.alarmCount++;
        this.alarmFlash = 0.85;
        this.addShake(4.8);
        this.spawnFloatingText(
          p.x,
          p.y - 28,
          isCloseBump
            ? '贴身撞见哨兵！快拉开距离！'
            : this.currentLevel.terrainStyle === 'river_crossing'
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
      this.triggerAlarm(isCloseBump ? `近身撞见${roleName}！警报拉响！` : `被${roleName}发现！警报拉响！`);
    }
  }

  private updateEnemies(dt: number, solidColliders: Rect[], visionBlockers: Rect[]): void {
    const p = this.player;
    const localChaseDur = this.currentLevel.localAlertChaseDuration;
    const isLocalChaseMode = localChaseDur !== undefined && localChaseDur > 0;
    const fenceBlockers = this.obstacles.filter((o) => !o.destroyed && o.kind === 'fence');

    for (const e of this.enemies) {
      if (!e.alive) continue;

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.staggerTimer > 0) e.staggerTimer = Math.max(0, e.staggerTimer - dt);
      if (e.muzzleFlash > 0) e.muzzleFlash = Math.max(0, e.muzzleFlash - dt);
      if (e.fireCooldown > 0) e.fireCooldown = Math.max(0, e.fireCooldown - dt);
      if (e.alertPopTimer > 0) e.alertPopTimer = Math.max(0, e.alertPopTimer - dt);
      if (e.whistleCooldown > 0) e.whistleCooldown = Math.max(0, e.whistleCooldown - dt);
      if (e.whistleRingTimer > 0) e.whistleRingTimer = Math.max(0, e.whistleRingTimer - dt);
      if (e.grenadeCooldown > 0) e.grenadeCooldown = Math.max(0, e.grenadeCooldown - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.vigilantTimer > 0) e.vigilantTimer = Math.max(0, e.vigilantTimer - dt);
      if (e.reloadRushTimer > 0) e.reloadRushTimer = Math.max(0, e.reloadRushTimer - dt);
      if (e.sabotageCooldown > 0) e.sabotageCooldown = Math.max(0, e.sabotageCooldown - dt);
      if (e.coverSearchCooldown > 0) e.coverSearchCooldown = Math.max(0, e.coverSearchCooldown - dt);
      if (e.disengageGraceTimer > 0) e.disengageGraceTimer = Math.max(0, e.disengageGraceTimer - dt);
      if (e.guardTimer > 0) {
        e.guardTimer = Math.max(0, e.guardTimer - dt);
        if (e.guardTimer === 0) e.guardingOfficerId = null;
      }
      if (e.panicDodgeTimer > 0) {
        e.panicDodgeTimer = Math.max(0, e.panicDodgeTimer - dt);
        if (e.panicDodgeTimer === 0) e.panicDodgeDir = null;
      }
      if (e.overheatTimer > 0) {
        e.overheatTimer = Math.max(0, e.overheatTimer - dt);
        // Subtle cooling steam puffs during Gunner reload/cooling window
        if (Math.random() < dt * 8) {
          this.particles.push({
            x: e.x + Math.cos(e.angle) * 14,
            y: e.y + Math.sin(e.angle) * 14,
            vx: (Math.random() - 0.5) * 16,
            vy: -18 - Math.random() * 14,
            size: 2.5 + Math.random() * 2,
            color: '#e2e8f0',
            alpha: 0.72,
            life: 0.34,
            maxLife: 0.34,
            drag: 0.94,
          });
        }
      }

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

      // Brief melee stagger (~0.42s): interrupts gunfire/aiming and pauses enemy movement & attacks
      if (e.staggerTimer > 0) {
        e.aimTimer = 0;
        e.burstRemaining = 0;
        continue;
      }

      // EVERY-FRAME PERCEPTION (never throttled by aiDecisionTimer):
      let dToP = dist(e.x, e.y, p.x, p.y);
      let aToP = Math.atan2(p.y - e.y, p.x - e.x);
      let relAngleFromEnemy = Math.abs(angleDiff(e.angle, aToP));
      // Rear 120° stealth backstab protection cone (±60° from straight behind)
      let isBehindEnemy = relAngleFromEnemy >= REAR_STEALTH_ANGLE_MIN;

      // 1) True physical face-to-face overlap (< 20px):
      // Only allows fast "!" trigger when genuinely overlapping from front/sides (NEVER from rear 120° backstab sector!)
      if (dToP < COLLISION_ALERT_RADIUS && hasLineOfSight(e.x, e.y, p.x, p.y, solidColliders)) {
        const wasBehindBeforePush = isBehindEnemy;
        const minSep = COLLISION_ALERT_RADIUS;
        if (dToP < minSep) {
          const pushAngle = dToP > 0.01 ? aToP : e.angle;
          const overlap = minSep - dToP;
          const pPos: Vec2 = {
            x: p.x + Math.cos(pushAngle) * (overlap * 0.65),
            y: p.y + Math.sin(pushAngle) * (overlap * 0.65),
          };
          for (const r of solidColliders) resolveCircleRect(pPos, p.radius, r);
          p.x = clamp(pPos.x, 18, this.worldWidth - 18);
          p.y = clamp(pPos.y, 18, this.worldHeight - 18);

          const ePos: Vec2 = {
            x: e.x - Math.cos(pushAngle) * (overlap * 0.35),
            y: e.y - Math.sin(pushAngle) * (overlap * 0.35),
          };
          for (const r of solidColliders) resolveCircleRect(ePos, e.radius, r);
          e.x = clamp(ePos.x, 20, this.worldWidth - 20);
          e.y = clamp(ePos.y, 20, this.worldHeight - 20);

          dToP = dist(e.x, e.y, p.x, p.y);
          aToP = Math.atan2(p.y - e.y, p.x - e.x);
          relAngleFromEnemy = Math.abs(angleDiff(e.angle, aToP));
          isBehindEnemy = relAngleFromEnemy >= REAR_STEALTH_ANGLE_MIN;
        }

        if (!wasBehindBeforePush) {
          if (e.state === 'patrol') {
            this.triggerEnemyFullAlert(e, aToP, isLocalChaseMode, localChaseDur, '！贴脸撞见！', true);
          } else {
            e.angle = rotateToward(e.angle, aToP, ENEMY_SMOOTH_TURN_SPEED * dt);
            e.fireCooldown = Math.min(e.fireCooldown, 0.26);
          }
        }
      }

      // Sorghum concealment shrinks forward vision range, while enemies within close range still spot player
      const effectivePatrolVision = p.inSorghum
        ? Math.min(e.visionRange, SORGHUM_DETECT_RANGE)
        : e.visionRange;
      const effectiveFov = e.vigilantTimer > 0 ? e.visionFov * 1.45 : e.visionFov;

      const blockedByFence =
        fenceBlockers.length > 0 && !hasLineOfSight(e.x, e.y, p.x, p.y, fenceBlockers);

      // 2) Forward Vision Cone Perception (360° intuition ring removed; strict per-frame suspicion rate lock)
      let seesPlayerInCone = false;
      if (e.state === 'patrol') {
        const hasVisionLos =
          dToP <= effectivePatrolVision &&
          hasLineOfSight(e.x, e.y, p.x, p.y, visionBlockers);

        seesPlayerInCone =
          (this.alertStatus === 'STEALTH' ||
            isLocalChaseMode ||
            (!e.returningHome && e.disengageGraceTimer <= 0)) &&
          !(e.returningHome && e.disengageGraceTimer > 0 && blockedByFence) &&
          !isBehindEnemy &&
          dToP <= effectivePatrolVision &&
          relAngleFromEnemy <= effectiveFov * 0.5 &&
          hasVisionLos;

        if (seesPlayerInCone) {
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

          let fillRate = 0;
          const farThreshold = effectivePatrolVision * 0.65;
          if (dToP < 100) {
            const tClose = 1 - clamp(dToP / 100, 0, 1);
            fillRate = 0.86 + tClose * 0.1;
          } else if (dToP <= farThreshold) {
            const tMid = 1 - clamp((dToP - 100) / Math.max(1, farThreshold - 100), 0, 1);
            fillRate = 0.8 + tMid * 0.1;
          } else {
            const tFar =
              1 -
              clamp(
                (dToP - farThreshold) / Math.max(1, effectivePatrolVision - farThreshold),
                0,
                1
              );
            fillRate = 0.7 + tFar * 0.12;
          }

          // Extra 20% vision slowdown on Level 1 for generous stealth/melee windows
          const levelSpeedMult = this.currentLevel.id === 1 ? 0.8 : 1.0;
          fillRate *= levelSpeedMult;

          // Hard single-frame suspicion gain cap: max 0.92/sec (92/100 per sec -> >= ~1.09s from 0 to "!")
          const maxFrameGain = MAX_SUSPICION_GAIN_PER_SEC * levelSpeedMult * dt;
          const deltaSuspicion = Math.min(dt * fillRate, maxFrameGain);
          e.suspicion = Math.min(1, e.suspicion + deltaSuspicion);

          if (!e.suspicionSoundPlayed && e.suspicion >= 0.04) {
            e.suspicionSoundPlayed = true;
            soundEngine.playSuspicionCue();
            this.triggerEnemySpeech(e, 'suspicious');
          }

          if (e.suspicion >= 1) {
            this.triggerEnemyFullAlert(
              e,
              aToP,
              isLocalChaseMode,
              localChaseDur,
              '！发现目标，包抄！',
              false
            );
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
            e.lastKnownPlayerPos = { x: p.x, y: p.y };
            e.fireCooldown = Math.max(e.fireCooldown, 0.45);
          }
        }
      }

      if (e.state === 'patrol') {
        e.aimTimer = 0;
        if (seesPlayerInCone) {
          // Smoothly track visible target in vision cone (~0.5s for 180°) while "?" fills
          e.angle = rotateToward(e.angle, aToP, ENEMY_SMOOTH_TURN_SPEED * dt);
        } else if (e.investigatePos) {
          // Acoustic Investigation state: smoothly turn & walk over to last heard sound, scan 2.5s, then return to patrol
          const dSound = dist(e.x, e.y, e.investigatePos.x, e.investigatePos.y);
          if (dSound <= 28 || e.investigateScanTimer > 0) {
            if (e.investigateScanTimer <= 0) {
              e.investigateScanTimer = 2.4 + Math.random() * 0.6;
            }
            e.investigateScanTimer -= dt;
            e.angle += Math.sin(this.time * 4.6 + e.scanPhase) * 2.4 * dt;
            if (e.investigateScanTimer <= 0) {
              e.investigatePos = null;
              e.lookAtTarget = null;
              e.lookAtTimer = 0;
            }
          } else {
            const targetA = Math.atan2(e.investigatePos.y - e.y, e.investigatePos.x - e.x);
            e.angle = rotateToward(e.angle, targetA, ENEMY_SMOOTH_TURN_SPEED * dt);
            let moveAngle = targetA;
            const probeX = e.x + Math.cos(moveAngle) * 26;
            const probeY = e.y + Math.sin(moveAngle) * 26;
            if (!hasLineOfSight(e.x, e.y, probeX, probeY, solidColliders)) {
              moveAngle += 0.9 * e.avoidDir;
            }
            const pos: Vec2 = {
              x: e.x + Math.cos(moveAngle) * e.speed * 0.94 * dt,
              y: e.y + Math.sin(moveAngle) * e.speed * 0.94 * dt,
            };
            for (const r of solidColliders) resolveCircleRect(pos, e.radius, r);
            e.x = clamp(pos.x, 20, this.worldWidth - 20);
            e.y = clamp(pos.y, 20, this.worldHeight - 20);
            e.stepTimer += dt * 7;
          }
        } else if (e.lookAtTimer > 0 && e.lookAtTarget) {
          // Smoothly turn toward an acoustic distraction (e.g. village dog bark, gunshot, roll)
          e.lookAtTimer = Math.max(0, e.lookAtTimer - dt);
          const lookAngle = Math.atan2(e.lookAtTarget.y - e.y, e.lookAtTarget.x - e.x);
          e.angle = rotateToward(e.angle, lookAngle, ENEMY_SMOOTH_TURN_SPEED * dt);
          if (e.lookAtTimer <= 0) {
            e.lookAtTarget = null;
          }
        } else if (e.returningHome && e.waypoints.length > 0) {
          // Smoothly return to original spawn / patrol starting point with obstacle avoidance
          const homeWp = e.waypoints[0];
          const dHome = dist(e.x, e.y, homeWp.x, homeWp.y);
          if (dHome <= 14) {
            e.returningHome = false;
            e.waitTimer = 0.5;
            e.waypointIndex = e.waypoints.length > 1 ? 1 : 0;
            e.angle = rotateToward(e.angle, e.homeAngle, ENEMY_SMOOTH_TURN_SPEED * dt);
          } else {
            const targetA = Math.atan2(homeWp.y - e.y, homeWp.x - e.x);
            e.angle = rotateToward(e.angle, targetA, ENEMY_SMOOTH_TURN_SPEED * dt);
            let moveAngle = targetA;
            const probeX = e.x + Math.cos(moveAngle) * 28;
            const probeY = e.y + Math.sin(moveAngle) * 28;
            if (!hasLineOfSight(e.x, e.y, probeX, probeY, solidColliders)) {
              const leftA = moveAngle - 0.9 * e.avoidDir;
              const rightA = moveAngle + 0.9 * e.avoidDir;
              if (
                hasLineOfSight(
                  e.x,
                  e.y,
                  e.x + Math.cos(leftA) * 28,
                  e.y + Math.sin(leftA) * 28,
                  solidColliders
                )
              ) {
                moveAngle = leftA;
              } else if (
                hasLineOfSight(
                  e.x,
                  e.y,
                  e.x + Math.cos(rightA) * 28,
                  e.y + Math.sin(rightA) * 28,
                  solidColliders
                )
              ) {
                moveAngle = rightA;
              } else {
                moveAngle += Math.PI * 0.5 * e.avoidDir;
                e.stuckTimer += dt;
                if (e.stuckTimer > 0.7) {
                  e.avoidDir *= -1;
                  e.stuckTimer = 0;
                }
              }
            }
            const pos: Vec2 = {
              x: e.x + Math.cos(moveAngle) * e.speed * 0.92 * dt,
              y: e.y + Math.sin(moveAngle) * e.speed * 0.92 * dt,
            };
            for (const r of solidColliders) resolveCircleRect(pos, e.radius, r);
            e.x = clamp(pos.x, 20, this.worldWidth - 20);
            e.y = clamp(pos.y, 20, this.worldHeight - 20);
            e.stepTimer += dt * 7;
          }
        } else if (e.waypoints.length <= 1) {
          const homeWp = e.waypoints[0];
          if (homeWp && dist(e.x, e.y, homeWp.x, homeWp.y) > 16) {
            e.returningHome = true;
          } else {
            e.scanPhase += dt * 0.85;
            e.angle = e.homeAngle + Math.sin(e.scanPhase) * 0.44;
          }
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
              e.angle = rotateToward(e.angle, targetA, ENEMY_SMOOTH_TURN_SPEED * dt);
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
        // ALERT / COMBAT TACTICAL AI — differentiated by enemy class & throttled every 0.25~0.38s!
        const alertStartX = e.x;
        const alertStartY = e.y;
        const alertStartDist = dToP;

        const alertSightRange = isLocalChaseMode
          ? p.inSorghum
            ? SORGHUM_DETECT_RANGE + 8
            : 340
          : p.inSorghum
            ? 145
            : 480;
        const canSeePlayer =
          (dToP <= alertSightRange || dToP <= 72) &&
          hasLineOfSight(e.x, e.y, p.x, p.y, visionBlockers);
        const blockedBySolid = !hasLineOfSight(e.x, e.y, p.x, p.y, solidColliders);

        if (canSeePlayer) {
          e.losLostTimer = 0;
          e.lastKnownPlayerPos = { x: p.x, y: p.y };
        } else {
          e.losLostTimer += dt;
        }

        // Universal 5-second disengage & return-home timeout when target is out of sight,
        // blocked by uncut barbed wire, OR blocked by solid cover/obstacles and unable to approach!
        const isBlockedAndStagnant = blockedBySolid && e.stagnantTimer >= 0.45;
        const hasClearDirectEngagement =
          canSeePlayer && !blockedByFence && !isBlockedAndStagnant;
        if (!hasClearDirectEngagement) {
          e.lostTargetTimer += dt;
        } else {
          e.lostTargetTimer = Math.max(0, e.lostTargetTimer - dt * 2.5);
        }

        if (!this.currentLevel.startInCombat && e.lostTargetTimer >= 5.0) {
          this.disengageEnemyToPatrol(e);
          continue;
        }

        if (isLocalChaseMode) {
          if (canSeePlayer) {
            e.chaseTimer = localChaseDur;
          } else {
            e.chaseTimer = Math.max(0, e.chaseTimer - dt);
            if (e.chaseTimer <= 0) {
              this.disengageEnemyToPatrol(e);
              continue;
            }
          }
        }

        // Anti-wallhack: after >2.0s out of sight (behind cover/sorghum), enemy searches lastKnownPlayerPos!
        const lostTrack = !canSeePlayer && e.losLostTimer >= 2.0 && e.lastKnownPlayerPos !== null;

        // Reload & Post-Roll Pressure: bayonet troopers (and close-range infantry in L3+) rush openings!
        const detectsOpening =
          (p.reloadTimer > 0 || (e.kind === 'bayonet' && p.rollRecoverTimer > 0)) &&
          dToP <= 330 &&
          (canSeePlayer || e.losLostTimer < 1.5) &&
          (e.kind === 'bayonet' ||
            (e.kind === 'infantry' && this.currentLevel.id >= 3 && dToP <= 230));
        if (detectsOpening) {
          if (e.reloadRushTimer <= 0.1) {
            soundEngine.playBayonetCharge();
            this.spawnFloatingText(
              e.x,
              e.y - 26,
              p.reloadTimer > 0 ? '趁他换弹！拼刺刀！' : '抓翻滚破绽！突刺！',
              '#ef4444'
            );
          }
          e.reloadRushTimer = Math.max(e.reloadRushTimer, 2.2);
          e.aimTimer = 0;
          e.coverTarget = null;
          e.coverHoldTimer = 0;
        }

        const isSapperTargetingBridge =
          e.kind === 'sapper' && this.defenseBridge !== null && this.defenseBridge.hp > 0;
        const isBayonetRushing = e.kind === 'bayonet' || e.reloadRushTimer > 0;

        // Throttled Tactical Evaluation (every 0.25 ~ 0.38s -> smooth 60fps on desktop & mobile!)
        e.aiDecisionTimer -= dt;
        if (e.aiDecisionTimer <= 0) {
          e.aiDecisionTimer = 0.25 + Math.random() * 0.13;

          // 1) Check active player grenades to scatter away from blast zone
          if (e.kind !== 'sapper' && e.kind !== 'gunner' && e.panicDodgeTimer <= 0) {
            for (const g of this.grenades) {
              if (!g.fromPlayer) continue;
              const dg = dist(e.x, e.y, g.targetX, g.targetY);
              if (dg <= g.blastRadius + 46) {
                const awayA = dg > 2 ? Math.atan2(e.y - g.targetY, e.x - g.targetX) : Math.random() * Math.PI * 2;
                e.panicDodgeTimer = 0.78;
                e.panicDodgeDir = { x: Math.cos(awayA), y: Math.sin(awayA) };
                e.alertPopTimer = Math.max(e.alertPopTimer, 0.75);
                e.aimTimer = 0;
                break;
              }
            }
          }

          // 2) Infantry cover-seeking: low HP (<50%) OR after firing 2 shots -> seek nearby sandbag/wreck cover!
          if (
            e.kind === 'infantry' &&
            !this.isDefenseLevel() &&
            e.reloadRushTimer <= 0 &&
            e.panicDodgeTimer <= 0 &&
            e.coverHoldTimer <= 0 &&
            e.coverSearchCooldown <= 0 &&
            !e.coverTarget &&
            (e.hp <= e.maxHp * 0.5 || e.shotsFiredSinceCover >= 2) &&
            canSeePlayer
          ) {
            const spot = this.findNearbyCoverPoint(e, p.x, p.y, solidColliders, visionBlockers);
            if (spot) {
              e.coverTarget = spot;
              e.aimTimer = 0;
            }
          }

          // 3) Gunner suppressive fire trigger: player just ducked behind cover -> 3s suppression!
          if (
            e.kind === 'gunner' &&
            e.overheatTimer <= 0 &&
            e.suppressTimer <= 0 &&
            !canSeePlayer &&
            e.losLostTimer > 0.15 &&
            e.losLostTimer < 2.2 &&
            dToP <= 390 &&
            e.lastKnownPlayerPos
          ) {
            e.suppressTimer = 3.0;
            e.suppressTarget = { ...e.lastKnownPlayerPos };
            this.spawnFloatingText(e.x, e.y - 26, '火力压制掩体！', '#fb923c');
          }
        }

        // Infantry cover-hold timer countdown when tucked behind cover
        let holdingCover = false;
        if (e.coverTarget && e.kind === 'infantry' && e.reloadRushTimer <= 0 && e.panicDodgeTimer <= 0) {
          const dCov = dist(e.x, e.y, e.coverTarget.x, e.coverTarget.y);
          if (dCov <= 16) {
            if (e.coverHoldTimer <= 0) {
              e.coverHoldTimer = 1.2;
            }
            e.coverHoldTimer -= dt;
            holdingCover = true;
            if (e.coverHoldTimer <= 0) {
              // Done ducking — peek out and resume shooting!
              e.coverTarget = null;
              e.shotsFiredSinceCover = 0;
              e.coverSearchCooldown = 3.4;
              e.fireCooldown = Math.min(e.fireCooldown, 0.25);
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

        // Resolve officer bodyguard target if guarding a living Officer
        let guardPos: Vec2 | null = null;
        if (e.guardingOfficerId && e.guardTimer > 0) {
          const boss = this.enemies.find((o) => o.id === e.guardingOfficerId && o.alive);
          if (boss) {
            const toThreat = Math.atan2(p.y - boss.y, p.x - boss.x);
            guardPos = {
              x: clamp(boss.x + Math.cos(toThreat) * 58, 26, this.worldWidth - 26),
              y: clamp(boss.y + Math.sin(toThreat) * 58, 26, this.worldHeight - 26),
            };
          } else {
            e.guardingOfficerId = null;
            e.guardTimer = 0;
          }
        }

        const defenseLineX = this.currentLevel.defenseLineX ?? 136;
        const bridge = this.defenseBridge;

        // Compute class-aware navigation destination
        let navTargetX = p.x;
        let navTargetY = p.y;
        let isRetreating = false;

        if (e.panicDodgeTimer > 0 && e.panicDodgeDir) {
          navTargetX = e.x + e.panicDodgeDir.x * 120;
          navTargetY = e.y + e.panicDodgeDir.y * 120;
        } else if (isSapperTargetingBridge && bridge) {
          navTargetX = bridge.x + bridge.w + 8;
          navTargetY = clamp(e.y, bridge.y + 18, bridge.y + bridge.h - 18);
        } else if (e.coverTarget && !holdingCover) {
          navTargetX = e.coverTarget.x;
          navTargetY = e.coverTarget.y;
        } else if (guardPos && !this.isDefenseLevel()) {
          navTargetX = guardPos.x;
          navTargetY = guardPos.y;
        } else if (isBayonetRushing) {
          const targetPx = lostTrack && e.lastKnownPlayerPos ? e.lastKnownPlayerPos.x : p.x;
          const targetPy = lostTrack && e.lastKnownPlayerPos ? e.lastKnownPlayerPos.y : p.y;
          // Bayonet troopers curve laterally to flank unless exploiting reload/roll-end or very close!
          if (e.kind === 'bayonet' && e.reloadRushTimer <= 0 && dToP > 82 && !lostTrack) {
            const perpAngle = aToP + Math.PI * 0.5 * e.flankSide;
            navTargetX = clamp(targetPx + Math.cos(perpAngle) * 68, 28, this.worldWidth - 28);
            navTargetY = clamp(targetPy + Math.sin(perpAngle) * 68, 28, this.worldHeight - 28);
          } else {
            navTargetX = targetPx;
            navTargetY = targetPy;
          }
        } else if (e.kind === 'officer' && !this.isDefenseLevel() && canSeePlayer && dToP < 175) {
          // Officer kites backward while shooting to maintain mid-long backline standoff!
          isRetreating = true;
          const backA = aToP + Math.PI;
          navTargetX = clamp(e.x + Math.cos(backA) * 110, 28, this.worldWidth - 28);
          navTargetY = clamp(e.y + Math.sin(backA) * 110, 28, this.worldHeight - 28);
        } else if (this.isDefenseLevel()) {
          navTargetX = defenseLineX - 48;
          navTargetY = e.isCourier ? 150 : e.rallyTarget ? e.rallyTarget.y : e.y;
        } else if (isLocalChaseMode || lostTrack) {
          navTargetX = e.lastKnownPlayerPos?.x ?? p.x;
          navTargetY = e.lastKnownPlayerPos?.y ?? p.y;
        } else if (e.rallyTarget) {
          navTargetX = e.rallyTarget.x;
          navTargetY = e.rallyTarget.y;
        }

        const distToNav = dist(e.x, e.y, navTargetX, navTargetY);
        const navAngle = Math.atan2(navTargetY - e.y, navTargetX - e.x);

        // Crisp angular turn speed: ~20 rad/s rotates 180° in ~0.15s (gunner slightly heavier at 10.5 rad/s)
        const turnRate = 7.0;

        // Infantry holds steady while in 0.4s red-line aiming phase
        const isInfantryAiming = e.kind === 'infantry' && e.aimTimer > 0 && e.reloadRushTimer <= 0;

        if (!isInfantryAiming) {
          if (isSapperTargetingBridge || e.panicDodgeTimer > 0) {
            e.angle = rotateToward(e.angle, navAngle, turnRate * dt);
          } else if (e.kind === 'gunner' && e.suppressTimer > 0 && e.suppressTarget) {
            const supA = Math.atan2(e.suppressTarget.y - e.y, e.suppressTarget.x - e.x);
            const sweep = Math.sin(this.time * 5.2 + e.scanPhase) * 0.22;
            e.angle = rotateToward(e.angle, supA + sweep, 6.5 * dt);
          } else if ((isLocalChaseMode || lostTrack) && !canSeePlayer && distToNav < 26) {
            // Reached last known position after losing LOS: sweep left-right searching!
            e.angle += Math.sin(this.time * 4.8 + e.scanPhase) * 2.5 * dt;
          } else {
            const desiredAngle = isRetreating
              ? aToP
              : isBayonetRushing && !lostTrack
                ? aToP
                : canSeePlayer
                  ? aToP
                  : navAngle;
            e.angle = rotateToward(e.angle, desiredAngle, turnRate * dt);
          }
        }

        const preferredDist = isBayonetRushing
          ? 16
          : e.kind === 'gunner'
            ? 250
            : e.kind === 'grenadier'
              ? 195
              : e.kind === 'officer'
                ? 230
                : 175;
        const sapperAtBridge =
          isSapperTargetingBridge &&
          bridge !== null &&
          e.x <= bridge.x + bridge.w + 22 &&
          e.y >= bridge.y - 10 &&
          e.y <= bridge.y + bridge.h + 10;

        const shouldAdvance =
          !isInfantryAiming &&
          !holdingCover &&
          !(e.kind === 'gunner' && (e.suppressTimer > 0 || e.overheatTimer > 0)) &&
          (e.panicDodgeTimer > 0
            ? true
            : e.coverTarget !== null
              ? distToNav > 14
              : isRetreating
                ? true
                : guardPos !== null && !this.isDefenseLevel()
                  ? distToNav > 24
                  : isSapperTargetingBridge
                    ? !sapperAtBridge
                    : isBayonetRushing
                      ? lostTrack
                        ? distToNav >= 24
                        : dToP > preferredDist
                      : this.isDefenseLevel()
                        ? e.isCourier
                          ? true
                          : e.kind === 'gunner'
                            ? !canSeePlayer || dToP > 235
                            : true
                        : isLocalChaseMode || lostTrack
                          ? canSeePlayer
                            ? dToP > preferredDist
                            : distToNav >= 26
                          : !canSeePlayer || dToP > preferredDist);

        if (shouldAdvance) {
          const chaseMult =
            e.panicDodgeTimer > 0
              ? 1.55
              : isSapperTargetingBridge
                ? 1.24
                : e.reloadRushTimer > 0
                  ? 1.68
                  : e.kind === 'bayonet'
                    ? 1.38
                    : isRetreating
                      ? 0.96
                      : e.coverTarget
                        ? 1.38
                        : this.isDefenseLevel()
                          ? e.isCourier
                            ? 1.15
                            : e.kind === 'gunner'
                              ? 1.05
                              : e.kind === 'officer'
                                ? 1.22
                                : e.kind === 'grenadier'
                                  ? 1.1
                                  : 1.15
                          : e.kind === 'gunner'
                            ? 1.05
                            : e.kind === 'officer'
                              ? 1.32
                              : e.kind === 'grenadier'
                                ? 1.28
                                : 1.36;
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
          e.stepTimer += dt * (e.reloadRushTimer > 0 ? 13 : 9);
        }

        // Measure movement progress toward player to detect barbed-wire / obstacle stagnation
        // (counts both standstill and sideways sliding along fences when unable to close distance)
        const movedThisStep = dist(e.x, e.y, alertStartX, alertStartY);
        const closedDistToPlayer = alertStartDist - dist(e.x, e.y, p.x, p.y);
        if (
          ((blockedBySolid || blockedByFence) && closedDistToPlayer < 14 * dt) ||
          (!canSeePlayer && movedThisStep < e.speed * 0.42 * dt)
        ) {
          e.stagnantTimer += dt;
        } else if (canSeePlayer && !blockedBySolid && !blockedByFence) {
          e.stagnantTimer = Math.max(0, e.stagnantTimer - dt * 2.5);
        } else {
          e.stagnantTimer = Math.max(0, e.stagnantTimer - dt * 0.6);
        }

        // Role-specific combat attacks & abilities
        if (e.panicDodgeTimer > 0) {
          // Scattering away from player grenade — skip shooting briefly
        } else if (isSapperTargetingBridge) {
          if (sapperAtBridge && e.sabotageCooldown <= 0) {
            e.sabotageCooldown = 1.65;
            this.damageDefenseBridge(16, '日军工兵正在炸毁木桥！');
            if (this.phase !== 'PLAYING') return;
          }
        } else if (isBayonetRushing) {
          // Bayonet melee lunge at close range
          if (dToP <= e.radius + p.radius + 11 && e.fireCooldown <= 0) {
            e.fireCooldown = 1.05;
            soundEngine.playBladeSlash();
            this.spawnImpactSparks((e.x + p.x) / 2, (e.y + p.y) / 2, '#f87171', 8);
            if (p.invulnTimer <= 0) {
              this.damagePlayer(1);
              if (this.phase !== 'PLAYING') return;
            }
          } else if (
            e.kind === 'bayonet' &&
            e.reloadRushTimer <= 0 &&
            dToP > 215 &&
            canSeePlayer &&
            e.fireCooldown <= 0 &&
            Math.abs(angleDiff(e.angle, aToP)) < 0.34
          ) {
            this.fireEnemyWeapon(e, 415, 0.08, false);
            e.fireCooldown = 2.0 + Math.random() * 0.35;
          }
        } else if (e.kind === 'infantry') {
          // Skip firing while ducked behind cover
          if (!holdingCover && !e.coverTarget) {
            if (e.aimTimer > 0) {
              e.aimTimer -= dt;
              if (e.aimTimer > 0.18 && canSeePlayer) {
                e.angle = rotateToward(e.angle, aToP, 16 * dt);
                e.aimTargetX = p.x;
                e.aimTargetY = p.y;
              }
              if (!canSeePlayer && e.aimTimer > 0.18) {
                e.aimTimer = 0;
              } else if (e.aimTimer <= 0) {
                this.fireEnemyWeapon(e, 465, 0.025, false);
                e.shotsFiredSinceCover++;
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
          }
        } else if (e.kind === 'gunner') {
          // Heavy MG: 3s continuous cover suppression + clear 2.2s overheat/reload window!
          if (e.overheatTimer > 0) {
            e.burstRemaining = 0;
            e.suppressTimer = 0;
          } else if (e.suppressTimer > 0) {
            e.suppressTimer = Math.max(0, e.suppressTimer - dt);
            if (e.fireCooldown <= 0) {
              this.fireEnemyWeapon(e, 350, 0.12, true);
              e.shotsFiredSinceCover++;
              e.fireCooldown = 0.24;
            }
            if (e.suppressTimer <= 0) {
              e.suppressTarget = null;
              e.overheatTimer = 2.2;
              e.shotsFiredSinceCover = 0;
              this.spawnFloatingText(e.x, e.y - 26, '机枪散热换弹！', '#38bdf8');
            }
          } else if (e.burstRemaining > 0) {
            e.burstTimer -= dt;
            if (e.burstTimer <= 0) {
              const shotIdx = e.burstTotal - e.burstRemaining;
              const fanSpread =
                e.burstTotal > 1
                  ? (shotIdx / (e.burstTotal - 1) - 0.5) * 0.44
                  : 0;
              this.fireEnemyWeapon(e, 345, 0.05, true, fanSpread);
              e.shotsFiredSinceCover++;
              e.burstRemaining--;
              e.burstTimer = 0.11;
              if (e.burstRemaining === 0 && e.shotsFiredSinceCover >= 8) {
                e.overheatTimer = 2.2;
                e.shotsFiredSinceCover = 0;
                this.spawnFloatingText(e.x, e.y - 26, '机枪散热换弹！', '#38bdf8');
              }
            }
          } else if (
            canSeePlayer &&
            e.fireCooldown <= 0 &&
            Math.abs(angleDiff(e.angle, aToP)) < 0.36
          ) {
            const count = 4 + Math.floor(Math.random() * 2); // 4~5 rounds
            e.burstTotal = count;
            e.burstRemaining = count;
            e.burstTimer = 0;
            e.fireCooldown = 1.65;
          }
        } else if (e.kind === 'officer') {
          // Officer: blows whistle when actively spotting player with clear path -> summons nearby eligible guards
          // Never re-locks enemies that already disengaged / are returning home / are timing out!
          if (
            canSeePlayer &&
            !blockedBySolid &&
            !blockedByFence &&
            e.lostTargetTimer < 1.5 &&
            e.whistleCooldown <= 0 &&
            dToP <= 340
          ) {
            const urgentClose = dToP <= 215;
            if (urgentClose || this.currentLevel.reinforcements.gates.length > 0) {
              e.whistleCooldown = 8.5;
              e.whistleRingTimer = 0.75;
              soundEngine.playOfficerWhistle();

              // Summon up to 3 nearby soldiers to shield the Officer (skip disengaging/returning troops)
              const bodyguards = this.enemies
                .filter(
                  (ally) =>
                    ally !== e &&
                    ally.alive &&
                    ally.kind !== 'officer' &&
                    ally.kind !== 'sapper' &&
                    !ally.returningHome &&
                    ally.disengageGraceTimer <= 0 &&
                    !(ally.state === 'alert' && ally.lostTargetTimer >= 2.0) &&
                    dist(e.x, e.y, ally.x, ally.y) <= 340
                )
                .sort((a, b) => dist(e.x, e.y, a.x, a.y) - dist(e.x, e.y, b.x, b.y))
                .slice(0, 3);
              for (const bg of bodyguards) {
                bg.state = 'alert';
                bg.suspicion = 1;
                bg.guardingOfficerId = e.id;
                bg.guardTimer = 4.5;
                bg.alertPopTimer = Math.max(bg.alertPopTimer, 0.8);
              }

              if (this.currentLevel.reinforcements.gates.length > 0) {
                this.alarmCount++;
                this.accelerateReinforcements(4.5);
                this.spawnFloatingText(
                  e.x,
                  e.y - 26,
                  bodyguards.length > 0 ? '军官吹哨！护卫靠拢·增援加速！' : '军官吹哨！增援加速！',
                  '#fde047'
                );
              } else if (bodyguards.length > 0) {
                this.spawnFloatingText(e.x, e.y - 26, '军官吹哨！附近士兵前来护卫！', '#fde047');
              }
            }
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
          // Grenadier: predictive lead hand grenade toss based on player's movement velocity!
          if (
            dToP >= 80 &&
            dToP <= 325 &&
            e.grenadeCooldown <= 0 &&
            (canSeePlayer || (e.losLostTimer < 1.5 && e.lastKnownPlayerPos !== null))
          ) {
            const leadTime = clamp(dToP / 390, 0.22, 0.62);
            const baseTx = canSeePlayer ? p.x + p.vx * leadTime * 0.65 : e.lastKnownPlayerPos!.x;
            const baseTy = canSeePlayer ? p.y + p.vy * leadTime * 0.65 : e.lastKnownPlayerPos!.y;
            this.throwEnemyGrenade(e, baseTx, baseTy);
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

        // Level 5 defense boundary breach check: non-sapper enemy crossing west line breaches!
        if (
          this.isDefenseLevel() &&
          e.kind !== 'sapper' &&
          e.alive &&
          e.x <= (this.currentLevel.defenseLineX ?? 136)
        ) {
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

    // Global alarm de-escalation: when all alive enemies have disengaged & returned to patrol,
    // reset top HUD alert status calmly back to STEALTH (except continuous combat / extraction countdown)
    if (
      !this.currentLevel.startInCombat &&
      !this.extractionCountdownActive &&
      this.alertStatus === 'ALERT'
    ) {
      const anyChasing = this.enemies.some((e) => e.alive && e.state === 'alert');
      if (!anyChasing) {
        this.alertStatus = 'STEALTH';
        this.alarmFlash = 0;
        this.pendingReinforcement = null;
        this.reinforcementTimer = Math.max(
          this.reinforcementTimer,
          this.randomReinforceDelay()
        );
        this.syncBgmMode();
        this.spawnFloatingText(p.x, p.y - 26, '甩掉追兵，警戒解除', '#4ade80');
        this.pushHud(true);
      }
    }
  }

  private disengageEnemyToPatrol(e: Enemy): void {
    e.state = 'patrol';
    e.suspicion = 0.25; // Brief "?" glance before fading cleanly as enemy turns home
    e.suspicionSoundPlayed = true;
    e.alertPopTimer = 0;
    e.lostTargetTimer = 0;
    e.losLostTimer = 0;
    e.chaseTimer = 0;
    e.stagnantTimer = 0;
    e.aimTimer = 0;
    e.burstRemaining = 0;
    e.reloadRushTimer = 0;
    e.lastKnownPlayerPos = null;
    e.rallyTarget = null;
    e.investigatePos = null;
    e.investigateScanTimer = 0;
    e.lookAtTarget = null;
    e.lookAtTimer = 0;
    e.coverTarget = null;
    e.coverHoldTimer = 0;
    e.suppressTarget = null;
    e.suppressTimer = 0;
    e.guardingOfficerId = null;
    e.guardTimer = 0;
    e.returningHome = true;
    e.disengageGraceTimer = 4.0;
    e.waypointIndex = 0;
  }

  private throwEnemyGrenade(enemy: Enemy, tx: number, ty: number): void {
    const jitterX = (Math.random() - 0.5) * 22;
    const jitterY = (Math.random() - 0.5) * 22;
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
    this.spawnFloatingText(enemy.x, enemy.y - 24, '预判手榴弹！', '#fb923c');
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
    this.notifySoundInvestigation(g.x, g.y, GRENADE_HEAR_RADIUS, 0.72);
    this.triggerNearbyEnemyExplosionSpeech(g.x, g.y, 380);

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

    // Level 5 Armored Truck takes heavy blast damage from player hand grenades!
    if (
      g.fromPlayer &&
      this.armoredTruck &&
      this.armoredTruck.alive &&
      dist(g.x, g.y, this.armoredTruck.x, this.armoredTruck.y) <= g.blastRadius + 56
    ) {
      this.damageArmoredTruck(55, '手榴弹重创装甲卡车！');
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
        // Check Level 5 Armored Truck hit: frontal armor bounces bullets; rear/flank takes chip damage!
        if (this.armoredTruck && this.armoredTruck.alive) {
          const truck = this.armoredTruck;
          const truckRect: Rect = {
            x: truck.x - truck.w / 2,
            y: truck.y - truck.h / 2,
            w: truck.w,
            h: truck.h,
          };
          const truckT = rayRectIntersectT(b.prevX, b.prevY, b.x, b.y, truckRect);
          if (truckT !== null) {
            const hx = b.prevX + (b.x - b.prevX) * truckT;
            const hy = b.prevY + (b.y - b.prevY) * truckT;
            const hitFrontalArmor = b.vx > 0 && hx < truck.x + 12;
            if (hitFrontalArmor) {
              soundEngine.playRicochet();
              this.spawnImpactSparks(hx, hy, '#fef08a', 9);
              this.spawnImpactSparks(hx, hy, '#ffffff', 5);
              if (this.ricochetHintCooldown <= 0) {
                this.ricochetHintCooldown = 2.0;
                this.spawnFloatingText(
                  truck.x - 16,
                  truck.y - 36,
                  '正面跳弹！手榴弹炸侧翼或引爆油桶！',
                  '#fde047'
                );
              }
            } else {
              this.damageArmoredTruck(10);
              this.spawnImpactSparks(hx, hy, '#fb923c', 7);
            }
            this.bullets.splice(i, 1);
            continue;
          }
        }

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
        if (this.isEndlessLevel()) {
          this.dropEndlessOfficerSupplies(e);
        } else {
          this.dropOfficerClue(e);
        }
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
      if (this.isEndlessLevel()) {
        this.recordEndlessBest();
        this.defeatReason = '赵崇德营长率突击队血战至最后一发子弹，壮烈殉国，浩气长存！';
      } else {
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
      }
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
    this.notifySoundInvestigation(b.x, b.y, GRENADE_HEAR_RADIUS, 0.75);
    this.triggerPlayerSpeech('explosion');
    this.triggerNearbyEnemyExplosionSpeech(b.x, b.y, 380);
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

    // Level 5 Armored Truck takes massive chain-blast damage from detonated highway oil barrels!
    if (
      this.armoredTruck &&
      this.armoredTruck.alive &&
      dist(b.x, b.y, this.armoredTruck.x, this.armoredTruck.y) <= blastRadius + 62
    ) {
      this.damageArmoredTruck(85, '油桶爆破重创装甲卡车！');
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
    this.triggerNearbyEnemyExplosionSpeech(bx, by, 400);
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
    this.triggerPlayerSpeech('explosion');
    this.triggerNearbyEnemyExplosionSpeech(a.x, a.y, 420);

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

    this.updateSpeechBubbles(dt);
  }

  private pickSpeechLine(lines: readonly string[]): string {
    return lines[Math.floor(Math.random() * lines.length)];
  }

  private spawnSpeechBubble(
    speakerId: string,
    faction: 'player' | 'enemy',
    x: number,
    y: number,
    text: string,
    bypassCooldown = false
  ): void {
    const now = this.elapsedTime;
    if (!bypassCooldown) {
      const until = this.speechCooldowns.get(speakerId) ?? 0;
      if (now < until) return;
    }

    // Remove any existing bubble from the same speaker so bubbles never stack on one head
    const existingIdx = this.speechBubbles.findIndex((b) => b.speakerId === speakerId);
    if (existingIdx !== -1) {
      this.speechBubbles.splice(existingIdx, 1);
    }

    // Enforce max 3 concurrent bubbles on screen to prevent visual clutter
    if (this.speechBubbles.length >= 3) {
      if (faction === 'player' || bypassCooldown) {
        const enemyIdx = this.speechBubbles.findIndex((b) => b.faction === 'enemy');
        this.speechBubbles.splice(enemyIdx !== -1 ? enemyIdx : 0, 1);
      } else {
        return;
      }
    }

    const duration = 1.45 + Math.random() * 0.35; // 1.45s ~ 1.8s
    this.speechBubbles.push({
      id: this.nextSpeechBubbleId++,
      speakerId,
      faction,
      text,
      x,
      y,
      life: duration,
      maxLife: duration,
      floatOffset: 0,
    });
    this.speechCooldowns.set(speakerId, now + 2.5);
  }

  private triggerPlayerSpeech(
    event: 'assassinate' | 'loot' | 'melee_desperate' | 'spotted' | 'explosion' | 'rescue'
  ): void {
    const LEXICON: Record<typeof event, readonly string[]> = {
      assassinate: ['干掉一个', '干净利落', '静音解决'],
      loot: ['好枪，归我了', '弹药补足'],
      melee_desperate: ['没子弹了，砍！', '拼了！'],
      spotted: ['暴露了，小心！', '跟他们拼了！'],
      explosion: ['炸得好！', '痛快！'],
      rescue: ['弟兄，撑住！'],
    };
    this.spawnSpeechBubble(
      'player',
      'player',
      this.player.x,
      this.player.y,
      this.pickSpeechLine(LEXICON[event])
    );
  }

  private triggerEnemySpeech(
    enemy: Enemy,
    event: 'suspicious' | 'spotted' | 'assassinated' | 'explosion',
    bypassCooldown = false
  ): void {
    const LEXICON: Record<typeof event, readonly string[]> = {
      suspicious: ['什么声音？', '谁在那边？'],
      spotted: ['八路！', '有偷袭！', '开火！'],
      assassinated: ['呃…！'],
      explosion: ['着火了！', '快支援！'],
    };
    this.spawnSpeechBubble(
      enemy.id,
      'enemy',
      enemy.x,
      enemy.y,
      this.pickSpeechLine(LEXICON[event]),
      bypassCooldown
    );
  }

  private triggerNearbyEnemyExplosionSpeech(x: number, y: number, radius: number): void {
    let best: Enemy | null = null;
    let bestDist = radius;
    const now = this.elapsedTime;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const until = this.speechCooldowns.get(e.id) ?? 0;
      if (now < until) continue;
      const d = dist(x, y, e.x, e.y);
      if (d <= bestDist) {
        bestDist = d;
        best = e;
      }
    }
    if (best) {
      this.triggerEnemySpeech(best, 'explosion');
    }
  }

  private updateSpeechBubbles(dt: number): void {
    for (let i = this.speechBubbles.length - 1; i >= 0; i--) {
      const b = this.speechBubbles[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.speechBubbles.splice(i, 1);
        continue;
      }
      b.floatOffset += 11 * dt;
      if (b.speakerId === 'player') {
        b.x = this.player.x;
        b.y = this.player.y;
      } else {
        const speaker = this.enemies.find((e) => e.id === b.speakerId && e.alive);
        if (speaker) {
          b.x = speaker.x;
          b.y = speaker.y;
        }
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
