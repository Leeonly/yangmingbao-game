import type {
  Aircraft,
  AmmoDepot,
  Barrel,
  Bunker,
  BurningWreck,
  CoreIntelBox,
  DefenseBridge,
  DogPost,
  Enemy,
  EnemyKind,
  LevelConfig,
  LevelThemeColors,
  LootItem,
  MissionObjective,
  Obstacle,
  PowerGenerator,
  ReconPoint,
  RoadblockBridge,
  Searchlight,
  SorghumPatch,
  Vec2,
  WireBreachNode,
  WoundedAlly,
} from './types';

export const DEFAULT_LEVEL_ID = 4;

const DUSK_SORGHUM_TERRAIN: LevelThemeColors = {
  soil: '#626d5d',
  soilDark: '#586353',
  soilLight: '#6d7868',
  runway: '#8a929a',
  runwayShoulder: '#9aa2aa',
  runwayMarking: '#e2e8f0',
  road: '#9a8b74',
  roadEdge: '#857762',
  sorghumBase: '#4d6b47',
  sorghumTassel: '#a8bf6e',
  grass: '#4a6b53',
  grassHighlight: '#5c8264',
  sandbag: '#bfa77a',
  nightTintAlpha: 0,
  outageTintAlpha: 0,
};

const COLD_RIVER_TERRAIN: LevelThemeColors = {
  soil: '#6a7066',
  soilDark: '#5e655b',
  soilLight: '#767d72',
  runway: '#7c8276',
  runwayShoulder: '#8b9184',
  runwayMarking: '#cbd5e1',
  waterBase: '#4b6b82',
  waterShallow: '#5c7e96',
  waterFoam: '#dbeafe',
  reedBase: '#48664e',
  reedTip: '#8fa87a',
  grass: '#48664e',
  grassHighlight: '#5b7d62',
  sandbag: '#bfa77a',
  nightTintAlpha: 0,
  outageTintAlpha: 0,
};

const WIRE_TRENCH_TERRAIN: LevelThemeColors = {
  soil: '#5a6355',
  soilDark: '#4f584b',
  soilLight: '#677162',
  runway: '#8a929a',
  runwayShoulder: '#9aa2aa',
  runwayMarking: '#e2e8f0',
  sorghumBase: '#466141',
  sorghumTassel: '#9cb366',
  grass: '#466141',
  grassHighlight: '#577850',
  sandbag: '#b39b6e',
  nightTintAlpha: 0,
  outageTintAlpha: 0,
};

const BRIGHT_MOONLIT_TERRAIN: LevelThemeColors = {
  soil: '#5b6570',
  soilDark: '#535d68',
  soilLight: '#65707c',
  runway: '#8a929a',
  runwayShoulder: '#9aa2aa',
  runwayMarking: '#e2e8f0',
  grass: '#4a6b53',
  grassHighlight: '#587d62',
  sandbag: '#bfa77a',
  nightTintAlpha: 0.06,
  outageTintAlpha: 0.11,
};

const ROADBLOCK_DEFENSE_TERRAIN: LevelThemeColors = {
  soil: '#5c5850',
  soilDark: '#504c45',
  soilLight: '#69645b',
  runway: '#8c7d65',
  runwayShoulder: '#7a6c56',
  runwayMarking: '#d6c8ad',
  road: '#8c7d65',
  roadEdge: '#736651',
  grass: '#535b45',
  grassHighlight: '#677054',
  sandbag: '#bfa77a',
  nightTintAlpha: 0,
  outageTintAlpha: 0,
};

const FIRE_BREAKOUT_TERRAIN: LevelThemeColors = {
  soil: '#5c6658',
  soilDark: '#50594d',
  soilLight: '#687364',
  runway: '#5e4b42',
  runwayShoulder: '#4f3e36',
  runwayMarking: '#d6c8ad',
  road: '#8e806a',
  roadEdge: '#746854',
  sorghumBase: '#4d6b47',
  sorghumTassel: '#a8bf6e',
  waterBase: '#4b6b82',
  waterShallow: '#5c7e96',
  waterFoam: '#dbeafe',
  reedBase: '#48664e',
  reedTip: '#8fa87a',
  grass: '#4b6349',
  grassHighlight: '#5e7a5a',
  sandbag: '#bfa77a',
  nightTintAlpha: 0,
  outageTintAlpha: 0,
};

const ENDLESS_LAST_STAND_TERRAIN: LevelThemeColors = {
  soil: '#5b5248',
  soilDark: '#4d443c',
  soilLight: '#685e53',
  runway: '#665b50',
  runwayShoulder: '#574d43',
  runwayMarking: '#e2d5be',
  road: '#8a7a63',
  roadEdge: '#72634f',
  grass: '#4c5947',
  grassHighlight: '#5e6e58',
  sandbag: '#bfa77a',
  nightTintAlpha: 0,
  outageTintAlpha: 0,
};

