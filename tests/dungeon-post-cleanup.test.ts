import { describe, expect, it, vi } from "vitest";
import { Collection } from "discord.js";
import { cleanupDungeonPosts, DUNGEON_POST_KEEP_MS, DUNGEON_POSTS_PER_PASS, isOldOrdinaryRunPost } from "../src/services/dungeon-post-cleanup.js";

const now = new Date("2026-12-20T16:00:00Z");
const old = now.getTime() - DUNGEON_POST_KEEP_MS - 60_000;
const button = (customId = "dgtl:run1") => [{ components: [{ customId }] }];
const post = (over: Record<string, unknown> = {}, description: string | null = null) => ({
  author: { id: "bot" }, pinned: false, hasThread: false, createdTimestamp: old, content: "",
  embeds: [{ description, fields: [] }], components: button(), attachments: new Collection(), ...over
});
const removable = (message: unknown) => isOldOrdinaryRunPost(message as never, "bot", now);

describe("old dungeon run posts", () => {
  it.each([
    null,
    "Non classé ×1: Niveaux du groupe inconnus",
    "Unranked ×3: Below the minimum level\n🌐 Outside the guild (9): Someone (Mage, DPS)",
    "⏱️ **30:55** · boss final **Bazzalan** · morts de guilde 0\n🏰 1 membre de la guilde : **Guss**\n50 points de participation\n🌐 Hors guilde (5) : Autre (Mage, DPS)"
  ])("removes an ordinary run after 14 days", (description) => {
    expect(removable(post({}, description))).toBe(true);
    expect(removable(post({ createdTimestamp: now.getTime() - DUNGEON_POST_KEEP_MS + 60_000 }, description))).toBe(false);
  });

  it.each([
    "⚔️ Kill le plus rapide de Revelosh: **0:09** (avant 0:12)",
    "⭐ Bottes de vitesse équipées : record personnel dans Stratholme pour Oom !",
    "🎖️ Premier donjon: Oom",
    "🏆 Record de guilde",
    "Non classé ×1: Parcours inconnu\n⚔️ Kill le plus rapide de Glutton: **0:21**",
    "A line this cleanup does not know"
  ])("keeps a post that celebrates something: %s", (description) => {
    expect(removable(post({}, description))).toBe(false);
  });

  it("removes an ordinary run whose card is a plain picture (since 22 Dec 2026), with or without its text embed", () => {
    const card = new Collection([["a", { name: "guilded-card-cjob123.png" }]]);
    expect(removable(post({ attachments: card, embeds: [] }))).toBe(true);
    expect(removable(post({ attachments: card }, "Non classé ×1: Niveaux du groupe inconnus"))).toBe(true);
    expect(removable(post({ attachments: card }, "🎖️ Premier donjon: Oom"))).toBe(false);
    expect(removable(post({ attachments: new Collection([["a", { name: "guilded-card-cjob123.png" }], ["b", { name: "photo.png" }]]), embeds: [] }))).toBe(false);
  });

  it("keeps records, pins, threads, files, people's messages and every other kind of post", () => {
    expect(removable(post({ content: "🏆 **Record : Glutton** · Razorfen Downs" }))).toBe(false);
    expect(removable(post({ components: [] }))).toBe(false); // the guild record card has no Timeline button
    expect(removable(post({ components: button("other:1") }))).toBe(false);
    expect(removable(post({ pinned: true }))).toBe(false);
    expect(removable(post({ hasThread: true }))).toBe(false);
    expect(removable(post({ author: { id: "member" } }))).toBe(false);
    expect(removable(post({ attachments: new Map([["file", {}]]) }))).toBe(false);
    expect(removable(post({ embeds: [] }))).toBe(false);
  });

  const setup = (pages: ReturnType<typeof post>[][], rows: unknown[] = [{ dungeonChannelId: "runs", guild: { discordId: "guild" } }]) => {
    let next = 0, n = 0;
    const deletes = vi.fn(async () => undefined);
    const collections = pages.map((page) => new Collection(page.map((message) => { const id = String(1000 - n++); return [id, { ...message, id, delete: deletes }] as const; })));
    const fetchMessages = vi.fn<(options: { before: string }) => Promise<unknown>>(async () => collections[next++] ?? new Collection());
    const client = { user: { id: "bot" }, guilds: { cache: new Map([["guild", { channels: { fetch: vi.fn(async () => ({ isTextBased: () => true, messages: { fetch: fetchMessages } })) } }]]) } };
    const findMany = vi.fn<(query: unknown) => Promise<unknown[]>>(async () => rows);
    return { client, database: { guildSettings: { findMany } }, deletes, fetchMessages, findMany };
  };

  it("only reads servers that switched it on and have a dungeon channel", async () => {
    const t = setup([], []);
    expect(await cleanupDungeonPosts(t.client as never, t.database as never, now)).toBe(0);
    expect(t.findMany.mock.calls[0]![0]).toMatchObject({ where: { dungeonPostCleanupEnabled: true, dungeonChannelId: { not: null } } });
    expect(t.fetchMessages).not.toHaveBeenCalled();
  });

  it("removes only ordinary runs, and continues a backlog on the next pass", async () => {
    const t = setup([[...Array.from({ length: DUNGEON_POSTS_PER_PASS + 5 }, () => post()), post({ content: "🏆 **Record**" })], [post(), post({ pinned: true })]]);
    expect(await cleanupDungeonPosts(t.client as never, t.database as never, now)).toBe(DUNGEON_POSTS_PER_PASS);
    expect(await cleanupDungeonPosts(t.client as never, t.database as never, now)).toBe(1);
    expect(t.fetchMessages.mock.calls[1]![0].before).toBe(String(1000 - DUNGEON_POSTS_PER_PASS + 1));
    expect(t.deletes).toHaveBeenCalledTimes(DUNGEON_POSTS_PER_PASS + 1);
  });

  it("carries on after a post that is already gone", async () => {
    const t = setup([[post(), post()]]);
    t.deletes.mockRejectedValueOnce({ code: 10008 } as never);
    expect(await cleanupDungeonPosts(t.client as never, t.database as never, now)).toBe(2);
  });
});
