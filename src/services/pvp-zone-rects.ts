// Where each zone sits on its continent map, taken from the WoW Forever client (C_Map.GetMapRectOnMap(zone, continent), read on 14 November 2026):
// [minX, maxX, minY, maxY] as fractions (0-1) of the continent map. A zone map is as wide as 1.5 times its height on screen, the same shape as the
// continent map, so one fraction scale works for both axes (see MAP_WIDTH and MAP_HEIGHT). Not a hand-made list: re-read it from the client when the game adds zones.
export const ZONE_RECTS: Readonly<Record<number, readonly [number, number, number, number]>> = {
  1411: [0.5171, 0.6608, 0.448, 0.5917],
  1412: [0.3964, 0.5636, 0.5109, 0.6781],
  1413: [0.3925, 0.6679, 0.456, 0.7314],
  1416: [0.4323, 0.5118, 0.2543, 0.3338],
  1417: [0.4792, 0.5814, 0.3239, 0.4261],
  1418: [0.5136, 0.5843, 0.5692, 0.6398],
  1419: [0.4898, 0.585, 0.7685, 0.8636],
  1420: [0.3684, 0.4967, 0.1546, 0.283],
  1421: [0.3565, 0.4759, 0.2472, 0.3665],
  1422: [0.4427, 0.5649, 0.1747, 0.2969],
  1423: [0.5186, 0.6409, 0.1609, 0.283],
  1424: [0.4242, 0.5152, 0.3011, 0.392],
  1425: [0.4993, 0.6087, 0.2557, 0.3651],
  1426: [0.4034, 0.5433, 0.4834, 0.6233],
  1427: [0.4637, 0.5271, 0.5781, 0.6415],
  1428: [0.4621, 0.5453, 0.6178, 0.701],
  1429: [0.4109, 0.5095, 0.6565, 0.7551],
  1430: [0.4782, 0.5492, 0.7386, 0.8097],
  1431: [0.4309, 0.5076, 0.7322, 0.8089],
  1432: [0.5112, 0.5895, 0.5094, 0.5878],
  1433: [0.5023, 0.564, 0.6836, 0.7453],
  1434: [0.3915, 0.5727, 0.7941, 0.9754],
  1435: [0.5177, 0.5829, 0.7282, 0.7933],
  1436: [0.3688, 0.4683, 0.7187, 0.8182],
  1437: [0.4656, 0.5831, 0.4097, 0.5272],
  1438: [0.3601, 0.4985, 0.0395, 0.1778],
  1439: [0.3838, 0.5618, 0.1821, 0.3601],
  1440: [0.4176, 0.5743, 0.3313, 0.4879],
  1441: [0.4755, 0.5951, 0.6834, 0.803],
  1442: [0.3756, 0.5083, 0.4029, 0.5356],
  1443: [0.3487, 0.4709, 0.5033, 0.6255],
  1444: [0.3159, 0.5048, 0.6182, 0.8071],
  1445: [0.4903, 0.6329, 0.6046, 0.7473],
  1446: [0.4697, 0.6572, 0.7612, 0.9487],
  1447: [0.5528, 0.6906, 0.304, 0.4418],
  1448: [0.4192, 0.5754, 0.231, 0.3872],
  1449: [0.4493, 0.5498, 0.7649, 0.8655],
  1450: [0.5013, 0.564, 0.1756, 0.2384],
  1451: [0.3948, 0.4895, 0.7646, 0.8593],
  1452: [0.4724, 0.6653, 0.1739, 0.3668],
  1453: [0.4056, 0.455, 0.6589, 0.7083],
  1454: [0.5638, 0.6019, 0.4291, 0.4672],
  1455: [0.4748, 0.4973, 0.5129, 0.5354],
  1456: [0.4497, 0.4781, 0.5564, 0.5847],
  1457: [0.3839, 0.4127, 0.1044, 0.1332],
  1458: [0.4297, 0.457, 0.2382, 0.2654],
};

/** The game's continent map ids (uiMapID) in WoW Forever: the map ZONE_RECTS are fractions of. */
export const CONTINENT_MAP_IDS = { kalimdor: 1414, eastern: 1415 } as const;

/** The continent map frame in drawing units (the game draws continent maps 1002 x 668). */
export const MAP_WIDTH = 1002, MAP_HEIGHT = 668;

/** Painted pictures behind the continents (same frame, 2:3), when approved and added under site/images/pvp-map/; null draws the plain vector map (2:3, 1024 x 1536). */
export const CONTINENT_IMAGES: Readonly<Record<"kalimdor" | "eastern", string | null>> = { kalimdor: "/images/pvp-map/kalimdor-game.webp", eastern: "/images/pvp-map/eastern-game.webp" };
