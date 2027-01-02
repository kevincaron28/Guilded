/**
 * A dungeon of WoW Forever has one difficulty, and the game names it in two ways: nearly every client reports 0, a few report 1 (the id other
 * versions of the game use for "Normal"). Two players of one group can report one clear under both (scoring review, 1 January 2027), so a run
 * marked 1 is the same dungeon as a run marked 0. Every other id (2 heroic, 8 keystone, ...) stays what it is. The stored id is never changed.
 */
export const dungeonDifficulty = (id: number): number => (id === 1 ? 0 : id);
export const sameDifficulty = (a: number, b: number): boolean => dungeonDifficulty(a) === dungeonDifficulty(b);
/** Every stored id of this difficulty, for a database filter. */
export const difficultyIds = (id: number): number[] => (dungeonDifficulty(id) === 0 ? [0, 1] : [id]);
