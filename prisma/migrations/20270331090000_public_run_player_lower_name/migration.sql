-- Public profiles and player pages look a player up by name, case-insensitively (src/services/public-run-player-lookup.ts).
-- Prisma's insensitive equals is ILIKE, which no btree index serves, so those pages read the whole table and timed out in
-- bursts (3 December 2026). The lookup now compares lower(character) and lower(realm); text_pattern_ops also serves the
-- "First Last" prefix match (LIKE 'name %'). Prisma's schema cannot describe an expression index: it lives here only.
CREATE INDEX IF NOT EXISTS "PublicRunPlayer_lower_character_realm_idx"
  ON "PublicRunPlayer" (lower("character") text_pattern_ops, lower("realm"));
