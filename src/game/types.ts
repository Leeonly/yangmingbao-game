export type GamePhase = 'TITLE' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'DEFEAT';

export type AlertStatus = 'STEALTH' | 'ALERT';

export type ObjectiveType = 'destroy' | 'reach' | 'eliminate' | 'rescue' | 'sabotage' | 'recon';

export interface MissionObjective {
  id: string;
  type: ObjectiveType;
  title: string;
  current: number;
  target: number;
  completed: boolean;
  locked: boolean;
  optional?: boolean;
  badgeText?: string;
  dependsOn?: string[];
}

export interface PowerGenerator extends Rect {
  id: string;
  destroyed: boolean;
  label: string;
}

export interface IntelClue {
  id: string;
  x: number;
  y: number;
  label: string;
  collected: boolean;
  spawnTime: number;
}

export interface CoreIntelBox extends Rect {
  id: string;
  label: string;
  stolen: boolean;
  promptText?: string;
}

export interface SorghumPatch extends Rect {
  id: string;
  seed: number;
}

export interface ReconPoint {
  id: string;
  x: number;
  y: number;
  radius: number;
  label: string;
  shortLabel: string;
  progress: number; // 0 to reconDuration (1.2s)
  marked: boolean;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DogPost {
  id: string;
  x: number;
  y: number;
  walkRadius: number;
  fastRadius: number;
  label: string;
  barkCooldown: number;
  barkAnimTimer: number;
}

export interface WireBreachNode extends Rect {
  id: string;
  obstacleId: string;
  label: string;
  progress: number; // 0 to WIRE_CUT_DURATION (1.2s)
  cut: boolean;
}

export interface Bunker extends Rect {
  id: string;
  label: string;
  faceAngle: number;
  fov: number;
  range: number;
  sweepRange: number;
  sweepSpeed: number;
  sweepPhase: number;
  currentAngle: number;
  fireCooldown: number;
  burstRemaining: number;
  burstTimer: number;
  muzzleFlash: number;
  alertTimer: number;
  state: 'intact' | 'armed' | 'destroyed';
  fuseTimer: number; // 3.0s countdown after explosive planted
  smokeTimer: number;
}

export interface AmmoDepot extends Rect {
  id: string;
  label: string;
  cooldown: number;
  maxCooldown: number;
}

export interface RoadblockBridge extends Rect {
  id: string;
  label: string;
  destroyed: boolean;
  craterSlowDuration: number;
}

export interface WoundedAlly {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  angle: number;
  hp: number;
  maxHp: number;
  speed: number;
  invulnTimer: number;
  hitFlash: number;
  crouching: boolean;
  boostTimer: number;
  boostCooldown: number;
  lagShoutCooldown: number;
  stepTimer: number;
  stuckTimer: number;
  avoidDir: number;
}

export interface MortarStrike {
  id: number;
  x: number;
  y: number;
  radius: number;
  fuseTimer: number;
  maxFuse: number;
}

export interface BurningWreck {
  x: number;
  y: number;
  radius: number;
  angle: number;
  smokeTimer: number;
}

export interface Obstacle extends Rect {
  id: string;
  kind: 'sandbag' | 'tower' | 'crate' | 'fence' | 'rock';
  blocksVision: boolean;
  blocksBullets: boolean;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlash: number;
  damageSeed: number;
}

export type LootKind = 'medkit' | 'ammo';

export interface LootItem {
  id: string;
  kind: LootKind;
  x: number;
  y: number;
  collected: boolean;
  spawnTime: number;
}

export interface GroundDebris {
  seq: number;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  alpha: number;
  angle: number;
}

export interface ExtractionZone extends Rect {
  label: string;
}

export interface SpawnGate {
  id: string;
  label: string;
  x: number;
  y: number;
  edge: 'east' | 'south' | 'north' | 'west';
}

export interface PendingReinforcement {
  gate: SpawnGate;
  countdown: number;
  maxCountdown: number;
  count: number;
}

export interface Aircraft {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  state: 'intact' | 'armed' | 'destroyed';
  plantProgress: number; // 0 to 1.5 seconds
  fuseTimer: number; // countdown after armed
  smokeTimer: number;
  hitBox: Rect;
}

export interface Barrel {
  id: string;
  x: number;
  y: number;
  radius: number;
  state: 'intact' | 'igniting' | 'exploded';
  igniteTimer: number;
  chainDepth: number;
  isFuelDepot?: boolean;
  wreckAngle: number;
  smokeTimer: number;
}

export interface Searchlight {
  id: string;
  x: number;
  y: number;
  baseAngle: number;
  sweepRange: number;
  speed: number;
  phase: number;
  angle: number;
  range: number;
  fov: number; // radians
  alertTracking: boolean;
}

export type EnemyKind = 'infantry' | 'gunner' | 'officer' | 'grenadier';

export interface Enemy {
  id: string;
  kind: EnemyKind;
  x: number;
  y: number;
  radius: number;
  angle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  assassinated: boolean;
  speed: number;
  visionRange: number;
  visionFov: number; // radians
  waypoints: Vec2[];
  waypointIndex: number;
  waitTimer: number;
  waitDuration: number;
  homeAngle: number;
  scanPhase: number;
  state: 'patrol' | 'alert';
  fireCooldown: number;
  burstRemaining: number;
  burstTimer: number;
  burstTotal: number;
  // Infantry 0.4s red aim-line telegraph
  aimTimer: number;
  aimTargetX: number;
  aimTargetY: number;
  // Officer whistle ability cooldown & visual ring
  whistleCooldown: number;
  whistleRingTimer: number;
  // Grenadier throw cooldown
  grenadeCooldown: number;
  // Optional rally target for newly arrived reinforcements
  rallyTarget: Vec2 | null;
  hitFlash: number;
  knockbackVx: number;
  knockbackVy: number;
  muzzleFlash: number;
  stepTimer: number;
  stuckTimer: number;
  avoidDir: number;
  alertPopTimer: number;
  // Stealth overhead suspicion gauge (0 -> 1: yellow "?" -> red "!")
  suspicion: number;
  suspicionSoundPlayed: boolean;
  // Local pursuit de-escalation timer (used in stealth-recon & river-crossing chapters)
  chaseTimer: number;
  lastKnownPlayerPos: Vec2 | null;
  // Temporary acoustic distraction gaze (e.g., village dog bark or water splash)
  lookAtTimer: number;
  lookAtTarget: Vec2 | null;
  // Level 5 roadblock defense: crater slow debuff & optional northern flank dispatch courier
  slowTimer: number;
  isCourier?: boolean;
  // Temporary heightened vigilance (e.g., village dog bark, wire cut, generator sabotage): widens FOV
  vigilantTimer: number;
}

export interface Grenade {
  id: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  height: number; // parabolic visual arc height
  flightTime: number;
  flightDuration: number;
  fuseTimer: number;
  maxFuse: number;
  blastRadius: number;
  fromPlayer?: boolean;
}

export interface Player {
  x: number;
  y: number;
  radius: number;
  angle: number;
  hp: number;
  maxHp: number;
  speed: number;
  explosivesLeft: number;
  grenadesLeft: number;
  maxGrenades: number;
  // Firearm magazine & reserve ammo + reload state
  magAmmo: number;
  magSize: number;
  ammoReserve: number;
  maxAmmoReserve: number;
  reloadTimer: number;
  reloadDuration: number;
  fireCooldown: number;
  muzzleFlash: number;
  invulnTimer: number;
  hitFlash: number;
  // Tactical roll / dash
  rolling: boolean;
  rollTimer: number;
  rollCooldown: number;
  rollReadyFlash: number;
  rollDir: Vec2;
  afterimages: Array<{ x: number; y: number; angle: number; alpha: number }>;
  // Animation & interaction
  stepTimer: number;
  meleeFlash: number;
  meleeAngle: number;
  plantingAircraftId: string | null;
  markingReconId: string | null;
  rapidFireTimer: number;
  inSorghum: boolean;
  inWater: boolean;
  waterNoiseTimer: number;
}

export type BulletWeaponKind = 'player' | 'rifle' | 'mg' | 'pistol';

export interface Bullet {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  originX: number;
  originY: number;
  vx: number;
  vy: number;
  fromPlayer: boolean;
  weaponKind: BulletWeaponKind;
  damage: number;
  life: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
  gravity?: number;
}

export interface ExplosionWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  filled?: boolean;
  lineWidth?: number;
}

