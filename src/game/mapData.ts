import {
  buildEnemyUnit,
  DEFAULT_LEVEL_ID,
  getLevelById,
  instantiateAircraft,
  instantiateBarrels,
  instantiateCoreIntelBox,
  instantiateEnemies,
  instantiateGenerator,
  instantiateObjectives,
  instantiateObstacles,
  instantiateSearchlights,
} from './levels';

const defaultLevel = getLevelById(DEFAULT_LEVEL_ID);

// Backwards-compatible default exports sourced from LEVELS (Level 4: 火烧停机坪)
export const WORLD_WIDTH = defaultLevel.mapSize.width;
export const WORLD_HEIGHT = defaultLevel.mapSize.height;
export const EXTRACTION_ZONE = defaultLevel.extractionZone;
export const NORTH_BREACH_X = defaultLevel.northBreach?.x ?? 48;
export const NORTH_BREACH_W = defaultLevel.northBreach?.w ?? 84;
export const PLAYER_SPAWN = defaultLevel.playerSpawn;
export const SPAWN_GATES = defaultLevel.reinforcements.gates;

export { buildEnemyUnit };

export const createPowerGenerator = () => instantiateGenerator(defaultLevel);
export const createCoreIntelBox = () => instantiateCoreIntelBox(defaultLevel);
export const createMissionObjectives = () => instantiateObjectives(defaultLevel);
export const createObstacles = () => instantiateObstacles(defaultLevel);
export const createAircraft = () => instantiateAircraft(defaultLevel);
export const createBarrels = () => instantiateBarrels(defaultLevel);
export const createSearchlights = () => instantiateSearchlights(defaultLevel);
export const createEnemies = () => instantiateEnemies(defaultLevel);
