import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asksPrivate, keepPrivateReply, LONG_LIFE_MS, MIN_READING_MS, privateReplyLife, SHORT_LIFE_MS, TOKEN_LIFE_MS, watchPrivateReplies } from "../src/services/private-reply-cleanup.js";

const MINUTE = 60_000;
const PRIVATE = { flags: 64 };
const button = { components: [{ components: [{ customId: "raid:lock" }] }] };
let serial = 0;

/** Discord as the bot sees it: which private messages a member still has on screen, and tokens that die after 15 minutes. */
function discord() {
  const screen = new Map<string, Record<string, unknown>>();
  const refused: string[] = [];
  const unknown = () => Object.assign(new Error("Unknown Message"), { code: 10008 });
  const interaction = (on: string | null = null, extra: Record<string, unknown> = {}) => {
    const id = `i${++serial}`, born = Date.now();
    let original: string | null = null;
    const alive = () => { if (Date.now() - born > 15 * MINUTE) throw Object.assign(new Error("Invalid Webhook Token"), { code: 50027 }); };
    const find = (message: string) => {
      alive();
      const key = message === "@original" ? original : message;
      if (!key || !screen.has(key)) { refused.push(message); throw unknown(); }
      return key;
    };
    const post = (options: object, followUp = false) => {
      const key = `m${++serial}`;
      screen.set(key, { ...options, id: key, flags: { has: (flag: number) => flag === 64 }, interactionMetadata: { id, originalResponseMessageId: followUp ? original : null } });
      return key;
    };
    const i = {
      id, type: on ? 3 : 2, user: { id: "kevin" }, channelId: "signups", message: on ? screen.get(on) ?? { id: on, flags: { has: () => true } } : null,
      webhook: {
        editMessage: vi.fn(async (message: string, options: object): Promise<unknown> => { const key = find(message); screen.set(key, { ...screen.get(key), ...options }); return screen.get(key); }),
        deleteMessage: vi.fn(async (message: string): Promise<unknown> => { screen.delete(find(message)); return undefined; })
      },
      reply: async (options: object): Promise<unknown> => { original = post(options); return {}; },
      deferReply: async (options: object): Promise<unknown> => { original = post({ ...options, content: "" }); return {}; },
      followUp: async (options: object): Promise<unknown> => { alive(); return screen.get(post(options, true)); },
      update: async (options: object): Promise<unknown> => { original = on; screen.set(on!, { ...screen.get(on!), ...options }); return {}; },
      deferUpdate: async (): Promise<unknown> => { original = on; return {}; },
      showModal: async (): Promise<unknown> => ({}),
      editReply: async (options: object): Promise<unknown> => i.webhook.editMessage("@original", options),
      shown: () => original!,
      ...extra
    };
    watchPrivateReplies(i);
    return i;
  };
  return { screen, refused, interaction };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(async () => { await vi.advanceTimersByTimeAsync(60 * MINUTE); vi.useRealTimers(); });

describe("how long a private reply stays", () => {
  it("a short answer or menu goes after 5 minutes, something to read after 14", () => {
    expect(privateReplyLife({ content: "Signed up." })).toBe(SHORT_LIFE_MS);
    expect(privateReplyLife({ content: "Raid", ...button })).toBe(SHORT_LIFE_MS);
    for (const view of [{ content: "x".repeat(500) }, { content: "a\nb\nc\nd\ne\nf\ng" }, { content: "```\n/ginvite A\n```" }, { content: "See https://guildedwow.com" },
      { embeds: [{}] }, { files: [{}] }, { content: "Open", components: [{ data: {}, components: [{ data: { url: "https://guildedwow.com" } }] }] }]) {
      expect(privateReplyLife(view)).toBe(LONG_LIFE_MS);
    }
  });

  it("a warning stays when there is nothing to press, and is an ordinary menu otherwise", () => {
    expect(privateReplyLife({ content: "⚠️ I could not delete the post: delete it there yourself." })).toBeNull();
    expect(privateReplyLife({ content: "⚠️ Cancel this raid?", ...button })).toBe(SHORT_LIFE_MS);
  });

  it("reads every way a private reply is asked for", () => {
    expect(asksPrivate({ flags: 64 })).toBe(true);
    expect(asksPrivate({ flags: [64] })).toBe(true);
    expect(asksPrivate({ flags: 64 | 4096 })).toBe(true);
    expect(asksPrivate({ ephemeral: true })).toBe(true);
    expect(asksPrivate({ content: "x" })).toBe(false);
    expect(asksPrivate("x")).toBe(false);
    expect(asksPrivate(undefined)).toBe(false);
  });
});

describe("private replies tidy themselves up", () => {
  it("removes an unused menu after 5 minutes, and never a public answer", async () => {
    const { screen, interaction } = discord();
    const menu = interaction(), open = interaction();
    await menu.reply({ content: "Raid", ...button, ...PRIVATE });
    await open.reply({ content: "For everyone" });
    await wait(SHORT_LIFE_MS - 1000);
    expect(screen.has(menu.shown())).toBe(true);
    await wait(2000);
    expect(screen.has(menu.shown())).toBe(false);
    await wait(30 * MINUTE);
    expect(screen.has(open.shown())).toBe(true);
  });

  it("keeps a menu that is in use, well past the first token's 15 minutes, then removes it", async () => {
    const { screen, interaction } = discord();
    const first = interaction();
    await first.reply({ content: "Raid", ...button, ...PRIVATE });
    const id = first.shown();
    for (let press = 0; press < 6; press++) {
      await wait(4 * MINUTE);
      const i = interaction(id);
      if (press % 2) await i.update({ content: `Page ${press}` });
      else { await i.deferUpdate(); await i.editReply({ content: `Page ${press}` }); }
      expect(screen.has(id)).toBe(true);
    }
    await wait(SHORT_LIFE_MS + 1000);
    expect(screen.has(id)).toBe(false);
  });

  it("a press that answers in a second private message keeps the menu, and both go in their turn", async () => {
    const { screen, interaction } = discord();
    const first = interaction();
    await first.reply({ content: "Raid", ...button, ...PRIVATE });
    await wait(4 * MINUTE);
    const press = interaction(first.shown());
    await press.reply({ content: "x".repeat(600), ...PRIVATE });
    await wait(4 * MINUTE);
    expect(screen.size).toBe(2);
    await wait(2 * MINUTE);
    expect([...screen.keys()]).toEqual([press.shown()]);
    await wait(10 * MINUTE);
    expect(screen.size).toBe(0);
  });

  it("does not take the message away while a form is open on it", async () => {
    const { screen, interaction } = discord();
    const first = interaction();
    await first.reply({ content: "Raid", ...button, ...PRIVATE });
    const id = first.shown();
    await interaction(id).showModal();
    await wait(12 * MINUTE);
    expect(screen.has(id)).toBe(true);
    const form = interaction(id, { type: 5 });
    await form.deferUpdate();
    await form.editReply({ content: "Saved." });
    await wait(4 * MINUTE);
    expect(screen.get(id)!["content"]).toBe("Saved.");
    await wait(2 * MINUTE);
    expect(screen.has(id)).toBe(false);
  });

  it("waits for slow work, and leaves an answer that came too late to be read", async () => {
    const { screen, interaction } = discord();
    const slow = interaction(), late = interaction();
    await slow.deferReply(PRIVATE);
    await late.deferReply(PRIVATE);
    await wait(6 * MINUTE);
    expect(screen.has(slow.shown())).toBe(true);
    await slow.editReply({ content: "Done." });
    await wait(TOKEN_LIFE_MS - 6 * MINUTE - MIN_READING_MS + 1000);
    expect(screen.has(slow.shown())).toBe(false);
    await late.editReply({ content: "Done." });
    await wait(60 * MINUTE);
    expect(screen.has(late.shown())).toBe(true);
  });

  it("follows extra private messages, and the one that fills a waiting answer", async () => {
    const { screen, interaction } = discord();
    const i = interaction();
    await i.reply({ content: "Public" });
    const extra = await i.followUp({ content: "Only you", ...PRIVATE }) as { id: string };
    await i.webhook.editMessage(extra.id, { content: "Only you, edited" });
    await wait(SHORT_LIFE_MS + 1000);
    expect(screen.has(extra.id)).toBe(false);
    expect(screen.has(i.shown())).toBe(true);
  });

  it("keeps what cannot be asked for again, marked before or after the answer", async () => {
    const { screen, interaction } = discord();
    const before = interaction(), after = interaction();
    keepPrivateReply(before);
    await before.reply({ content: "Code: ABCD", ...PRIVATE });
    await after.reply({ content: "Code: EFGH", ...PRIVATE });
    keepPrivateReply(after);
    await wait(60 * MINUTE);
    expect(screen.size).toBe(2);
    expect(() => keepPrivateReply({ id: "never seen" })).not.toThrow();
  });

  it("copes with a message its member already dismissed", async () => {
    const { screen, refused, interaction } = discord();
    const i = interaction();
    await i.reply({ content: "Done.", ...PRIVATE });
    screen.delete(i.shown());
    await wait(SHORT_LIFE_MS + 1000);
    expect(refused).toEqual(["@original"]);
  });

  it("copes with Discord refusing the newest token, and uses the one before", async () => {
    const { screen, interaction } = discord();
    const first = interaction();
    await first.reply({ content: "Raid", ...button, ...PRIVATE });
    const press = interaction(first.shown(), { webhook: { editMessage: vi.fn(), deleteMessage: vi.fn(async () => { throw new Error("Invalid Webhook Token"); }) } });
    await press.reply({ content: "Not signed up yet: nobody", ...PRIVATE });
    await wait(SHORT_LIFE_MS + 1000);
    expect(screen.has(first.shown())).toBe(false);
  });

  it("drops a wizard's late line for a message it already removed, instead of failing", async () => {
    const { screen, interaction } = discord();
    const i = interaction();
    await i.reply({ content: "Pick one", ...button, ...PRIVATE });
    await wait(SHORT_LIFE_MS + 1000);
    await expect(i.editReply({ content: "Timed out." })).resolves.not.toThrow();
    await expect(i.webhook.deleteMessage("@original")).resolves.toBeUndefined();
    expect(screen.size).toBe(0);
  });

  it("still reports a real failure to the command", async () => {
    const { screen, interaction } = discord();
    const i = interaction();
    await i.reply({ content: "Pick one", ...PRIVATE });
    screen.delete(i.shown());
    await expect(i.editReply({ content: "Next" })).rejects.toThrow("Unknown Message");
  });

  it("after a restart, picks a private message up again at the next press", async () => {
    const { screen, interaction } = discord();
    screen.set("old", { id: "old", content: "Raid", flags: { has: () => true } });
    await wait(24 * 60 * MINUTE);
    expect(screen.has("old")).toBe(true);
    await interaction("old").update({ content: "🔒 Locked" });
    await wait(SHORT_LIFE_MS + 1000);
    expect(screen.has("old")).toBe(false);
  });

  it("never removes a message in use when it cannot tell which one was pressed", async () => {
    const { screen, interaction } = discord();
    const i = interaction();
    await i.reply({ content: "Raid", ...button, ...PRIVATE });
    const id = i.shown();
    screen.set(id, { ...screen.get(id), interactionMetadata: null });
    await wait(4 * MINUTE);
    await interaction(id).deferUpdate();
    await wait(4 * MINUTE);
    expect(screen.has(id)).toBe(true);
    await wait(2 * MINUTE);
    expect(screen.has(id)).toBe(false);
  });
});

// The same through discord.js itself: its own classes send, edit and delete; only Discord's web address is faked.
describe("with discord.js's own interactions", () => {
  const user = { id: "200000000000000001", username: "kevin", discriminator: "0", avatar: null, global_name: "Kevin" };
  const APP = "100000000000000001", CHANNEL = "300000000000000001";
  const rawMessage = (id: string, madeBy: string, content: string) => ({
    id, channel_id: CHANNEL, author: { ...user, id: APP, bot: true }, content, timestamp: new Date().toISOString(), edited_timestamp: null, tts: false, mention_everyone: false,
    mentions: [], mention_roles: [], attachments: [], embeds: [], components: [], pinned: false, type: 20, flags: 64, webhook_id: APP, application_id: APP,
    interaction_metadata: { id: madeBy, type: 2, user, authorizing_integration_owners: {} }
  });
  const base = (id: string) => ({
    id, application_id: APP, token: `token-${id}`, version: 1, channel_id: CHANNEL, channel: { id: CHANNEL, type: 1 }, user, locale: "fr", entitlements: [],
    app_permissions: "0", authorizing_integration_owners: {}, context: 1, attachment_size_limit: 1
  });

  async function bot() {
    const { Client, Events } = await import("discord.js");
    const client = new Client({ intents: [] });
    const calls: string[] = [];
    vi.spyOn(client.rest, "post").mockImplementation(async (route) => { calls.push(`POST ${route}`); return undefined; });
    vi.spyOn(client.rest, "patch").mockImplementation(async (route) => { calls.push(`PATCH ${route}`); return rawMessage("400000000000000001", "500000000000000001", "edited"); });
    vi.spyOn(client.rest, "delete").mockImplementation(async (route) => { calls.push(`DELETE ${decodeURIComponent(route)}`); return undefined; });
    const receive = (raw: object) => {
      let got: unknown;
      client.once(Events.InteractionCreate, (interaction) => { watchPrivateReplies(interaction); got = interaction; });
      (client as unknown as { actions: { InteractionCreate: { handle(data: object): void } } }).actions.InteractionCreate.handle(raw);
      return got;
    };
    return { calls, receive };
  }

  it("deletes a private answer with its own token, and a pressed menu with the press's", async () => {
    const { calls, receive } = await bot();
    const command = receive({ ...base("500000000000000001"), type: 2, data: { id: "600000000000000001", name: "raid", type: 1 } }) as import("discord.js").ChatInputCommandInteraction;
    await command.deferReply({ flags: 64 });
    await command.editReply({ content: "Raid" });
    await wait(4 * MINUTE);
    const press = receive({ ...base("500000000000000002"), type: 3, data: { custom_id: "raid:lock", component_type: 2 }, message: rawMessage("400000000000000001", "500000000000000001", "Raid") }) as import("discord.js").ButtonInteraction;
    await press.update({ content: "🔒" });
    await wait(4 * MINUTE);
    expect(calls.filter((call) => call.startsWith("DELETE"))).toEqual([]);
    await wait(2 * MINUTE);
    expect(calls.filter((call) => call.startsWith("DELETE"))).toEqual([`DELETE /webhooks/${APP}/token-500000000000000002/messages/@original`]);
    const before = calls.length;
    await press.editReply({ content: "too late" });
    expect(calls.length).toBe(before);
  });
});
