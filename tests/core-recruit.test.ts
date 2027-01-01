/* eslint-disable @typescript-eslint/no-explicit-any -- small fakes of Discord */
import { describe, expect, it, vi } from "vitest";
import { handleCoreRecruit, recruitId, recruitModal } from "../src/commands/core-recruit.js";
import { isCoreRecruitId } from "../src/commands/officer-panel.js";
import { recruitLootLine } from "../src/services/core-loot.js";
import { defaultDraft, parseRecruitText, recruitText, RECRUIT_FIELD_MAX, RECRUIT_FIELDS } from "../src/services/core-recruit-post.js";

const G = "cmabcdefghijklmnopqrstuvw", C = "cmzyxwvutsrqponmlkjihgfed", CH = "12345678901234567890";
const core = { id: C, name: "Pull Before Ready", schedule: null as string | null, raidSize: 10, lootMode: null as string | null, loot: "💰 **Butin :** Jets MS > OS, +1.", lootRulesNote: null as string | null, applicationChannelId: "77", archivedAt: null as Date | null, recruitPostChannelId: null as string | null, recruitPostMessageId: null as string | null };
const draft = { ...defaultDraft(core, "Quebec Gold", "HORDE", "fr"), schedule: "Mardi 20 h", needs: "1 tank" };
const links = { inviteChannelId: "11", chatChannelId: "22" };

function setup(over: Record<string, unknown> = {}, cores: any[] = [core], kind = "button", officer = true, canSend = true, raids: any[] = []) {
  const send = vi.fn<(payload: any) => Promise<any>>(async () => ({ id: "900", url: "https://discord.test/900" }));
  const settings = { language: "fr", notifyChannelId: "55", inviteChannelId: "11", wowChatChannelId: "22", applicationChannelId: "66", logChannelId: null };
  const db = {
    guild: { findFirst: vi.fn(async () => ({ id: G, name: "Quebec Gold", settings })) },
    raidCore: { findMany: vi.fn(async () => cores), findFirst: vi.fn(async () => cores[0] ?? null), update: vi.fn(async () => ({})) }, raid: { findMany: vi.fn(async () => raids) }, auditLog: { create: vi.fn(async () => ({})) }
  };
  const remove = vi.fn(async () => undefined);
  const channel = { isTextBased: () => true, messages: { delete: remove }, permissionsFor: () => ({ has: () => canSend }), send };
  const interaction: any = {
    customId: recruitId(G), user: { id: "u1" }, member: { permissions: { has: () => officer }, roles: { cache: { some: () => officer } } },
    guild: { id: "d1", members: { me: {} }, channels: { cache: { find: () => undefined }, fetch: vi.fn(async () => channel) } },
    isButton: () => kind === "button", isStringSelectMenu: () => kind === "select", isChannelSelectMenu: () => kind === "channel", isModalSubmit: () => kind === "modal",
    isFromMessage: () => true, message: { id: "800", content: recruitText(core, draft, links, "fr"), components: [{ components: [{ customId: recruitId(G) }] }] },
    fields: { getTextInputValue: (name: keyof typeof draft) => draft[name] },
    reply: vi.fn(async () => undefined), update: vi.fn(async () => undefined), showModal: vi.fn(async () => undefined), deferUpdate: vi.fn(async () => undefined),
    editReply: vi.fn(async () => undefined), followUp: vi.fn(async () => undefined), ...over
  };
  return { interaction, db, send, remove, run: () => handleCoreRecruit(interaction, { db: db as any, faction: async () => "HORDE" }) };
}

describe("core recruiting post text", () => {
  it("reads every part back from the preview, in both languages", () => {
    for (const lang of ["fr", "en"] as const) expect(parseRecruitText(recruitText(core, draft, links, lang), lang)).toEqual(draft);
    expect(parseRecruitText("something else", "fr")).toBeNull();
  });

  it("fits in a Discord message with every part full", () => {
    const full = Object.fromEntries(RECRUIT_FIELDS.map((field) => [field, "x".repeat(RECRUIT_FIELD_MAX[field])])) as typeof draft;
    for (const lang of ["fr", "en"] as const) {
      const text = recruitText({ ...core, name: "n".repeat(80), loot: recruitLootLine({ lootMode: "PRIORITY", lootRulesNote: "l".repeat(400) }, null, lang) }, full, { inviteChannelId: CH, chatChannelId: CH }, lang);
      expect(text.length).toBeLessThanOrEqual(2000);
    }
  });

  it("leaves what the bot does not know for the officer", () => {
    expect(defaultDraft(core, "Quebec Gold", "HORDE", "fr")).toMatchObject({
      schedule: "", needs: "", intro: "Quebec Gold monte son core de raid à 10 sur **WoW Forever** : Horde, en français."
    });
    expect(defaultDraft({ ...core, schedule: "Mardi 20 h" }, "G", null, "fr").schedule).toBe("Mardi 20 h");
  });

  it("keeps ids within Discord's 100 characters", () => {
    const id = recruitId(G, "channel", C, CH);
    expect(id.length).toBeLessThanOrEqual(100);
    expect(isCoreRecruitId(id)).toBe(true);
    expect(isCoreRecruitId(`opanel:${G}:bank`)).toBe(false);
    expect(recruitModal(G, core, draft, "fr").toJSON().components).toHaveLength(5);
  });
});

