import type { PrismaClient } from "../generated/prisma/client.js";
import { CLASSES, FOREVER_CLASSES } from "../wow-data.js";
import { editionClass, editionClasses, editionName } from "../services/edition-facts.js";

// The class list of /apply and /character add. Discord shows one fixed list per server, so each server gets the classes of the WoW
// versions its in-game guilds play: WoW Forever's nine, plus Death Knight and Monk (Mists Classic), Demon Hunter and Evoker (Retail).
// Choosing is checked again for the guild the command runs in (pickedClass), since one server can hold guilds of several versions.

type Db = { guild: Pick<PrismaClient["guild"], "findMany"> };

/** Every class a server's in-game guilds can play. WoW Forever's when the guilds cannot be read. */
export async function serverClasses(database: Db, discordId: string): Promise<string[]> {
  const rows = await database.guild.findMany({ where: { discordId }, select: { gameEdition: true } }).catch(() => []);
  const offered = new Set<string>(rows.length ? rows.flatMap((row) => editionClasses(row.gameEdition)) : FOREVER_CLASSES);
  return CLASSES.filter((name) => offered.has(name));
}

type Node = { name?: string; choices?: { name: string; value: unknown }[]; options?: Node[] };
const isClassList = (node: Node) => node.name === "class" && node.choices?.length === FOREVER_CLASSES.length && node.choices.every((choice, i) => choice.value === FOREVER_CLASSES[i]);

/** The command list with a server's classes in every class option; the same list when it only plays the original nine. */
export function withClassChoices<T>(body: readonly T[], classes: readonly string[]): T[] {
  if (classes.length === FOREVER_CLASSES.length) return [...body];
  const change = (node: Node): Node => ({ ...node,
    ...(isClassList(node) ? { choices: classes.map((name) => ({ name, value: name })) } : {}),
    ...(node.options ? { options: node.options.map(change) } : {}) });
  return body.map((command) => change(command as Node) as T);
}

/** The class picked in a command, or a clear refusal when the guild's WoW version does not have it. */
export function pickedClass(value: string, edition: string): string {
  const name = editionClass(value, edition);
  if (!name) throw new Error(`${editionName(edition)} has no ${value}. Pick one of: ${editionClasses(edition).join(", ")}.`);
  return name;
}

// A server that adds an in-game guild of another version needs its class list again, without waiting for a restart (main.ts listens).
let refresh: ((discordId: string) => Promise<void>) | null = null;
export const onServerClassesChanged = (listener: (discordId: string) => Promise<void>): void => { refresh = listener; };
export const serverClassesChanged = async (discordId: string): Promise<void> => { await refresh?.(discordId); };
