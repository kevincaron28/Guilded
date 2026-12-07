// Writes mobile/src/mapGeo.ts: where each zone sits on its continent and the part of the continent the
// map picture covers, from the same tables the website PvP map uses (src/services/pvp-zone-rects.ts,
// pvp-zones.ts, continentView). Run after the zone tables change: npx tsx scripts/gen-mobile-map.ts
// tests/mobile-map-geo.test.ts fails while the phone copy is out of date.
import { writeFileSync } from "node:fs";
import { mobileMapGeoSource } from "../src/services/mobile-map-geo.js";

writeFileSync(new URL("../mobile/src/mapGeo.ts", import.meta.url), mobileMapGeoSource());
console.log("mobile/src/mapGeo.ts written");