describe("core recruiting post button", () => {
  it("refuses a member at every step, before any database read", async () => {
    for (const id of [recruitId(G), recruitId(G, "post", C, "55")]) {
      const t = setup({ customId: id }, [core], "button", false);
      await t.run();
      expect(t.db.guild.findFirst).not.toHaveBeenCalled();
      expect(t.send).not.toHaveBeenCalled();
      expect(t.interaction.reply).toHaveBeenCalledTimes(1);
    }
  });

  it("opens the form at once for one core, asks which for several, and says so for none", async () => {
    const one = setup();
    await one.run();
    expect(one.interaction.showModal).toHaveBeenCalledTimes(1);
    const two = setup({}, [core, { ...core, id: "c2", name: "Autre" }]);
    await two.run();
    expect(two.interaction.reply.mock.calls[0][0].components[0].toJSON().components[0].options).toHaveLength(2);
    const none = setup({}, []);
    await none.run();
    expect(none.interaction.reply.mock.calls[0][0].content).toContain("Aucun core");
  });

  it("answers the form with a private preview, leaves the panel alone and posts nothing", async () => {
    const t = setup({ customId: recruitId(G, "form", C) }, [core], "modal");
    await t.run();
    const shown = t.interaction.reply.mock.calls[0][0];
    expect(shown.flags).toBe(64);
    expect(shown.content).toContain("🛡️ **On cherche :** 1 tank");
    expect(shown.embeds[0].toJSON().description).toContain("<#77>");
    expect(t.interaction.update).not.toHaveBeenCalled();
    expect(t.send).not.toHaveBeenCalled();
  });

  it("updates the same preview after Edit and keeps the channel picked", async () => {
    const t = setup({ customId: recruitId(G, "form", C) }, [core], "modal");
    t.interaction.message.components = [{ components: [{ customId: recruitId(G, "post", C, "99") }] }];
    await t.run();
    expect(t.interaction.reply).not.toHaveBeenCalled();
    expect(t.interaction.update.mock.calls[0][0].embeds[0].toJSON().description).toContain("<#99>");
  });

  it("posts the previewed text once with the apply button, without pinging, and logs it", async () => {
    const t = setup({ customId: recruitId(G, "post", C, "55") });
    await t.run();
    const sent = t.send.mock.calls[0]![0];
    expect(sent).toMatchObject({ content: t.interaction.message.content, allowedMentions: { parse: [] }, nonce: "800", enforceNonce: true });
    expect(sent.components[0].toJSON().components[0].custom_id).toBe(`apply-form:roster:${C}`);
    expect(t.db.auditLog.create).toHaveBeenCalledTimes(1);
    // The post is remembered, and the officer gets the button that takes it down.
    expect(t.db.raidCore.update).toHaveBeenCalledWith({ where: { id: C }, data: { recruitPostChannelId: "55", recruitPostMessageId: "900" } });
    expect(t.interaction.editReply.mock.calls[0][0].components[0].toJSON().components.map((b: any) => b.custom_id)).toEqual([recruitId(G, "stop", C)]);
  });

  it("asks what to recruit for when the core has an upcoming raid, and says nothing is posted yet", async () => {
    const t = setup({}, [core], "button", true, true, [{ id: "r1", title: "Blackwing Lair", scheduledAt: new Date("2027-01-10T00:00:00Z"), recruitingAt: null }]);
    await t.run();
    expect(t.interaction.showModal).not.toHaveBeenCalled();
    const shown = t.interaction.reply.mock.calls[0][0];
    expect(shown.content).toContain("Rien n'est encore publié");
    expect(shown.components[1].toJSON().components[0].options[0]).toMatchObject({ label: "Blackwing Lair", value: "r1", description: expect.stringContaining("core seulement") });
    expect(t.send).not.toHaveBeenCalled();
  });

  it("takes the recruiting post down on Stop, also when it was already deleted, and keeps it on record when Discord refuses", async () => {
    const live = { ...core, recruitPostChannelId: "55", recruitPostMessageId: "900" };
    const t = setup({ customId: recruitId(G, "stop", C) }, [live]);
    await t.run();
    expect(t.remove).toHaveBeenCalledWith("900");
    expect(t.db.raidCore.update).toHaveBeenCalledWith({ where: { id: C }, data: { recruitPostChannelId: null, recruitPostMessageId: null } });
    const gone = setup({ customId: recruitId(G, "stop", C) }, [live]);
    gone.remove.mockRejectedValueOnce(Object.assign(new Error("Unknown Message"), { code: 10008 }));
    await gone.run();
    expect(gone.db.raidCore.update).toHaveBeenCalledTimes(1);
    const refused = setup({ customId: recruitId(G, "stop", C) }, [live]);
    refused.remove.mockRejectedValueOnce(Object.assign(new Error("Missing Access"), { code: 50001 }));
    await refused.run();
    expect(refused.db.raidCore.update).not.toHaveBeenCalled();
    expect(refused.interaction.followUp).toHaveBeenCalledTimes(1);
  });

  it("posts nothing for an archived core or a channel it cannot write in, and keeps the preview", async () => {
    const archived = setup({ customId: recruitId(G, "post", C, "55") }, [{ ...core, archivedAt: new Date() }]);
    await archived.run();
    expect(archived.send).not.toHaveBeenCalled();
    const closed = setup({ customId: recruitId(G, "post", C, "55") }, [core], "button", true, false);
    await closed.run();
    expect(closed.send).not.toHaveBeenCalled();
    expect(closed.interaction.followUp).toHaveBeenCalledTimes(1);
    expect(closed.interaction.editReply).not.toHaveBeenCalled();
  });
});