export const LEVELS: LevelConfig[] = [
  // =========================================================================
  // LEVEL 1 (PLAYABLE): 摸底侦察 — Bright Dusk Sorghum Stealth Recon
  // =========================================================================
  {
    id: 1,
    chapterLabel: '第 1 关',
    title: '摸底侦察',
    subtitle: '高粱地潜行标记',
    briefing:
      '借黄昏潜入小茹解村外高粱地，严禁鸣枪！隐蔽绕过手电巡逻哨，抵近北侧铁丝网完成 3 处机场要害标绘并退回左下角集合点。',
    unlocked: true,
    playable: true,
    terrainStyle: 'sorghum_road',
    allowShooting: false,
    combatMode: 'recon_only',
    reconDuration: 2.0,
    localAlertChaseDuration: 5.0,
    initialMedkits: [
      { x: 298, y: 694 },
      { x: 842, y: 492 },
    ],
    mapSize: { width: 1200, height: 800 },
    terrain: { ...DUSK_SORGHUM_TERRAIN },
    playerSpawn: { x: 92, y: 716 },
    extractionZone: {
      x: 26,
      y: 672,
      w: 132,
      h: 90,
      label: '集合点',
    },
    extractionLockedLabel: '标记3处后撤离',
    extractionTimeLimit: 0,
    powerOutageDuration: 0,
    sorghumPatches: [
      // Mid-lower dense sorghum fields for stealth traversal
      { id: 'sg_sw', x: 178, y: 582, w: 224, h: 158, seed: 11.4 },
      { id: 'sg_wm', x: 170, y: 382, w: 204, h: 150, seed: 23.8 },
      { id: 'sg_cm', x: 444, y: 402, w: 288, h: 168, seed: 37.2 },
      { id: 'sg_cs', x: 472, y: 614, w: 274, h: 134, seed: 51.6 },
      { id: 'sg_em', x: 792, y: 392, w: 286, h: 162, seed: 64.9 },
      { id: 'sg_se', x: 824, y: 598, w: 266, h: 146, seed: 79.1 },
      // Forward roadside sorghum pockets between dirt road & airfield wire
      { id: 'sg_nw_pocket', x: 294, y: 204, w: 124, h: 58, seed: 91.3 },
      { id: 'sg_ne_pocket', x: 726, y: 204, w: 128, h: 58, seed: 105.7 },
    ],
    reconPoints: [
      {
        id: 'recon_west_post',
        x: 222,
        y: 170,
        radius: 30,
        label: '西侧哨位',
        shortLabel: '① 西侧哨位',
      },
      {
        id: 'recon_tower',
        x: 615,
        y: 166,
        radius: 30,
        label: '探照灯塔基座',
        shortLabel: '② 探照灯塔',
      },
      {
        id: 'recon_runway_view',
        x: 1004,
        y: 172,
        radius: 30,
        label: '跑道南侧机群视野点',
        shortLabel: '③ 机群视野',
      },
    ],
    coreIntelBox: {
      id: 'patrol_timetable',
      x: 842,
      y: 298,
      w: 28,
      h: 22,
      label: '敌军巡逻时刻表',
      promptText: '拾取时刻表',
    },
    objectives: [
      {
        id: 'obj_recon_marks',
        type: 'recon',
        title: '图纸标记',
        current: 0,
        target: 3,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_extract',
        type: 'reach',
        title: '左下集合点',
        current: 0,
        target: 1,
        completed: false,
        locked: true,
        dependsOn: ['obj_recon_marks'],
      },
      {
        id: 'obj_intel_optional',
        type: 'sabotage',
        title: '时刻表(选)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
    ],
    obstacles: [
      // Continuous northern airfield barbed-wire fence & wooden stakes (impassable border)
      {
        id: 'fence_n_1',
        x: 16,
        y: 112,
        w: 390,
        h: 14,
        kind: 'fence',
        blocksVision: false,
        blocksBullets: false,
      },
      {
        id: 'fence_n_2',
        x: 406,
        y: 112,
        w: 390,
        h: 14,
        kind: 'fence',
        blocksVision: false,
        blocksBullets: false,
      },
      {
        id: 'fence_n_3',
        x: 796,
        y: 112,
        w: 388,
        h: 14,
        kind: 'fence',
        blocksVision: false,
        blocksBullets: false,
      },

      // Airfield-side watchtower base (north of fence, directly behind Recon #2)
      {
        id: 'tower_l1_n',
        x: 596,
        y: 52,
        w: 38,
        h: 38,
        kind: 'tower',
        blocksVision: true,
        blocksBullets: true,
      },
      // West sentry sandbag post (north of fence, behind Recon #1)
      {
        id: 'sb_l1_airfield_w',
        x: 186,
        y: 66,
        w: 76,
        h: 22,
        kind: 'sandbag',
        blocksVision: true,
        blocksBullets: true,
      },

      // South-side perimeter cover & roadside crates/sandbags
      {
        id: 'sb_l1_w1',
        x: 132,
        y: 162,
        w: 22,
        h: 68,
        kind: 'sandbag',
        blocksVision: true,
        blocksBullets: true,
      },
      {
        id: 'crate_l1_nw',
        x: 498,
        y: 214,
        w: 36,
        h: 26,
        kind: 'crate',
        blocksVision: true,
        blocksBullets: true,
      },
      {
        id: 'sb_l1_e1',
        x: 904,
        y: 224,
        w: 74,
        h: 22,
        kind: 'sandbag',
        blocksVision: true,
        blocksBullets: true,
      },
      {
        id: 'crate_l1_road_w',
        x: 394,
        y: 354,
        w: 32,
        h: 24,
        kind: 'crate',
        blocksVision: true,
        blocksBullets: true,
      },
      {
        id: 'crate_l1_road_e',
        x: 744,
        y: 354,
        w: 34,
        h: 24,
        kind: 'crate',
        blocksVision: true,
        blocksBullets: true,
      },
      {
        id: 'crate_l1_village',
        x: 112,
        y: 598,
        w: 34,
        h: 26,
        kind: 'crate',
        blocksVision: true,
        blocksBullets: true,
      },
    ],
    // Parked Japanese aircraft visible beyond the northern barbed wire (read-only props on the airfield apron)
    aircraft: [],
    barrels: [],
    searchlights: [],
    enemies: [
      // 1. West perimeter sentry sweeping past Recon #1 (西侧哨位)
      {
        id: 'l1_inf_1',
        kind: 'infantry',
        waypoints: [
          { x: 186, y: 238 },
          { x: 186, y: 158 },
          { x: 358, y: 158 },
          { x: 358, y: 194 },
        ],
        waitDuration: 0.9,
      },
      // 2. North-center tower sentry patrolling Recon #2 (探照灯塔基座)
      {
        id: 'l1_inf_2',
        kind: 'infantry',
        waypoints: [
          { x: 454, y: 158 },
          { x: 702, y: 158 },
          { x: 702, y: 238 },
          { x: 556, y: 238 },
        ],
        waitDuration: 0.95,
      },
      // 3. East perimeter sentry guarding Recon #3 (跑道南侧机群视野点)
      {
        id: 'l1_inf_3',
        kind: 'infantry',
        waypoints: [
          { x: 878, y: 160 },
          { x: 1094, y: 160 },
          { x: 1094, y: 242 },
          { x: 992, y: 242 },
        ],
        waitDuration: 0.9,
      },
      // 4. West-center dirt road patrol (flashlight sweeping along the highway)
      {
        id: 'l1_inf_4',
        kind: 'infantry',
        waypoints: [
          { x: 150, y: 312 },
          { x: 486, y: 312 },
          { x: 486, y: 368 },
          { x: 256, y: 368 },
        ],
        waitDuration: 0.85,
      },
      // 5. Lower sorghum path patrol (keeps mid-south corridors tense)
      {
        id: 'l1_inf_5',
        kind: 'infantry',
        waypoints: [
          { x: 416, y: 586 },
          { x: 774, y: 586 },
          { x: 774, y: 404 },
          { x: 760, y: 586 },
        ],
        waitDuration: 0.85,
      },
      // 6. Roadside Enemy Officer pausing briefly along the eastern dirt road near the Patrol Timetable
      {
        id: 'l1_off_1',
        kind: 'officer',
        waypoints: [
          { x: 562, y: 312 },
          { x: 794, y: 312 },
          { x: 984, y: 312 },
          { x: 794, y: 312 },
        ],
        waitDuration: 2.3,
      },
      // 7 & 8. Crossed-flashlight duo patrol sweeping overlapping corridors between dirt road & recon spots
      {
        id: 'l1_cross_1',
        kind: 'infantry',
        waypoints: [
          { x: 386, y: 248 },
          { x: 642, y: 248 },
          { x: 642, y: 368 },
          { x: 386, y: 368 },
        ],
        waitDuration: 0.75,
      },
      {
        id: 'l1_cross_2',
        kind: 'infantry',
        waypoints: [
          { x: 744, y: 368 },
          { x: 518, y: 368 },
          { x: 518, y: 248 },
          { x: 744, y: 248 },
        ],
        waitDuration: 0.75,
      },
    ],
    reinforcements: {
      minInterval: 999,
      maxInterval: 999,
      warningTime: 2.0,
      maxAliveEnemies: 8,
      gates: [],
      ratios: {
        officer: 0,
        grenadier: 0,
        gunner: 0,
        infantry: 1,
        maxOfficers: 1,
        maxGrenadiers: 0,
        maxGunners: 0,
      },
    },
    dialogue: {
      telegramCode: 'YM-1937-1018 · 第1章',
      openingTelegram:
        '1937年10月18日 · 忻口以北。代县阳明堡方向日机日夜轰炸。营长命令：摸清机场外围哨位与灯塔，严禁鸣枪，天黑前归队。',
      keyNodes: {
        enterSorghum: '贴着高粱地走，手电光照过来时别乱动。',
        firstReconMarked: '好，西侧哨位记下了。还有两处，小心巡逻兵。',
        allReconMarked: '摸清了！趁换岗前，赶紧退回左下角集合点！',
        coreIntelStolen: '日军巡逻时刻表到手！明晚突击队就能卡准换岗空隙摸进去了！',
      },
      victoryClosing: '怀表滴答作响，图纸已经送达团部。明天夜里，这片机场就要烧起来了。',
      defeatClosing: '侦察行动暴露，请善用高粱地隐蔽与手电视野死角，避免与敌纠缠。',
      gradeTitles: {
        S: '鬼影侦察',
        A: '稳如泰山',
        B: '险象环生',
        C: '涉险归队',
      },
    },
  },
  // =========================================================================
  // LEVEL 2 (PLAYABLE): 暗渡滹沱 — Cold Moonlit Hutuo River Stealth Crossing
  // =========================================================================
  {
    id: 2,
    chapterLabel: '第 2 关',
    title: '暗渡滹沱',
    subtitle: '涉水摸哨破局',
    briefing:
      '子夜涉水潜渡刘家庄外滹沱河浅滩，善用芦苇丛隐蔽与村犬声东击西，绕后按 E 无声拔掉对岸 4 名暗哨，抵达北岸接应点发绿光信号为大部队开路。',
    unlocked: true,
    playable: true,
    terrainStyle: 'river_crossing',
    allowShooting: false,
    combatMode: 'stealth_blade',
    requireExtractionSignal: true,
    localAlertChaseDuration: 6.0,
    initialMedkits: [
      { x: 184, y: 678 },
      { x: 834, y: 214 },
    ],
    mapSize: { width: 1200, height: 800 },
    terrain: { ...COLD_RIVER_TERRAIN },
    playerSpawn: { x: 168, y: 716 },
    extractionZone: {
      x: 522,
      y: 34,
      w: 156,
      h: 78,
      label: '登陆接应点',
    },
    extractionLockedLabel: '清除4名暗哨后解锁',
    extractionTimeLimit: 0,
    powerOutageDuration: 0,
    waterZones: [
      { x: 0, y: 368, w: 1200, h: 154 },
    ],
    dogPost: {
      id: 'village_dog_post',
      x: 112,
      y: 236,
      walkRadius: 82,
      fastRadius: 126,
      label: '村口拴犬桩',
    },
    sorghumPatches: [
      // South-shore reed beds (starting bank stealth launch points)
      { id: 'reed_s1', x: 74, y: 548, w: 196, h: 112, seed: 12.3 },
      { id: 'reed_s2', x: 356, y: 552, w: 214, h: 122, seed: 28.7 },
      { id: 'reed_s3', x: 676, y: 556, w: 220, h: 118, seed: 44.1 },
      { id: 'reed_s4', x: 954, y: 544, w: 176, h: 124, seed: 59.5 },
      // North-shore reed beds (landing cover & ambush pockets near sentries)
      { id: 'reed_n1', x: 184, y: 294, w: 132, h: 64, seed: 73.2 },
      { id: 'reed_n2', x: 468, y: 296, w: 146, h: 62, seed: 86.4 },
      { id: 'reed_n3', x: 762, y: 292, w: 142, h: 64, seed: 98.9 },
      { id: 'reed_n4', x: 1036, y: 284, w: 116, h: 70, seed: 112.5 },
      { id: 'reed_n_top', x: 306, y: 126, w: 136, h: 66, seed: 127.8 },
    ],
    coreIntelBox: {
      id: 'ferry_signal_flag',
      x: 960,
      y: 174,
      w: 28,
      h: 22,
      label: '敌军渡口信号旗',
      promptText: '夺取信号旗',
    },
    objectives: [
      {
        id: 'obj_eliminate_sentries',
        type: 'eliminate',
        title: '河岸暗哨',
        current: 0,
        target: 4,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_extract',
        type: 'reach',
        title: '接应点发信号',
        current: 0,
        target: 1,
        completed: false,
        locked: true,
        dependsOn: ['obj_eliminate_sentries'],
      },
      {
        id: 'obj_intel_optional',
        type: 'sabotage',
        title: '渡口信号旗(选)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
    ],
    obstacles: [
      // Shallow shoal river rocks (provide visual cover & tactical wading breaks)
      { id: 'rock_r1', x: 256, y: 416, w: 46, h: 32, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_r2', x: 564, y: 432, w: 54, h: 34, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_r3', x: 862, y: 408, w: 48, h: 34, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_s1', x: 292, y: 678, w: 42, h: 28, kind: 'rock', blocksVision: true, blocksBullets: true },

      // North-bank enemy sandbag fortifications & crates (#bfa77a)
      { id: 'sb_l2_w1', x: 248, y: 196, w: 84, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l2_mw', x: 464, y: 204, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l2_c', x: 642, y: 146, w: 22, h: 82, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l2_me', x: 754, y: 202, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l2_e', x: 928, y: 228, w: 82, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Simple wooden river watchtower on northeast embankment (Flag sits right underneath!)
      { id: 'tower_l2_e', x: 996, y: 118, w: 42, h: 42, kind: 'tower', blocksVision: true, blocksBullets: true },

      // Riverside military crates near village & landing slope
      { id: 'crate_l2_nw', x: 162, y: 132, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_l2_mid', x: 584, y: 248, w: 32, h: 24, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_l2_e', x: 1084, y: 186, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
    ],
    aircraft: [],
    barrels: [],
    // Periodic north-bank river searchlight sweeping mid-river every ~4s (hide behind river rocks!)
    searchlights: [
      {
        id: 'sl_l2_river',
        x: 606,
        y: 268,
        baseAngle: Math.PI * 0.5,
        sweepRange: 0.76,
        speed: 1.55,
        phase: 0.4,
        range: 345,
        fov: 0.34,
      },
    ],
    enemies: [
      // 1. West riverbank hidden sentry (right beside village edge — responds to dog bark distraction!)
      {
        id: 'l2_sentry_1',
        kind: 'infantry',
        waypoints: [
          { x: 224, y: 248 },
          { x: 374, y: 248 },
          { x: 374, y: 174 },
          { x: 224, y: 174 },
        ],
        waitDuration: 1.15,
      },
      // 2. Center-west embankment sentry overlooking the middle ford
      {
        id: 'l2_sentry_2',
        kind: 'infantry',
        waypoints: [
          { x: 432, y: 256 },
          { x: 562, y: 256 },
          { x: 562, y: 158 },
          { x: 452, y: 158 },
        ],
        waitDuration: 1.1,
      },
      // 3. Center-east riverbank sentry guarding north landing approach
      {
        id: 'l2_sentry_3',
        kind: 'infantry',
        waypoints: [
          { x: 696, y: 262 },
          { x: 866, y: 262 },
          { x: 866, y: 154 },
          { x: 696, y: 154 },
        ],
        waitDuration: 1.05,
      },
      // 4. East wooden watchtower sentry patrolling around the Ferry Signal Flag
      {
        id: 'l2_sentry_4',
        kind: 'infantry',
        waypoints: [
          { x: 904, y: 274 },
          { x: 1054, y: 274 },
          { x: 1054, y: 176 },
          { x: 904, y: 176 },
        ],
        waitDuration: 1.2,
      },
    ],
    reinforcements: {
      minInterval: 999,
      maxInterval: 999,
      warningTime: 2.0,
      maxAliveEnemies: 4,
      gates: [],
      ratios: {
        officer: 0,
        grenadier: 0,
        gunner: 0,
        infantry: 1,
        maxOfficers: 0,
        maxGrenadiers: 0,
        maxGunners: 0,
      },
    },
    dialogue: {
      telegramCode: 'YM-1937-1019 · 第2章',
      openingTelegram:
        '1937年10月19日 · 子夜。刘家庄外滹沱河冰冷刺骨。团部命令：三营先头部队必须摸清并拔掉对岸暗哨，为十连、十一连打开渡河通路。',
      keyNodes: {
        enterWater: '水凉，动作轻点，别溅起大水花。',
        dogBarked: '坏了，村里的狗叫了！趁哨兵回头看，赶紧贴芦苇躲开！',
        firstSentryDown: '漂亮！干净利落，还有三个。',
        crossingSignalSent: '通路打开了！十连、十一连正在过河！',
        coreIntelStolen: '敌军渡口信号旗到手！大部队过河更有把握了！',
      },
      victoryClosing: '冰冷的河水没过膝盖，但对岸的灯火已经熄灭。阳明堡的大门，推开了一道缝。',
      defeatClosing: '渡河摸哨受挫，请浅滩慢行避开水花，借芦苇与村犬声东击西绕后暗杀。',
      gradeTitles: {
        S: '无声利刃',
        A: '暗夜渡神',
        B: '涉险过关',
        C: '浴水破敌',
      },
    },
  },
  // =========================================================================
  // LEVEL 3 (UNLOCKED & PLAYABLE): 剪网开路 — Wire Cut + Power Cut + 2 MG Bunkers
  // =========================================================================
  {
    id: 3,
    chapterLabel: '第 3 关',
    title: '剪网开路',
    subtitle: '外围破障 · 爆破碉堡',
    briefing:
      '伏于高粱地剪开外围铁丝网，切断探照灯电源，潜行绕至两座机枪碉堡侧后方安放定时炸药包，炸开通往停机坪的北侧入口。',
    unlocked: true,
    playable: true,
    terrainStyle: 'wire_trench',
    allowShooting: true,
    combatMode: 'firearm',
    playerMagSize: 8,
    playerStartAmmo: 16,
    playerMaxAmmo: 32,
    playerMaxGrenades: 2,
    initialMedkits: [
      { x: 432, y: 696 },
      { x: 604, y: 248 },
    ],
    mapSize: { width: 1200, height: 800 },
    terrain: { ...WIRE_TRENCH_TERRAIN },
    playerSpawn: { x: 118, y: 696 },
    extractionZone: {
      x: 516,
      y: 20,
      w: 168,
      h: 76,
      label: '机场入口缺口',
    },
    extractionLockedLabel: '破障断电爆破后解锁',
    extractionTimeLimit: 0,
    powerOutageDuration: 9999, // Outer perimeter searchlights remain dark once cut in Level 3
    generator: {
      id: 'gen_l3_outer',
      x: 581,
      y: 344,
      w: 38,
      h: 28,
      label: '探照灯电源',
    },
    coreIntelBox: {
      id: 'firepower_map',
      x: 974,
      y: 184,
      w: 28,
      h: 22,
      label: '敌军火力布防图',
      promptText: '拾取布防图',
    },
    sorghumPatches: [
      { id: 'sg3_sw1', x: 34, y: 616, w: 230, h: 146, seed: 11.3 },
      { id: 'sg3_sw2', x: 36, y: 486, w: 148, h: 116, seed: 23.7 },
      { id: 'sg3_s_mid', x: 348, y: 612, w: 228, h: 142, seed: 37.9 },
      { id: 'sg3_s_e1', x: 682, y: 626, w: 202, h: 130, seed: 51.4 },
      { id: 'sg3_s_e2', x: 944, y: 504, w: 214, h: 168, seed: 67.2 },
      { id: 'sg3_nw', x: 34, y: 312, w: 118, h: 112, seed: 83.5 },
    ],
    wireBreaches: [
      {
        id: 'wire_weak_w',
        obstacleId: 'fence_l3_weak_w',
        x: 180,
        y: 446,
        w: 84,
        h: 14,
        label: '西侧薄弱网',
      },
      {
        id: 'wire_weak_c',
        obstacleId: 'fence_l3_weak_c',
        x: 558,
        y: 446,
        w: 84,
        h: 14,
        label: '中路薄弱网',
      },
      {
        id: 'wire_weak_e',
        obstacleId: 'fence_l3_weak_e',
        x: 936,
        y: 446,
        w: 84,
        h: 14,
        label: '东侧薄弱网',
      },
    ],
    bunkers: [
      {
        id: 'bunker_west',
        label: '西侧机枪碉堡',
        x: 256,
        y: 174,
        w: 62,
        h: 46,
        faceAngle: Math.PI * 0.56,
        fov: 0.62,
        range: 275,
        sweepRange: 0.46,
        sweepSpeed: 0.82,
        sweepPhase: 0.4,
      },
      {
        id: 'bunker_east',
        label: '东侧机枪碉堡',
        x: 882,
        y: 174,
        w: 62,
        h: 46,
        faceAngle: Math.PI * 0.44,
        fov: 0.62,
        range: 275,
        sweepRange: 0.46,
        sweepSpeed: 0.78,
        sweepPhase: 2.3,
      },
    ],
    objectives: [
      {
        id: 'obj_cut_wire',
        type: 'sabotage',
        title: '剪开外围铁丝网',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_generator',
        type: 'sabotage',
        title: '切断探照灯电源',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_destroy_bunkers',
        type: 'destroy',
        title: '炸毁机枪碉堡',
        current: 0,
        target: 2,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_extract',
        type: 'reach',
        title: '突入北侧入口',
        current: 0,
        target: 1,
        completed: false,
        locked: true,
        dependsOn: ['obj_cut_wire', 'obj_generator', 'obj_destroy_bunkers'],
      },
      {
        id: 'obj_intel_optional',
        type: 'recon',
        title: '布防图(选)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
    ],
    obstacles: [
      // Horizontal perimeter barbed-wire belt spanning entire mid-map (3 cuttable weak sections!)
      { id: 'fence_l3_1', x: 10, y: 446, w: 170, h: 14, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l3_weak_w', x: 180, y: 446, w: 84, h: 14, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l3_2', x: 264, y: 446, w: 294, h: 14, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l3_weak_c', x: 558, y: 446, w: 84, h: 14, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l3_3', x: 642, y: 446, w: 294, h: 14, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l3_weak_e', x: 936, y: 446, w: 84, h: 14, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l3_4', x: 1020, y: 446, w: 170, h: 14, kind: 'fence', blocksVision: false, blocksBullets: false },

      // Outer searchlight wooden watchtowers flanking central generator
      { id: 'tower_l3_w', x: 422, y: 326, w: 34, h: 34, kind: 'tower', blocksVision: true, blocksBullets: true },
      { id: 'tower_l3_e', x: 744, y: 326, w: 34, h: 34, kind: 'tower', blocksVision: true, blocksBullets: true },

      // Destructible sandbag fortifications (#b39b6e) along trenches, flanks & bunker approaches
      { id: 'sb_l3_s1', x: 294, y: 536, w: 86, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_s2', x: 786, y: 536, w: 86, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      { id: 'sb_l3_mw1', x: 192, y: 344, w: 90, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_mc1', x: 486, y: 392, w: 84, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_mc2', x: 632, y: 392, w: 84, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_me1', x: 918, y: 344, w: 90, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Trench parapet sandbags shielding approach to bunkers (destructible under MG fire!)
      { id: 'sb_l3_tw1', x: 148, y: 254, w: 82, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_tw2', x: 356, y: 244, w: 22, h: 74, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_te1', x: 822, y: 244, w: 22, h: 74, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_te2', x: 970, y: 254, w: 82, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Central northern trench sandbags guarding airfield gate approach
      { id: 'sb_l3_nc1', x: 468, y: 186, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l3_nc2', x: 644, y: 186, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Military crates near trenches & bunker flanks
      { id: 'crate_l3_1', x: 162, y: 126, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_l3_2', x: 1054, y: 148, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_l3_3', x: 582, y: 252, w: 36, h: 24, kind: 'crate', blocksVision: true, blocksBullets: true },
    ],
    aircraft: [],
    barrels: [
      { x: 374, y: 332 },
      { x: 826, y: 332 },
    ],
    searchlights: [
      {
        id: 'sl_l3_w',
        x: 439,
        y: 343,
        baseAngle: Math.PI * 0.56,
        sweepRange: 0.58,
        speed: 0.65,
        phase: 0.2,
        range: 280,
        fov: 0.42,
      },
      {
        id: 'sl_l3_e',
        x: 761,
        y: 343,
        baseAngle: Math.PI * 0.44,
        sweepRange: 0.58,
        speed: 0.62,
        phase: 2.0,
        range: 280,
        fov: 0.42,
      },
    ],
    enemies: [
      // 1. South outer barbed-wire patrol infantry
      {
        id: 'l3_south_patrol',
        kind: 'infantry',
        waypoints: [
          { x: 252, y: 500 },
          { x: 842, y: 500 },
        ],
        waitDuration: 1.0,
      },
      // 2. Central generator & searchlight trench guard
      {
        id: 'l3_gen_guard',
        kind: 'infantry',
        waypoints: [
          { x: 486, y: 368 },
          { x: 714, y: 368 },
          { x: 714, y: 304 },
          { x: 486, y: 304 },
        ],
        waitDuration: 0.9,
      },
      // 3. West bunker rear patrol infantry
      {
        id: 'l3_west_guard',
        kind: 'infantry',
        waypoints: [
          { x: 184, y: 184 },
          { x: 236, y: 120 },
          { x: 372, y: 120 },
          { x: 372, y: 198 },
        ],
        waitDuration: 1.0,
      },
      // 4. East bunker rear patrol infantry (guards Firepower Map!)
      {
        id: 'l3_east_guard',
        kind: 'infantry',
        waypoints: [
          { x: 828, y: 120 },
          { x: 1018, y: 120 },
          { x: 1018, y: 214 },
          { x: 966, y: 152 },
        ],
        waitDuration: 1.05,
      },
      // 5. North-central trench patrol officer
      {
        id: 'l3_officer',
        kind: 'officer',
        waypoints: [
          { x: 422, y: 244 },
          { x: 778, y: 244 },
        ],
        waitDuration: 0.9,
      },
      // 6. North gate grenadier
      {
        id: 'l3_grenadier',
        kind: 'grenadier',
        waypoints: [
          { x: 454, y: 132 },
          { x: 746, y: 132 },
        ],
        waitDuration: 1.1,
      },
    ],
    reinforcements: {
      minInterval: 13,
      maxInterval: 20,
      warningTime: 2.0,
      maxAliveEnemies: 9,
      gates: [
        { id: 'gate_l3_ne', label: '东北战壕口', x: 1200 - 16, y: 162, edge: 'east' },
        { id: 'gate_l3_n', label: '北侧机场路', x: 600, y: 16, edge: 'north' },
      ],
      ratios: {
        officer: 0.14,
        grenadier: 0.24,
        gunner: 0.12,
        infantry: 0.5,
        maxOfficers: 1,
        maxGrenadiers: 2,
        maxGunners: 1,
      },
    },
    dialogue: {
      telegramCode: 'YM-1937-1019 · 第3章',
      openingTelegram:
        '1937年10月19日 · 凌晨 00:40。三营十连已渡过滹沱河，伏于高粱地。营长赵崇德下令：剪开铁丝网，拔掉外围碉堡，为突入停机坪撕开缺口！',
      keyNodes: {
        wireCut: '口子剪开了！动作快，顺着阴影往里摸！',
        powerCut: '外围探照灯灭了！趁敌军还没反应过来，摸到碉堡后面！',
        firstBunkerArmed: '炸药已起爆，三秒！快卧倒撤离！',
        allBunkersDestroyed: '漂亮！外围火力全哑了，直扑北侧入口，进停机坪炸飞机！',
        coreIntelStolen: '敌军火力布防图到手！团部这下摸清机场底细了！',
      },
      victoryClosing: '铁丝网已断，硝烟弥漫在机场边缘。真正的战斗，现在才开始。',
      defeatClosing: '外围防线火力密集，请先剪网断电，避开碉堡正面火网绕后爆破。',
      gradeTitles: {
        S: '破阵先锋',
        A: '干净利落',
        B: '硬闯火线',
        C: '浴血突围',
      },
    },
  },

  // =========================================================================
  // LEVEL 4 (DEFAULT PLAYABLE): 火烧停机坪 — Complete 3-Phase Raid
  // =========================================================================
  {
    id: 4,
    chapterLabel: '第 4 关',
    title: '火烧停机坪',
    subtitle: '核心三段式爆破',
    briefing: '潜近发电机断电关探照灯，引爆东侧航空油库或装药炸毁 3 架敌机，45 秒内冲破北侧缺口撤离。',
    unlocked: true,
    playable: true,
    terrainStyle: 'airfield',
    allowShooting: true,
    combatMode: 'firearm',
    playerMagSize: 8,
    playerStartAmmo: 24,
    playerMaxAmmo: 40,
    playerMaxGrenades: 3,
    initialMedkits: [
      { x: 186, y: 320 },
      { x: 702, y: 634 },
    ],
    mapSize: { width: 1200, height: 800 },
    terrain: { ...BRIGHT_MOONLIT_TERRAIN },
    playerSpawn: { x: 88, y: 190 },
    extractionZone: {
      x: 24,
      y: 146,
      w: 128,
      h: 86,
      label: '撤离缺口',
    },
    northBreach: { x: 48, w: 84 },
    extractionTimeLimit: 45.0,
    powerOutageDuration: 15.0,
    generator: {
      id: 'gen_searchlight',
      x: 296,
      y: 92,
      w: 38,
      h: 28,
      label: '探照灯发电机',
    },
    coreIntelBox: {
      id: 'core_intel_box',
      x: 1054,
      y: 108,
      w: 28,
      h: 22,
      label: '核心情报箱',
    },
    objectives: [
      {
        id: 'obj_generator',
        type: 'sabotage',
        title: '关灯(选)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
      {
        id: 'obj_destroy_planes',
        type: 'destroy',
        title: '敌机',
        current: 0,
        target: 3,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_officer',
        type: 'eliminate',
        title: '军官(选)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
      {
        id: 'obj_extract',
        type: 'reach',
        title: '撤离',
        current: 0,
        target: 1,
        completed: false,
        locked: true,
        dependsOn: ['obj_destroy_planes'],
      },
    ],
    obstacles: [
      // Spawn perimeter stealth cover
      { id: 'sb_spawn_e', x: 176, y: 146, w: 22, h: 76, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_spawn_s', x: 56, y: 248, w: 86, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // North-west & north infiltration cover
      { id: 'sb_nw_1', x: 280, y: 172, w: 86, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_nw_2', x: 404, y: 66, w: 22, h: 76, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_n_mid', x: 468, y: 236, w: 86, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Machine gunner #1 bunker (guarding North Aircraft #1 — open from N/S/E for flanking)
      { id: 'sb_mg1', x: 492, y: 126, w: 22, h: 76, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Central airfield sandbags & crate stacks
      { id: 'sb_c_w', x: 188, y: 316, w: 22, h: 86, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_c_1', x: 342, y: 344, w: 94, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_c_2', x: 536, y: 318, w: 22, h: 92, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_c_3', x: 676, y: 332, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_ne_1', x: 774, y: 190, w: 22, h: 86, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_ne_2', x: 942, y: 168, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Machine gunner #2 bunker (guarding East Aircraft #2)
      { id: 'sb_mg2', x: 836, y: 348, w: 22, h: 82, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Runway & South infiltration cover
      { id: 'sb_sw_1', x: 174, y: 458, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_sw_2', x: 266, y: 584, w: 22, h: 88, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_s_1', x: 368, y: 512, w: 88, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_se_1', x: 734, y: 556, w: 92, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_se_2', x: 924, y: 576, w: 22, h: 88, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // South Aircraft #3 sandbag cover
      { id: 'sb_mg3', x: 468, y: 648, w: 22, h: 78, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Supply crates near edges
      { id: 'crate_1', x: 706, y: 74, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_2', x: 1084, y: 654, w: 36, h: 32, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_3', x: 96, y: 678, w: 34, h: 30, kind: 'crate', blocksVision: true, blocksBullets: true },

      // Watchtower bases (searchlight posts)
      { id: 'tower_a', x: 332, y: 26, w: 38, h: 38, kind: 'tower', blocksVision: true, blocksBullets: true },
      { id: 'tower_b', x: 806, y: 734, w: 38, h: 38, kind: 'tower', blocksVision: true, blocksBullets: true },
    ],
    aircraft: [
      { id: 'plane_1', x: 632, y: 150, angle: Math.PI },
      { id: 'plane_2', x: 1016, y: 388, angle: Math.PI },
      { id: 'plane_3', x: 604, y: 688, angle: Math.PI },
    ],
    barrels: [
      // Cluster A: West-central depot
      { x: 268, y: 314 },
      { x: 298, y: 336 },
      { x: 272, y: 364 },

      // Cluster B: North-central fuel crates
      { x: 524, y: 276 },
      { x: 558, y: 288 },

      // Cluster C: Mid-tarmac ambush cluster
      { x: 642, y: 452 },
      { x: 678, y: 468 },
      { x: 712, y: 450 },

      // AVIATION FUEL DEPOT right beside East Aircraft #2 (x: 1016, y: 388)
      { x: 942, y: 356, isFuelDepot: true },
      { x: 946, y: 386, isFuelDepot: true },
      { x: 942, y: 416, isFuelDepot: true },

      // Cluster D: North-east flank
      { x: 876, y: 268 },
      { x: 906, y: 284 },

      // Cluster E: South runway fuel dump
      { x: 416, y: 602 },
      { x: 446, y: 618 },
      { x: 422, y: 644 },

      // Cluster F: South-east runway apron
      { x: 872, y: 520 },
      { x: 906, y: 534 },
    ],
    searchlights: [
      {
        id: 'sl_north',
        x: 351,
        y: 45,
        baseAngle: Math.PI * 0.44,
        sweepRange: 0.52,
        speed: 0.62,
        phase: 0.3,
        range: 325,
        fov: 0.42,
      },
      {
        id: 'sl_south',
        x: 825,
        y: 753,
        baseAngle: -Math.PI * 0.56,
        sweepRange: 0.54,
        speed: 0.55,
        phase: 2.1,
        range: 345,
        fov: 0.42,
      },
    ],
    enemies: [
      {
        id: 'inf_1',
        kind: 'infantry',
        waypoints: [
          { x: 355, y: 112 },
          { x: 462, y: 112 },
          { x: 462, y: 204 },
          { x: 256, y: 204 },
          { x: 256, y: 112 },
        ],
      },
      {
        id: 'inf_2',
        kind: 'infantry',
        waypoints: [
          { x: 244, y: 416 },
          { x: 472, y: 416 },
          { x: 472, y: 294 },
          { x: 244, y: 294 },
        ],
      },
      {
        id: 'inf_3',
        kind: 'infantry',
        waypoints: [
          { x: 742, y: 112 },
          { x: 966, y: 112 },
          { x: 966, y: 256 },
          { x: 830, y: 256 },
        ],
      },
      {
        id: 'inf_4',
        kind: 'infantry',
        waypoints: [
          { x: 736, y: 668 },
          { x: 1018, y: 668 },
          { x: 1018, y: 528 },
          { x: 822, y: 528 },
        ],
      },
      {
        id: 'off_1',
        kind: 'officer',
        waypoints: [
          { x: 592, y: 418 },
          { x: 786, y: 418 },
          { x: 786, y: 508 },
          { x: 592, y: 508 },
        ],
      },
      {
        id: 'off_2',
        kind: 'officer',
        waypoints: [
          { x: 158, y: 552 },
          { x: 332, y: 552 },
          { x: 332, y: 724 },
          { x: 158, y: 724 },
        ],
      },
      {
        id: 'mg_1',
        kind: 'gunner',
        waypoints: [{ x: 530, y: 164 }],
        overrideAngle: Math.PI,
      },
      {
        id: 'mg_2',
        kind: 'gunner',
        waypoints: [{ x: 876, y: 388 }],
        overrideAngle: Math.PI,
      },
      {
        id: 'gren_1',
        kind: 'grenadier',
        waypoints: [{ x: 508, y: 686 }],
        overrideAngle: Math.PI,
      },
      {
        id: 'gren_2',
        kind: 'grenadier',
        waypoints: [
          { x: 790, y: 300 },
          { x: 910, y: 300 },
          { x: 910, y: 468 },
          { x: 790, y: 468 },
        ],
      },
      // Reinforced tarmac center firepower: 1 central patrol officer + 1 central MG post
      {
        id: 'off_center',
        kind: 'officer',
        waypoints: [
          { x: 522, y: 266 },
          { x: 694, y: 266 },
          { x: 694, y: 358 },
          { x: 522, y: 358 },
        ],
      },
      {
        id: 'mg_center',
        kind: 'gunner',
        waypoints: [{ x: 612, y: 318 }],
        overrideAngle: Math.PI * 0.92,
      },
    ],
    reinforcements: {
      minInterval: 8,
      maxInterval: 15,
      warningTime: 2.0,
      maxAliveEnemies: 14,
      gates: [
        { id: 'gate_ne', label: '东北营房口', x: 1200 - 16, y: 152, edge: 'east' },
        { id: 'gate_e', label: '东侧公路口', x: 1200 - 16, y: 528, edge: 'east' },
        { id: 'gate_s', label: '南侧营房口', x: 1015, y: 800 - 16, edge: 'south' },
      ],
      ratios: {
        officer: 0.22,
        grenadier: 0.22,
        gunner: 0.14,
        infantry: 0.42,
        maxOfficers: 2,
        maxGrenadiers: 3,
        maxGunners: 3,
      },
    },
    dialogue: {
      telegramCode: 'YM-1937-1019 · 第4章',
      openingTelegram:
        '【1937.10.19 深夜 · 阳明堡停机坪】全员潜入完毕！先切发电机断灯，再炸毁三架敌机！',
      keyNodes: {
        powerCut: '干得漂亮！探照灯已熄灭 15 秒，趁黑快摸向停机坪！',
        firstPlaneDestroyed: '一架敌机起火了！敌军已惊动，趁乱拿下其余目标！',
        fuelDepotChain: '航空油库连环引爆！东侧停机坪一片火海，干脆利落！',
        coreIntelStolen: '核心情报已截获！立刻归队，这份密件价值千金！',
        officerDown: '敌军指挥官被击毙，机场布防线索到手！',
        allPlanesDestroyed: '三架敌机全数焚毁！北侧铁丝网缺口已开，45 秒内火速撤离！',
        extractionUrgent: '只剩最后 15 秒！敌军快封死缺口了，立刻向左上角突围！',
      },
      victoryClosing: '三架日军战机化作冲天火海，突击队员已成功冲破北侧缺口安全脱离！',
      defeatClosing: '敌军火力封锁跑道。可善用警戒槽“?”极限反杀并先断电关探照灯。',
      gradeTitles: {
        S: '夜袭奇兵',
        A: '神出鬼没',
        B: '绝地突围',
        C: '死里逃生',
      },
    },
  },

  // =========================================================================
  // LEVEL 5 (UNLOCKED & PLAYABLE): 断路阻击 — Wangdongbao 90s Highway Defense
  // =========================================================================
  {
    id: 5,
    chapterLabel: '第 5 关',
    title: '断路阻击',
    subtitle: '守桥阻击 · 反装甲车',
    briefing:
      '依托王董堡沙袋阵地死守左侧【王董堡撤离木桥】90 秒！拦截无视玩家直扑木桥的敌方工兵，并在倒计时 45 秒左右用手榴弹或公路油桶陷阱摧毁东侧驶入的日军装甲卡车！',
    unlocked: true,
    playable: true,
    terrainStyle: 'roadblock_defense',
    allowShooting: true,
    combatMode: 'firearm',
    startInCombat: true,
    defenseDuration: 90,
    defenseLineX: 136,
    defenseMaxBreaches: 5,
    defenseBridge: {
      id: 'bridge_l5_west',
      x: 74,
      y: 286,
      w: 72,
      h: 228,
      hp: 100,
      maxHp: 100,
      label: '王董堡撤离木桥',
    },
    armoredTruckSpawnTime: 45,
    playerMagSize: 8,
    playerStartAmmo: 32,
    playerMaxAmmo: 48,
    playerMaxGrenades: 2,
    sandbagDamageMult: 1.4,
    initialMedkits: [
      { x: 224, y: 492 },
      { x: 196, y: 212 },
    ],
    coreIntelDropsFromCourier: true,
    mapSize: { width: 1200, height: 800 },
    terrain: { ...ROADBLOCK_DEFENSE_TERRAIN },
    playerSpawn: { x: 286, y: 400 },
    extractionZone: {
      x: 16,
      y: 230,
      w: 120,
      h: 340,
      label: '王董堡撤离木桥',
    },
    extractionLockedLabel: '坚守木桥 90 秒',
    extractionTimeLimit: 0,
    powerOutageDuration: 0,
    ammoDepot: {
      id: 'ammo_depot_l5',
      x: 214,
      y: 382,
      w: 38,
      h: 34,
      label: '弹药补给箱',
      maxCooldown: 15,
    },
    roadblockBridge: {
      id: 'bridge_l5_mid',
      x: 598,
      y: 284,
      w: 72,
      h: 232,
      label: '中段木路障',
      craterSlowDuration: 3.0,
    },
    coreIntelBox: {
      id: 'reinforce_telegram',
      x: -200, // Spawns dynamically on map when Wave 2 northern courier/officer is killed!
      y: -200,
      w: 28,
      h: 22,
      label: '敌军增援电报',
      promptText: '拾取电报',
    },
    objectives: [
      {
        id: 'obj_hold_line',
        type: 'reach',
        title: '坚守王董堡防线',
        current: 0,
        target: 90,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_blast_roadblock',
        type: 'sabotage',
        title: '炸塌中段路桥(战术)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
      {
        id: 'obj_intel_optional',
        type: 'recon',
        title: '截获增援电报(选)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
    ],
    obstacles: [
      // Our 4 staggered destructible sandbag fortifications along mid-left highway & flanks
      { id: 'sb_l5_n', x: 354, y: 242, w: 24, h: 92, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l5_c', x: 392, y: 356, w: 24, h: 90, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l5_s', x: 354, y: 472, w: 24, h: 92, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l5_back', x: 256, y: 296, w: 22, h: 74, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l5_backs', x: 256, y: 432, w: 22, h: 74, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Roadside natural boulders & wooden supply crates framing the chokepoint shoulders
      { id: 'rock_l5_nw', x: 478, y: 176, w: 48, h: 34, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_l5_sw', x: 488, y: 594, w: 50, h: 34, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_l5_ne', x: 774, y: 186, w: 52, h: 36, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_l5_se', x: 786, y: 582, w: 48, h: 34, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'crate_l5_1', x: 186, y: 274, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_l5_2', x: 186, y: 506, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
    ],
    aircraft: [],
    // Strategic highway oil barrels (mid roadblock + east/west armored truck ambush traps!)
    barrels: [
      { x: 472, y: 400 },
      { x: 590, y: 334, isFuelDepot: true },
      { x: 590, y: 466, isFuelDepot: true },
      { x: 808, y: 400, isFuelDepot: true },
    ],
    searchlights: [],
    // Initial Wave 1 vanguard advancing from east highway (includes 1 sapper rushing the bridge!)
    enemies: [
      {
        id: 'l5_init_1',
        kind: 'bayonet',
        waypoints: [
          { x: 1090, y: 348 },
          { x: 96, y: 356 },
        ],
        overrideAngle: Math.PI,
      },
      {
        id: 'l5_init_2',
        kind: 'sapper',
        waypoints: [
          { x: 1138, y: 448 },
          { x: 132, y: 400 },
        ],
        overrideAngle: Math.PI,
      },
      {
        id: 'l5_init_3',
        kind: 'grenadier',
        waypoints: [
          { x: 1168, y: 396 },
          { x: 96, y: 398 },
        ],
        overrideAngle: Math.PI,
      },
    ],
    reinforcements: {
      minInterval: 4.5,
      maxInterval: 7.0,
      warningTime: 1.6,
      maxAliveEnemies: 11,
      gates: [
        { id: 'gate_l5_en', label: '东侧北路肩', x: 1184, y: 224, edge: 'east' },
        { id: 'gate_l5_ec', label: '王董堡东公路', x: 1184, y: 400, edge: 'east' },
        { id: 'gate_l5_es', label: '东侧南路肩', x: 1184, y: 576, edge: 'east' },
        { id: 'gate_l5_north', label: '北侧迂回小道', x: 760, y: 18, edge: 'north' },
      ],
      ratios: {
        officer: 0.12,
        grenadier: 0.28,
        gunner: 0.2,
        infantry: 0.4,
        maxOfficers: 2,
        maxGrenadiers: 3,
        maxGunners: 2,
      },
    },
    dialogue: {
      telegramCode: 'YM-1937-1019 · 第5章',
      openingTelegram:
        '1937年10月19日 · 凌晨 01:45。机场已成火海，敌军增援正从王董堡公路急扑而来。营部急电：八连死守路口九十秒，绝不放一兵一卒干扰十连撤离！',
      keyNodes: {
        defenseStart: '依托沙袋卡住公路！油桶留着炸他们大队人马！',
        defenseWave2: '注意机枪手！沙袋快扛不住了，打完就换掩体！',
        defenseWave3: '最后三十秒！机场那边已经开始撤了，再咬牙顶住！',
        defenseFinal10: '增援快撑不住了，准备随大部队后撤！',
        bridgeDestroyed: '路桥炸塌了！敌军推进被弹坑拖慢，趁机猛打！',
        courierSpawned: '北侧发现敌军传令军官！截杀他抢下增援电报！',
        coreIntelStolen: '敌军增援电报截获！摸清了他们后续调动，评分大涨！',
      },
      victoryClosing: '王董堡的枪声渐渐停息，身后公路横七竖八。现在，是时候带着兄弟们回家了。',
      defeatClosing: '敌军突破了王董堡阻击阵地。请巧用中段油桶炸毁路桥拖延敌军，并用右键/G键投掷手榴弹清群！',
      gradeTitles: {
        S: '一夫当关',
        A: '钢铁防线',
        B: '血战守稳',
        C: '浴血固守',
      },
    },
  },
  // =========================================================================
  // LEVEL 6 (CAMPAIGN FINALE — UNLOCKED & PLAYABLE): 血战归队
  // =========================================================================
  {
    id: 6,
    chapterLabel: '第 6 关',
    title: '血战归队',
    subtitle: '蔓延火海 · 河岸死守15s',
    briefing:
      '左侧机场烈焰正持续向右蔓延！护送负伤战友林小栓一路向东突围（半跪喘气时按 E 拉起可获战友补给），全员踏入滹沱河岸后更须顶住 15 秒密集反扑与炮火方可归队！',
    unlocked: true,
    playable: true,
    terrainStyle: 'fire_breakout',
    allowShooting: true,
    combatMode: 'firearm',
    startInCombat: true,
    playerMagSize: 8,
    playerStartAmmo: 16,
    playerMaxAmmo: 36,
    playerMaxGrenades: 2,
    mortarInterval: 6.8,
    advancingFireFront: { startX: -14, maxX: 1262, speed: 13.5 },
    riverHoldDuration: 15.0,
    initialMedkits: [
      { x: 526, y: 212 },
      { x: 938, y: 604 },
    ],
    mapSize: { width: 1500, height: 800 },
    terrain: { ...FIRE_BREAKOUT_TERRAIN },
    playerSpawn: { x: 146, y: 396 },
    woundedAllySpawn: { x: 102, y: 424, name: '林小栓', maxHp: 5 },
    extractionZone: {
      x: 1332,
      y: 266,
      w: 146,
      h: 268,
      label: '滹沱河接应点',
    },
    extractionLockedLabel: '护送战友抵达河岸',
    extractionTimeLimit: 0,
    powerOutageDuration: 0,
    waterZones: [{ x: 1320, y: 18, w: 170, h: 764 }],
    sorghumPatches: [
      { id: 'sorghum_l6_nw', x: 468, y: 120, w: 146, h: 120, seed: 61 },
      { id: 'sorghum_l6_sw', x: 512, y: 556, w: 162, h: 126, seed: 62 },
      { id: 'sorghum_l6_ne', x: 856, y: 108, w: 158, h: 118, seed: 63 },
      { id: 'sorghum_l6_se', x: 882, y: 552, w: 172, h: 128, seed: 64 },
      { id: 'reed_l6_n', x: 1254, y: 146, w: 58, h: 102, seed: 65 },
      { id: 'reed_l6_s', x: 1254, y: 552, w: 58, h: 108, seed: 66 },
    ],
    burningWrecks: [
      { x: 86, y: 184, radius: 34, angle: 0.35 },
      { x: 248, y: 618, radius: 36, angle: -0.52 },
      { x: 356, y: 148, radius: 28, angle: 1.15 },
    ],
    coreIntelBox: {
      id: 'final_film_reel',
      x: 778,
      y: 152,
      w: 28,
      h: 22,
      label: '最终战报胶卷',
      promptText: '拾取胶卷',
    },
    objectives: [
      {
        id: 'obj_escort_ally',
        type: 'rescue',
        title: '护送林小栓存活',
        current: 5,
        target: 5,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_extract',
        type: 'reach',
        title: '共同抵达滹沱河接应点',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
      },
      {
        id: 'obj_intel_optional',
        type: 'recon',
        title: '最终战报胶卷(选)',
        current: 0,
        target: 1,
        completed: false,
        locked: false,
        optional: true,
      },
    ],
    obstacles: [
      // Left burning airfield edge tactical cover
      { id: 'sb_l6_w1', x: 226, y: 358, w: 22, h: 80, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'crate_l6_w1', x: 176, y: 260, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'crate_l6_w2', x: 196, y: 524, w: 34, h: 26, kind: 'crate', blocksVision: true, blocksBullets: true },
      { id: 'sb_l6_w2', x: 374, y: 282, w: 22, h: 72, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l6_w3', x: 386, y: 458, w: 22, h: 72, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Mid-stage countryside wooden fences
      { id: 'fence_l6_n1', x: 458, y: 274, w: 96, h: 12, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l6_s1', x: 492, y: 514, w: 102, h: 12, kind: 'fence', blocksVision: false, blocksBullets: false },
      { id: 'fence_l6_n2', x: 834, y: 268, w: 92, h: 12, kind: 'fence', blocksVision: false, blocksBullets: false },

      // First Japanese MG blockade line (mid-west)
      { id: 'sb_l6_b1_n', x: 668, y: 278, w: 24, h: 88, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l6_b1_s', x: 668, y: 432, w: 24, h: 88, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Abandoned cover shielding the optional Final War Film Reel on northern flank
      { id: 'sb_l6_mid_n', x: 754, y: 184, w: 82, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'crate_l6_reel', x: 724, y: 138, w: 30, h: 24, kind: 'crate', blocksVision: true, blocksBullets: true },

      // Mid-road stepping cover between blockades
      { id: 'sb_l6_mid_c', x: 846, y: 364, w: 22, h: 78, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'rock_l6_s', x: 808, y: 586, w: 46, h: 32, kind: 'rock', blocksVision: true, blocksBullets: true },

      // Second Japanese MG blockade line (mid-east)
      { id: 'sb_l6_b2_n', x: 1036, y: 268, w: 24, h: 90, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l6_b2_s', x: 1036, y: 434, w: 24, h: 90, kind: 'sandbag', blocksVision: true, blocksBullets: true },

      // Pre-riverbank final parapet cover
      { id: 'sb_l6_river_n', x: 1188, y: 310, w: 22, h: 68, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l6_river_s', x: 1188, y: 448, w: 22, h: 68, kind: 'sandbag', blocksVision: true, blocksBullets: true },
    ],
    aircraft: [],
    barrels: [
      // Left-side oil barrels to ambush rear pursuers from the burning airfield
      { x: 282, y: 326 },
      { x: 312, y: 472 },
      { x: 454, y: 392 },
      // Mid-stage blockade breach barrels
      { x: 644, y: 356, isFuelDepot: true },
      { x: 1002, y: 434, isFuelDepot: true },
    ],
    searchlights: [],
    enemies: [
      // Initial rear pursuer emerging from the fire edge
      {
        id: 'l6_chase_1',
        kind: 'infantry',
        waypoints: [
          { x: 36, y: 288 },
          { x: 420, y: 380 },
        ],
        overrideAngle: 0,
      },
      // Blockade Line 1 (MG gunner + infantry + grenadier)
      {
        id: 'l6_mg_1',
        kind: 'gunner',
        waypoints: [{ x: 710, y: 326 }],
        overrideAngle: Math.PI,
      },
      {
        id: 'l6_inf_1',
        kind: 'bayonet',
        waypoints: [
          { x: 714, y: 474 },
          { x: 632, y: 474 },
        ],
        overrideAngle: Math.PI,
      },
      {
        id: 'l6_gren_1',
        kind: 'grenadier',
        waypoints: [
          { x: 778, y: 396 },
          { x: 734, y: 396 },
        ],
        overrideAngle: Math.PI,
      },
      // Northern flank patrol guarding the Final Film Reel
      {
        id: 'l6_inf_reel',
        kind: 'infantry',
        waypoints: [
          { x: 740, y: 126 },
          { x: 846, y: 126 },
        ],
        overrideAngle: Math.PI,
      },
      // Blockade Line 2 (MG gunner + officer + grenadier)
      {
        id: 'l6_mg_2',
        kind: 'gunner',
        waypoints: [{ x: 1082, y: 476 }],
        overrideAngle: Math.PI,
      },
      {
        id: 'l6_off_2',
        kind: 'officer',
        waypoints: [
          { x: 1084, y: 318 },
          { x: 1138, y: 318 },
        ],
        overrideAngle: Math.PI,
      },
      {
        id: 'l6_gren_2',
        kind: 'grenadier',
        waypoints: [
          { x: 1144, y: 398 },
          { x: 1094, y: 398 },
        ],
        overrideAngle: Math.PI,
      },
    ],
    reinforcements: {
      minInterval: 5.5,
      maxInterval: 8.5,
      warningTime: 1.8,
      maxAliveEnemies: 10,
      gates: [
        { id: 'gate_l6_wn', label: '机场火海追兵(北)', x: 20, y: 230, edge: 'west' },
        { id: 'gate_l6_wc', label: '机场火海追兵(中)', x: 20, y: 400, edge: 'west' },
        { id: 'gate_l6_ws', label: '机场火海追兵(南)', x: 20, y: 568, edge: 'west' },
      ],
      ratios: {
        officer: 0.28,
        grenadier: 0.14,
        gunner: 0,
        infantry: 0.58,
        maxOfficers: 2,
        maxGrenadiers: 2,
        maxGunners: 2,
      },
    },
    dialogue: {
      telegramCode: 'YM-1937-1019 · 终章',
      openingTelegram:
        '1937年10月19日 · 凌晨 02:30。阳明堡机场大火冲天，敌军全线围堵。撤退信号弹已升空——带上伤员，冲回滹沱河岸归队！',
      keyNodes: {
        breakoutStart: '火烧起来了！紧跟我，别掉队，河边有咱们的人接应！',
        allyLagging: '等等我！贴着沙袋走，别丢下弟兄！',
        blockadeBroken: '看见河水了！再撑一把，马上到家了！',
        riverArrived: '全体归队！把战友扶上担架——阳明堡，我们拿下了！',
        coreIntelStolen: '最终战报胶卷到手！这一夜的铁证一定要带回团部！',
      },
      victoryClosing: '全体归队！把战友扶上担架——阳明堡，我们拿下了！',
      defeatClosing: '突围之路危机四伏，请善用沿途油桶炸退追兵、用 E 键搀扶战友加速，并及时躲开迫击炮红圈！',
      campaignSummary:
        '怀表指针停在凌晨三点，身后的阳明堡火光映红了半边天。这一夜，世界记住了 769 团的名字。',
      gradeTitles: {
        S: '血战奇兵',
        A: '生死与共',
        B: '绝境归队',
        C: '浴血生还',
      },
    },
  },
  // =========================================================================
  // LEVEL 7 (ENDLESS MODE — UNLOCKED & PLAYABLE): 赵崇德营长的最后一战
  // =========================================================================
  {
    id: 7,
    chapterLabel: '第 7 关',
    title: '赵崇德营长的最后一战',
    subtitle: '无尽模式 · 壮烈断后',
    briefing:
      '1937年10月19日凌晨，三营营长赵崇德率断后小队死守阳明堡机场外围高地，掩护全团主力安全转移。无通关终点——每 30 秒波次升级，击杀军官可夺取补给，血战至最后一息！',
    unlocked: true,
    playable: true,
    isEndless: true,
    terrainStyle: 'endless_last_stand',
    allowShooting: true,
    combatMode: 'firearm',
    startInCombat: true,
    playerMagSize: 8,
    playerStartAmmo: 32,
    playerMaxAmmo: 56,
    playerMaxGrenades: 3,
    initialMedkits: [
      { x: 486, y: 318 },
      { x: 714, y: 482 },
    ],
    mapSize: { width: 1200, height: 800 },
    terrain: { ...ENDLESS_LAST_STAND_TERRAIN },
    playerSpawn: { x: 600, y: 400 },
    extractionZone: {
      x: -300,
      y: -300,
      w: 10,
      h: 10,
      label: '誓死不退',
    },
    extractionTimeLimit: 0,
    powerOutageDuration: 0,
    burningWrecks: [
      { x: 184, y: 158, radius: 42, angle: 0.4 },
      { x: 1016, y: 642, radius: 44, angle: -0.6 },
    ],
    coreIntelBox: {
      id: 'endless_banner_unused',
      x: -300,
      y: -300,
      w: 24,
      h: 20,
      label: '战旗',
    },
    objectives: [
      {
        id: 'obj_endless_survive',
        type: 'reach',
        title: '血战断后 · 死守阵地',
        current: 0,
        target: 99999,
        completed: false,
        locked: false,
      },
    ],
    obstacles: [
      // Central perimeter command sandbag ring (four cardinal firing positions)
      { id: 'sb_l7_n', x: 544, y: 274, w: 112, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l7_s', x: 544, y: 504, w: 112, h: 22, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l7_w', x: 438, y: 348, w: 22, h: 104, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      { id: 'sb_l7_e', x: 740, y: 348, w: 22, h: 104, kind: 'sandbag', blocksVision: true, blocksBullets: true },
      // Outer tactical boulders & supply crates for kiting & reload cover
      { id: 'rock_l7_nw', x: 268, y: 214, w: 54, h: 36, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_l7_ne', x: 878, y: 214, w: 54, h: 36, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_l7_sw', x: 268, y: 552, w: 54, h: 36, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'rock_l7_se', x: 878, y: 552, w: 54, h: 36, kind: 'rock', blocksVision: true, blocksBullets: true },
      { id: 'crate_l7_c1', x: 576, y: 384, w: 48, h: 32, kind: 'crate', blocksVision: true, blocksBullets: true },
    ],
    aircraft: [],
    barrels: [
      { x: 352, y: 312 },
      { x: 848, y: 312 },
      { x: 352, y: 488 },
      { x: 848, y: 488 },
    ],
    searchlights: [],
    enemies: [
      {
        id: 'l7_init_1',
        kind: 'infantry',
        waypoints: [
          { x: 1120, y: 360 },
          { x: 600, y: 400 },
        ],
        overrideAngle: Math.PI,
      },
      {
        id: 'l7_init_2',
        kind: 'bayonet',
        waypoints: [
          { x: 80, y: 440 },
          { x: 600, y: 400 },
        ],
        overrideAngle: 0,
      },
      {
        id: 'l7_init_3',
        kind: 'infantry',
        waypoints: [
          { x: 600, y: 64 },
          { x: 600, y: 400 },
        ],
        overrideAngle: Math.PI * 0.5,
      },
    ],
    reinforcements: {
      minInterval: 3.4,
      maxInterval: 5.2,
      warningTime: 1.4,
      maxAliveEnemies: 14,
      gates: [
        { id: 'gate_l7_n', label: '北侧高地口', x: 600, y: 18, edge: 'north' },
        { id: 'gate_l7_s', label: '南侧土坡口', x: 600, y: 782, edge: 'south' },
        { id: 'gate_l7_w', label: '西侧机场路', x: 18, y: 400, edge: 'west' },
        { id: 'gate_l7_e', label: '东侧公路口', x: 1182, y: 400, edge: 'east' },
      ],
      ratios: {
        officer: 0.14,
        grenadier: 0.16,
        gunner: 0.18,
        infantry: 0.52,
        maxOfficers: 2,
        maxGrenadiers: 3,
        maxGunners: 3,
      },
    },
    dialogue: {
      telegramCode: 'YM-1937-1019 · 纪念关',
      openingTelegram:
        '【1937.10.19 凌晨 · 阳明堡外围高地】主力正在撤离！赵崇德营长高喊：“弟兄们，誓死守住阵地，绝不让鬼子咬住主力尾巴！”',
      keyNodes: {
        defenseStart: '四面都是鬼子！守住沙袋掩体，击杀军官夺取弹药补给！',
      },
      victoryClosing: '壮烈殉国，浩气长存！',
      defeatClosing:
        '赵崇德营长率断后勇士力战至最后一颗子弹，为主力安全转移赢得宝贵时间，终年 23 岁。浩气长存，永垂不朽！',
    },
  },
];

export function getLevelById(id: number): LevelConfig {
  return LEVELS.find((l) => l.id === id) ?? LEVELS.find((l) => l.id === DEFAULT_LEVEL_ID) ?? LEVELS[0];
}

export function getNextLevel(currentId: number): LevelConfig | null {
  const idx = LEVELS.findIndex((l) => l.id === currentId);
  if (idx < 0 || idx + 1 >= LEVELS.length) return null;
  return LEVELS[idx + 1];
}

export function instantiateGenerator(level: LevelConfig): PowerGenerator | null {
  if (!level.generator) return null;
  return {
    ...level.generator,
    destroyed: false,
  };
}

export function instantiateSorghumPatches(level: LevelConfig): SorghumPatch[] {
  return (level.sorghumPatches ?? []).map((p) => ({ ...p }));
}

export function instantiateReconPoints(level: LevelConfig): ReconPoint[] {
  return (level.reconPoints ?? []).map((pt) => ({
    ...pt,
    progress: 0,
    marked: false,
  }));
}

export function instantiateDogPost(level: LevelConfig): DogPost | null {
  if (!level.dogPost) return null;
  return {
    ...level.dogPost,
    barkCooldown: 0,
    barkAnimTimer: 0,
  };
}

export function instantiateWireBreaches(level: LevelConfig): WireBreachNode[] {
  return (level.wireBreaches ?? []).map((wb) => ({
    ...wb,
    progress: 0,
    cut: false,
  }));
}

export function instantiateBunkers(level: LevelConfig): Bunker[] {
  return (level.bunkers ?? []).map((b) => ({
    ...b,
    currentAngle: b.faceAngle,
    fireCooldown: 0.6,
    burstRemaining: 0,
    burstTimer: 0,
    muzzleFlash: 0,
    alertTimer: 0,
    state: 'intact',
    fuseTimer: 0,
    smokeTimer: 0.4,
  }));
}

export function instantiateAmmoDepot(level: LevelConfig): AmmoDepot | null {
  if (!level.ammoDepot) return null;
  return {
    ...level.ammoDepot,
    cooldown: 0,
  };
}

export function instantiateRoadblockBridge(level: LevelConfig): RoadblockBridge | null {
  if (!level.roadblockBridge) return null;
  return {
    ...level.roadblockBridge,
    destroyed: false,
  };
}

export function instantiateDefenseBridge(level: LevelConfig): DefenseBridge | null {
  if (!level.defenseBridge) return null;
  return {
    ...level.defenseBridge,
    hitFlash: 0,
  };
}

export function instantiateWoundedAlly(level: LevelConfig): WoundedAlly | null {
  const def = level.woundedAllySpawn;
  if (!def) return null;
  return {
    id: 'ally_wounded',
    name: def.name,
    x: def.x,
    y: def.y,
    radius: 11,
    angle: 0,
    hp: def.maxHp,
    maxHp: def.maxHp,
    speed: 122, // ~75% of player's normal 162 speed
    invulnTimer: 0,
    hitFlash: 0,
    crouching: false,
    kneeling: false,
    exhaustDist: 0,
    kneelCooldown: 0,
    boostTimer: 0,
    boostCooldown: 0,
    lagShoutCooldown: 2.0,
    stepTimer: 0,
    stuckTimer: 0,
    avoidDir: 1,
    aiDecisionTimer: 0.1,
    cachedFollowPos: null,
    cachedDodgeDir: null,
    coverFireCooldown: 0.6,
    muzzleFlash: 0,
    coverShoutCooldown: 0,
  };
}

export function instantiateBurningWrecks(level: LevelConfig): BurningWreck[] {
  return (level.burningWrecks ?? []).map((w, idx) => ({
    ...w,
    smokeTimer: 0.1 + idx * 0.15,
  }));
}

export function instantiateCoreIntelBox(level: LevelConfig): CoreIntelBox {
  return {
    ...level.coreIntelBox,
    stolen: false,
  };
}

export function instantiateObjectives(level: LevelConfig): MissionObjective[] {
  return level.objectives.map((o) => ({
    ...o,
    dependsOn: o.dependsOn ? [...o.dependsOn] : undefined,
  }));
}

export function instantiateObstacles(level: LevelConfig): Obstacle[] {
  return level.obstacles.map((item, idx) => ({
    ...item,
    hp: item.kind === 'sandbag' ? 100 : 9999,
    maxHp: item.kind === 'sandbag' ? 100 : 9999,
    destroyed: false,
    hitFlash: 0,
    damageSeed: (idx + 1) * 17.31,
  }));
}

export function instantiateAircraft(level: LevelConfig): Aircraft[] {
  return level.aircraft.map((d) => ({
    id: d.id,
    x: d.x,
    y: d.y,
    w: 112,
    h: 96,
    angle: d.angle,
    state: 'intact',
    plantProgress: 0,
    fuseTimer: 0,
    smokeTimer: 0,
    hitBox: {
      x: d.x - 46,
      y: d.y - 26,
      w: 92,
      h: 52,
    },
  }));
}

export function instantiateBarrels(level: LevelConfig): Barrel[] {
  return level.barrels.map((pos, idx) => ({
    id: `barrel_${idx + 1}`,
    x: pos.x,
    y: pos.y,
    radius: 12,
    state: 'intact',
    igniteTimer: 0,
    chainDepth: 0,
    isFuelDepot: pos.isFuelDepot,
    wreckAngle: (idx * 1.37) % (Math.PI * 2),
    smokeTimer: 0.4 + (idx % 5) * 0.25,
  }));
}

export function instantiateSearchlights(level: LevelConfig): Searchlight[] {
  return level.searchlights.map((sl) => ({
    ...sl,
    angle: sl.baseAngle,
    alertTracking: false,
  }));
}

export function buildEnemyUnit(
  id: string,
  kind: EnemyKind,
  waypoints: Vec2[],
  initialState: 'patrol' | 'alert' = 'patrol',
  overrideAngle?: number,
  rallyTarget: Vec2 | null = null,
  waitDuration = 0.75
): Enemy {
  const start = waypoints[0];
  const next = waypoints[1] ?? start;
  const initAngle =
    overrideAngle !== undefined
      ? overrideAngle
      : waypoints.length > 1
        ? Math.atan2(next.y - start.y, next.x - start.x)
        : Math.PI;

  const statsByKind: Record<
    EnemyKind,
    { hp: number; radius: number; speed: number; visionRange: number; visionFov: number }
  > = {
    infantry: { hp: 2, radius: 13, speed: 70, visionRange: 215, visionFov: 0.7 },
    gunner: { hp: 4, radius: 15, speed: 40, visionRange: 235, visionFov: 0.68 },
    officer: { hp: 3, radius: 13, speed: 92, visionRange: 235, visionFov: 0.78 },
    grenadier: { hp: 3, radius: 14, speed: 64, visionRange: 205, visionFov: 0.72 },
    bayonet: { hp: 2, radius: 13, speed: 84, visionRange: 215, visionFov: 0.74 },
    sapper: { hp: 2, radius: 13, speed: 78, visionRange: 190, visionFov: 0.65 },
  };

  const st = statsByKind[kind];

  return {
    id,
    kind,
    x: start.x,
    y: start.y,
    radius: st.radius,
    angle: initAngle,
    hp: st.hp,
    maxHp: st.hp,
    alive: true,
    assassinated: false,
    speed: st.speed,
    visionRange: st.visionRange,
    visionFov: st.visionFov,
    waypoints: waypoints.map((wp) => ({ x: wp.x, y: wp.y })),
    waypointIndex: waypoints.length > 1 ? 1 : 0,
    waitTimer: 0.4,
    waitDuration,
    homeAngle: initAngle,
    scanPhase: Math.random() * Math.PI * 2,
    state: initialState,
    fireCooldown: 0.5 + Math.random() * 0.4,
    burstRemaining: 0,
    burstTimer: 0,
    burstTotal: 0,
    aimTimer: 0,
    aimTargetX: start.x,
    aimTargetY: start.y,
    whistleCooldown: 2.2,
    whistleRingTimer: 0,
    grenadeCooldown: 1.5 + Math.random() * 1.2,
    rallyTarget,
    hitFlash: 0,
    knockbackVx: 0,
    knockbackVy: 0,
    muzzleFlash: 0,
    stepTimer: 0,
    stuckTimer: 0,
    avoidDir: Math.random() < 0.5 ? 1 : -1,
    alertPopTimer: initialState === 'alert' ? 1.0 : 0,
    suspicion: 0,
    suspicionSoundPlayed: false,
    chaseTimer: 0,
    lastKnownPlayerPos: null,
    lookAtTimer: 0,
    lookAtTarget: null,
    slowTimer: 0,
    vigilantTimer: 0,
    reloadRushTimer: 0,
    sabotageCooldown: 0,
    aiDecisionTimer: Math.random() * 0.3,
    investigatePos: null,
    investigateScanTimer: 0,
    losLostTimer: 0,
    shotsFiredSinceCover: 0,
    coverTarget: null,
    coverHoldTimer: 0,
    coverSearchCooldown: 0,
    flankSide: Math.random() < 0.5 ? 1 : -1,
    suppressTimer: 0,
    suppressTarget: null,
    overheatTimer: 0,
    guardingOfficerId: null,
    guardTimer: 0,
    panicDodgeTimer: 0,
    panicDodgeDir: null,
    staggerTimer: 0,
    weaponLooted: false,
    lostTargetTimer: 0,
    stagnantTimer: 0,
    returningHome: false,
    disengageGraceTimer: 0,
  };
}

export function instantiateEnemies(level: LevelConfig): Enemy[] {
  return level.enemies.map((def) =>
    buildEnemyUnit(
      def.id,
      def.kind,
      def.waypoints,
      'patrol',
      def.overrideAngle,
      null,
      def.waitDuration ?? 0.75
    )
  );
}

export function instantiateInitialLoot(level: LevelConfig): LootItem[] {
  if (!level.initialMedkits || level.initialMedkits.length === 0) return [];
  return level.initialMedkits.map((pos, idx) => ({
    id: `init_medkit_${level.id}_${idx}`,
    kind: 'medkit',
    x: pos.x,
    y: pos.y,
    collected: false,
    spawnTime: 0,
  }));
}