export interface ScorchMark {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  burnTimer: number;
  smokeTick: number;
  seed: number;
}

export interface GroundCasing {
  seq: number;
  x: number;
  y: number;
  z: number;
  vz: number;
  angle: number;
  vAngle: number;
  vx: number;
  vy: number;
  bounces: number;
  settled: boolean;
  isBrass: boolean;
}

export interface BloodDecal {
  x: number;
  y: number;
  size: number;
  alpha: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface LevelThemeColors {
  soil: string;
  soilDark: string;
  soilLight: string;
  runway: string;
  runwayShoulder: string;
  runwayMarking: string;
  road?: string;
  roadEdge?: string;
  sorghumBase?: string;
  sorghumTassel?: string;
  waterBase?: string;
  waterShallow?: string;
  waterFoam?: string;
  reedBase?: string;
  reedTip?: string;
  grass: string;
  grassHighlight: string;
  sandbag: string;
  nightTintAlpha: number;
  outageTintAlpha: number;
}

export interface EnemySpawnDef {
  id: string;
  kind: EnemyKind;
  waypoints: Vec2[];
  overrideAngle?: number;
  waitDuration?: number;
}

export interface EnemyRatioConfig {
  officer: number;
  grenadier: number;
  gunner: number;
  infantry: number;
  maxOfficers: number;
  maxGrenadiers: number;
  maxGunners: number;
}

export interface ReinforcementConfig {
  minInterval: number;
  maxInterval: number;
  warningTime: number;
  maxAliveEnemies: number;
  gates: SpawnGate[];
  ratios: EnemyRatioConfig;
}

export interface LevelDialogueConfig {
  telegramCode: string;
  openingTelegram: string;
  keyNodes: {
    powerCut?: string;
    firstPlaneDestroyed?: string;
    fuelDepotChain?: string;
    coreIntelStolen?: string;
    officerDown?: string;
    allPlanesDestroyed?: string;
    extractionUrgent?: string;
    enterSorghum?: string;
    firstReconMarked?: string;
    allReconMarked?: string;
    enterWater?: string;
    dogBarked?: string;
    firstSentryDown?: string;
    crossingSignalSent?: string;
    wireCut?: string;
    firstBunkerArmed?: string;
    allBunkersDestroyed?: string;
    defenseStart?: string;
    defenseWave2?: string;
    defenseWave3?: string;
    defenseFinal10?: string;
    bridgeDestroyed?: string;
    courierSpawned?: string;
    breakoutStart?: string;
    allyLagging?: string;
    blockadeBroken?: string;
    riverArrived?: string;
  };
  victoryClosing: string;
  defeatClosing: string;
  campaignSummary?: string;
  gradeTitles?: {
    S: string;
    A: string;
    B: string;
    C: string;
  };
}

export type RawObstacleDef = Omit<
  Obstacle,
  'hp' | 'maxHp' | 'destroyed' | 'hitFlash' | 'damageSeed'
>;

export interface LevelConfig {
  id: number;
  chapterLabel: string;
  title: string;
  subtitle: string;
  briefing: string;
  unlocked: boolean;
  playable: boolean;
  terrainStyle?:
    | 'airfield'
    | 'sorghum_road'
    | 'river_crossing'
    | 'wire_trench'
    | 'roadblock_defense'
    | 'fire_breakout';
  allowShooting?: boolean;
  combatMode?: 'firearm' | 'recon_only' | 'stealth_blade';
  requireExtractionSignal?: boolean;
  reconDuration?: number;
  localAlertChaseDuration?: number;
  startInCombat?: boolean;
  defenseDuration?: number;
  defenseLineX?: number;
  defenseMaxBreaches?: number;
  playerMaxGrenades?: number;
  playerMagSize?: number;
  playerStartAmmo?: number;
  playerMaxAmmo?: number;
  initialMedkits?: Vec2[];
  sandbagDamageMult?: number;
  coreIntelDropsFromCourier?: boolean;
  ammoDepot?: Omit<AmmoDepot, 'cooldown'>;
  roadblockBridge?: Omit<RoadblockBridge, 'destroyed'>;
  woundedAllySpawn?: { x: number; y: number; name: string; maxHp: number };
  mortarInterval?: number;
  burningWrecks?: Array<{ x: number; y: number; radius: number; angle: number }>;
  mapSize: { width: number; height: number };
  terrain: LevelThemeColors;
  playerSpawn: Vec2;
  extractionZone: ExtractionZone;
  extractionLockedLabel?: string;
  northBreach?: { x: number; w: number };
  extractionTimeLimit: number;
  powerOutageDuration: number;
  waterZones?: Rect[];
  dogPost?: Omit<DogPost, 'barkCooldown' | 'barkAnimTimer'>;
  wireBreaches?: Array<Omit<WireBreachNode, 'progress' | 'cut'>>;
  bunkers?: Array<
    Omit<
      Bunker,
      | 'currentAngle'
      | 'fireCooldown'
      | 'burstRemaining'
      | 'burstTimer'
      | 'muzzleFlash'
      | 'alertTimer'
      | 'state'
      | 'fuseTimer'
      | 'smokeTimer'
    >
  >;
  sorghumPatches?: SorghumPatch[];
  reconPoints?: Array<Omit<ReconPoint, 'progress' | 'marked'>>;
  obstacles: RawObstacleDef[];
  aircraft: Array<{ id: string; x: number; y: number; angle: number }>;
  barrels: Array<{ x: number; y: number; isFuelDepot?: boolean }>;
  searchlights: Array<Omit<Searchlight, 'angle' | 'alertTracking'>>;
  generator?: Omit<PowerGenerator, 'destroyed'>;
  coreIntelBox: Omit<CoreIntelBox, 'stolen'>;
  enemies: EnemySpawnDef[];
  objectives: MissionObjective[];
  reinforcements: ReinforcementConfig;
  dialogue: LevelDialogueConfig;
}

export interface RadioCaption {
  speaker: string;
  text: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  levelId: number;
  levelChapterLabel: string;
  levelTitle: string;
  levelSubtitle: string;
  telegramCode: string;
  telegramSubtitle: string | null;
  radioLine: RadioCaption | null;
  victoryClosingLine: string;
  defeatClosingLine: string;
  alertStatus: AlertStatus;
  hp: number;
  maxHp: number;
  explosivesLeft: number;
  totalAircraft: number;
  destroyedAircraft: number;
  armedAircraft: number;
  totalReconPoints: number;
  markedReconPoints: number;
  sentryTargetTotal: number;
  sentriesEliminated: number;
  totalBunkers: number;
  destroyedBunkers: number;
  wireBreachesCut: number;
  isWireTrenchLevel: boolean;
  isDefenseLevel: boolean;
  defenseCountdown: number;
  defenseDuration: number;
  defenseWave: number;
  defenseBreaches: number;
  defenseMaxBreaches: number;
  grenadesLeft: number;
  maxGrenades: number;
  magAmmo: number;
  magSize: number;
  ammoReserve: number;
  isReloading: boolean;
  reloadProgress: number;
  hasFirearm: boolean;
  bridgeDestroyed: boolean;
  courierSpawned: boolean;
  courierKilled: boolean;
  ammoDepotReady: boolean;
  ammoDepotCooldown: number;
  isEscortLevel: boolean;
  allyName: string;
  allyHp: number;
  allyMaxHp: number;
  allyLagging: boolean;
  allyBoostActive: boolean;
  allyInExtraction: boolean;
  playerInExtraction: boolean;
  breakoutProgressPct: number;
  campaignSummary?: string;
  combatMode: 'firearm' | 'recon_only' | 'stealth_blade';
  allowShooting: boolean;
  inSorghum: boolean;
  inWater: boolean;
  isRiverLevel: boolean;
  extractionSignalSent: boolean;
  coreIntelLabel: string;
  aliveEnemies: number;
  maxEnemiesCap: number;
  reinforcementIncoming: boolean;
  reinforcementGateLabel: string | null;
  objectives: MissionObjective[];
  powerOutageLeft: number;
  generatorDestroyed: boolean;
  extractionCountdown: number;
  extractionCountdownActive: boolean;
  northBreachOpen: boolean;
  ghostChallengeCompleted: boolean;
  decapitationChallengeCompleted: boolean;
  coreIntelStolen: boolean;
  nextStageBonusSaved: boolean;
  alarmCount: number;
  counterKills: number;
  intelBannerText: string | null;
  defeatReason: string | null;
  elapsedTime: number;
  silentKills: number;
  totalKills: number;
  chainExplosions: number;
  extractionReady: boolean;
  rollReadyRatio: number;
  rapidFireLeft: number;
  playerNearTopLeft: boolean;
  alarmFlash: number;
  muted: boolean;
  bgmMuted: boolean;
  gradeTitles?: {
    S: string;
    A: string;
    B: string;
    C: string;
  };
}
