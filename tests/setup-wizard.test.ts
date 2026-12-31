import { beforeAll, describe, expect, it, vi } from "vitest";
import { PermissionFlagsBits } from "discord.js";
import { frenchTypography as fr } from "../src/fr-typography.js";
import { guildService, requireGuildContext } from "../src/commands/context.js";

const settings = {
  notifyChannelId: "c1", raidSignupChannelId: null, logChannelId: null, welcomeChannelId: null,
  applicantRoleId: null, memberRoleId: null, attendanceDkp: 10, lateAttendanceDkp: 5, bossKillDkp: 5,
  epCompletionBonus: 0, baseGp: 0, epgpDecayPercent: 0.1, raidReminderMinutes: 60, weeklyReportEnabled: false,
  timezone: "America/Toronto", language: "en", welcomeDelivery: "DM", welcomeRoleIds: ["r1"], welcomeRolePrompt: null,
  rulesGate: false, rulesChannelId: null as string | null,
  publicDungeonRuns: false, publicDungeonRunsSince: null as Date | null
};
vi.mock("../src/commands/context.js", () => ({
  guildService: { getSettings: vi.fn(async () => settings), updateSettings: vi.fn() },
  requireGuildContext: vi.fn()
}));
vi.mock("../src/database.js", () => ({ prisma: { character: { count: vi.fn(async () => 0) }, companionCredential: { count: vi.fn(async () => 0) }, guild: { findUnique: vi.fn(async () => null) } } }));

const plain = { managed: false, permissions: { bitfield: 0n }, comparePositionTo: () => -1 };
const roles = [{ id: "r1", name: "Officer", ...plain }, { id: "r2", name: "Member", ...plain }];
const rolesCache = {
  some: (fn: (r: unknown) => boolean) => roles.some(fn),
  map: (fn: (r: { name: string }) => string) => roles.map(fn),
  filter: (fn: (r: unknown) => boolean) => roles.filter(fn),
  find: (fn: (r: unknown) => boolean) => roles.find(fn),
  get: (id: string) => roles.find((r) => r.id === id)
};
const guild = {
  roles: { fetch: vi.fn(), cache: rolesCache, everyone: { id: "everyone" } },
  channels: { fetch: vi.fn(async () => ({ name: "announcements", permissionsFor: () => ({ has: () => true }) })) },
  members: { me: { id: "bot", permissions: { has: () => true }, roles: { highest: { comparePositionTo: () => 1 } } } }
};

// Loading the command module (discord.js builders) can take a few seconds
// on a busy machine; do it once, with room, so no single test times out.
let renderStep: typeof import("../src/commands/setup.js").renderStep;
let executeSetup: typeof import("../src/commands/setup.js").executeSetup;
beforeAll(async () => {
  ({ renderStep, executeSetup } = await import("../src/commands/setup.js"));
}, 120_000);

describe("setup wizard screens", () => {
  it("offers BG only as an optional action and keeps component rows within Discord limits", async () => {
    for (const language of ["en", "fr"]) {
      settings.language = language;
      const summary = await renderStep(8, guild as never, "g1", "");
      expect(summary.components.length).toBeLessThanOrEqual(5);
      expect(summary.components.flatMap(r => r.toJSON().components).some(c => "custom_id" in c && c.custom_id === "setup:bg-open")).toBe(true);
      const optional = await renderStep(9, guild as never, "g1", "");
      expect(optional.components).toHaveLength(5);
      expect(optional.components.flatMap(r => r.toJSON().components).filter(c => "custom_id" in c && c.custom_id.startsWith("setup:bg-select-"))).toHaveLength(4);
      for (const row of [...summary.components, ...optional.components]) expect(row.components.length).toBeLessThanOrEqual(5);
    }
    settings.language = "en";
  });
  it("shows the public audience and cutoff on the welcome screen and checklist in both languages, with no off button", async () => {
    settings.publicDungeonRuns = true;
    settings.publicDungeonRunsSince = new Date("2026-11-10T12:00:00Z");
    try {
      for (const language of ["en", "fr"]) {
        settings.language = language;
        for (const step of [0, 8]) {
          const screen = await renderStep(step, guild as never, "g1", "");
          const description = screen.embeds[0]!.toJSON().description!;
          expect(description).toContain("https://guildedwow.com/leaderboards/");
          expect(description).toContain("<t:1794312000:f>");
          expect(description).toContain(language === "fr" ? "hors guilde" : "non-guild players");
          expect(description).toContain(language === "fr" ? "anciens imports restent privés" : "older imports stay private");
          expect(screen.components.flatMap(row => row.toJSON().components).find(c => "custom_id" in c && c.custom_id === "setup:public-sharing-off")).toBeUndefined();
        }
      }
    } finally {
      settings.language = "en";
      settings.publicDungeonRuns = false;
      settings.publicDungeonRunsSince = null;
    }
  });

  it("saves the member role picked in the step 6 select and acknowledges the click at once", async () => {
    const listeners = new Map<string, (...args: never[]) => void>();
    const collector = { on: (event: string, handler: (...args: never[]) => void) => listeners.set(event, handler) };
    vi.mocked(requireGuildContext).mockResolvedValue({ guildId: "g1", memberId: "m1" } as never);
    vi.mocked(guildService.updateSettings).mockResolvedValue(settings as never);
    const editReply = vi.fn<(payload: { embeds: { data: { description: string } }[] }) => Promise<void>>(async () => undefined);
    const deferUpdate = vi.fn(async () => undefined);
    try {
      await executeSetup({ guild, guildId: "discord", user: { id: "owner" }, member: { permissions: { has: () => true } },
        options: { getBoolean: () => false }, deferReply: vi.fn(), editReply,
        fetchReply: async () => ({ createMessageComponentCollector: () => collector }) } as never);
      listeners.get("collect")!({ customId: "setup:role-member", user: { id: "owner" }, values: ["r2"], deferUpdate,
        isChannelSelectMenu: () => false, isRoleSelectMenu: () => true, isStringSelectMenu: () => false } as never);
      expect(deferUpdate).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => expect(editReply).toHaveBeenCalledTimes(2));
      expect(guildService.updateSettings).toHaveBeenCalledWith("g1", { memberRoleId: "r2" });
    } finally {
      vi.mocked(guildService.updateSettings).mockReset();
      vi.mocked(requireGuildContext).mockReset();
    }
  });
  it("every step builds a payload Discord will accept", async () => {
    for (let step = 0; step <= 8; step++) {
      const screen = await renderStep(step, guild as never, "g1", step === 2 ? "Saved <#c1>." : "");
      expect(screen.components.length).toBeLessThanOrEqual(5);
      const ids = new Set<string>();
      for (const row of screen.components) {
        const json = row.toJSON();
        expect(json.components.length).toBeGreaterThan(0);
        expect(json.components.length).toBeLessThanOrEqual(5);
        for (const component of json.components) {
          const id = (component as { custom_id?: string }).custom_id ?? "";
          expect(id.length).toBeLessThanOrEqual(100);
          expect(ids.has(id)).toBe(false);
          ids.add(id);
        }
      }
      const embed = screen.embeds[0]!.toJSON();
      expect((embed.description ?? "").length).toBeLessThanOrEqual(4096);
      expect(embed.title).toContain("Guilded setup");
    }
  });

  it("step 1 offers to create exactly the missing required roles", async () => {
    const screen = await renderStep(1, guild as never, "g1", "");
    const labels = screen.components.flatMap((row) => row.toJSON().components.map((c) => (c as { label?: string }).label));
    expect(labels).toContain("Create missing roles (3)");
  });

  it("the checklist step lists what's missing with a fix", async () => {
    const text = (await renderStep(8, guild as never, "g1", "")).embeds[0]!.toJSON().description ?? "";
    expect(text).toContain("❌ Raid signups channel");
    expect(text).toContain("Press \"Create missing channels\" on this checklist");
    expect(text).toContain("✅ Announcements channel (#announcements)");
  });

  it("the checklist step offers to create every missing channel and role in one click", async () => {
    const screen = await renderStep(8, guild as never, "g1", "");
    const labels = screen.components.flatMap((row) => row.toJSON().components.map((c) => (c as { label?: string }).label));
    expect(labels).toContain("Create missing channels (15)");
    expect(labels).toContain("Create missing roles (3)");
  });

  it("offers to post or repair the dungeon signup guide on the dungeon channels step", async () => {
    const screen = await renderStep(4, guild as never, "g1", "");
    const labels = screen.components.flatMap((row) => row.toJSON().components.map((c) => (c as { label?: string }).label));
    expect(labels).toContain("Post/repair signup guide");
  });

  it("explains that WoW setup is for WoW players and that the Windows app is optional", async () => {
    const embed = (await renderStep(8, guild as never, "g1", "")).embeds[0]!.data;
    // The next steps have their own field, so a long checklist never cuts them off.
    const text = embed.fields?.find((field) => field.name === "Next steps")?.value ?? "";
    expect(embed.description).not.toContain("Next steps");
    expect(text).toContain("WoW linking is only for WoW players");
    expect(text).toContain("Character linking and the companion are optional");
  });

  it("explains the actual applicant-role timing when rules are required", async () => {
    settings.rulesGate = true;
    settings.rulesChannelId = "rules";
    try {
      const text = (await renderStep(6, guild as never, "g1", "")).embeds[0]!.data.description!;
      expect(text).toContain("given after accepting the rules");
      expect(text).not.toContain("given automatically when someone joins");
      settings.language = "fr";
      const french = (await renderStep(6, guild as never, "g1", "")).embeds[0]!.data.description!;
      expect(french).toContain("après l'acceptation des règles");
    } finally {
      settings.rulesGate = false;
      settings.rulesChannelId = null;
      settings.language = "en";
    }
  });
});

describe("setup wizard in French", () => {
  it("every step is French, within Discord's limits, and the language picker is on the first screen", async () => {
    settings.language = "fr";
    try {
      for (let step = 0; step <= 8; step++) {
        const screen = await renderStep(step, guild as never, "g1", "");
        const embed = screen.embeds[0]!.toJSON();
        expect((embed.description ?? "").length).toBeLessThanOrEqual(4096);
        expect(embed.title).toContain("Configuration de Guilded");
        for (const row of screen.components) {
          for (const component of row.toJSON().components) {
            const c = component as { label?: string; placeholder?: string; options?: { label: string }[] };
            expect((c.label ?? "").length).toBeLessThanOrEqual(80);
            expect((c.placeholder ?? "").length).toBeLessThanOrEqual(150);
            for (const option of c.options ?? []) expect(option.label.length).toBeLessThanOrEqual(100);
          }
        }
      }
      const first = await renderStep(0, guild as never, "g1", "");
      const labels = first.components.flatMap((row) => row.toJSON().components.map((c) => (c as { label?: string }).label));
      expect(labels).toEqual(expect.arrayContaining(["English", "Français", "⚡ Tout configurer pour moi", "Étape par étape ▶"]));
      const roles = (await renderStep(1, guild as never, "g1", "")).embeds[0]!.toJSON().description ?? "";
      expect(roles).toContain("Maître de guilde");
      expect(roles).toContain("(facultatif)");
      const checklist = (await renderStep(8, guild as never, "g1", "")).embeds[0]!.toJSON().description ?? "";
      expect(checklist).toContain("❌ Salon des inscriptions aux raids");
      expect(checklist).toContain(fr("Appuie sur « Créer les salons manquants »"));
    } finally {
      settings.language = "en";
    }
  });

  it("step 7 shows linking by full name, on unless an officer switched it off", async () => {
    const labels = async () => (await renderStep(7, guild as never, "g1", "")).components.flatMap((row) => row.toJSON().components.map((c) => (c as { label?: string }).label));
    settings.language = "en";
    expect(await labels()).toContain("Link by full name: on");
    Object.assign(settings, { nameLinkEnabled: false });
    try { expect(await labels()).toContain("Link by full name: off"); }
    finally { Object.assign(settings, { nameLinkEnabled: true }); }
  });

  it("in English the first screen also offers the language buttons", async () => {
    const first = await renderStep(0, guild as never, "g1", "");
    const labels = first.components.flatMap((row) => row.toJSON().components.map((c) => (c as { label?: string }).label));
    expect(labels).toEqual(expect.arrayContaining(["English", "Français", "⚡ Set it all up for me", "Step by step ▶"]));
  });
});

// 4 December 2026 polish: a progress line on every screen, a warning when the bot lacks permissions,
// a "you're ready" summary and Discord errors in plain words.
describe("setup wizard progress and permissions", () => {
  it("shows how many required items are done under every step", async () => {
    settings.language = "en";
    for (const step of [0, 1, 2, 5, 7]) {
      const footer = (await renderStep(step, guild as never, "g1", "")).embeds[0]!.data.footer?.text ?? "";
      // The mock has the Officer role only and one core channel (announcements): 1 of 4.
      expect(footer).toBe("▰▱▱▱ 1 of 4 required items done.");
    }
    const summary = (await renderStep(8, guild as never, "g1", "")).embeds[0]!.data;
    expect(summary.footer?.text).toMatch(/required items done\.$/);
    expect(summary.description).toMatch(/\*\*Almost there\*\*: \d+ required item\(s\) left/);
  });

  it("warns on the first screen and the checklist when the bot's role lacks Manage Roles / Manage Channels", async () => {
    settings.language = "en";
    const limited = { ...guild, members: { me: { ...guild.members.me, permissions: { has: (flag: bigint) => flag !== PermissionFlagsBits.ManageRoles && flag !== PermissionFlagsBits.ManageChannels && flag !== PermissionFlagsBits.Administrator } } } };
    for (const step of [0, 8]) {
      const text = (await renderStep(step, limited as never, "g1", "")).embeds[0]!.data.description!;
      expect(text).toContain("⚠️ **I'm missing Manage Roles, Manage Channels.**");
    }
    expect((await renderStep(0, guild as never, "g1", "")).embeds[0]!.data.description).not.toContain("I'm missing");
  });
});

// 17 December 2026: after "⚡ Set it all up for me" on two new servers the private reply stayed on
// "⏳ Working on it" for good. The final screen (French checklist cut at 4000 + next steps + a 1000-character
// quick setup note) went over Discord's 6000-character embed limit, and every failure of the last edit was swallowed.
describe("setup wizard final screen", () => {
  it("keeps the checklist with a long quick setup note within Discord's 6000-character embed limit", async () => {
    const { embedTextLength, EMBED_TOTAL_LIMIT } = await import("../src/commands/setup.js");
    const extraRoles = ["Guild Master", "Raid Leader", "DKP Officer"].map((name, index) => ({ id: `rr${index}`, name, ...plain }));
    roles.push(...extraRoles);
    const saved = { raidSignupChannelId: settings.raidSignupChannelId, logChannelId: settings.logChannelId };
    Object.assign(settings, { raidSignupChannelId: "c2", logChannelId: "c3" });
    try {
      for (const language of ["fr", "en"]) {
        settings.language = language;
        const screen = await renderStep(8, guild as never, "g1", `Rôles créés.\n${"<#1583140438846734376> ".repeat(60)}`);
        const embed = screen.embeds[0]!;
        expect(embedTextLength(embed)).toBeLessThanOrEqual(EMBED_TOTAL_LIMIT);
        // The note and the next steps are whole; the checklist is what gives way.
        expect(embed.data.fields?.find((field) => field.name === (language === "fr" ? "Dernière action" : "Last action"))?.value).toMatch(/^Rôles créés\./);
        expect(embed.data.fields?.length).toBe(2);
      }
    } finally {
      settings.language = "en";
      Object.assign(settings, saved);
      roles.splice(roles.length - extraRoles.length, extraRoles.length);
    }
  });

  it("shows the result through the click when the /setup reply can no longer be edited, and says why in the log", async () => {
    const listeners = new Map<string, (...args: never[]) => void>();
    const collector = { on: (event: string, handler: (...args: never[]) => void) => listeners.set(event, handler) };
    vi.mocked(requireGuildContext).mockResolvedValue({ guildId: "g1", memberId: "m1" } as never);
    const expired = Object.assign(new Error("Invalid Webhook Token"), { code: 50027 });
    // The first screen is drawn; every later edit of the /setup reply is refused (its 15 minutes ran out).
    const editReply = vi.fn(async () => undefined).mockResolvedValueOnce(undefined).mockRejectedValue(expired);
    const clickEdit = vi.fn<(payload: { embeds: { data: { title?: string } }[] }) => Promise<void>>(async () => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await executeSetup({ guild, guildId: "discord", user: { id: "owner" }, member: { permissions: { has: () => true } },
        options: { getBoolean: () => false }, deferReply: vi.fn(), editReply,
        fetchReply: async () => ({ id: "m-final", createMessageComponentCollector: () => collector }) } as never);
      listeners.get("collect")!({ customId: "setup:jump-summary", user: { id: "owner" }, deferUpdate: vi.fn(async () => undefined), editReply: clickEdit,
        isChannelSelectMenu: () => false, isRoleSelectMenu: () => false, isStringSelectMenu: () => false } as never);
      await vi.waitFor(() => expect(clickEdit).toHaveBeenCalledTimes(1));
      expect(clickEdit.mock.calls[0]![0].embeds[0]!.data.title).toContain("All done");
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("Invalid Webhook Token (code 50027)"));
    } finally {
      warn.mockRestore();
      vi.mocked(requireGuildContext).mockReset();
    }
  });

  it("falls back to a short text reply when Discord refuses every full screen", async () => {
    const listeners = new Map<string, (...args: never[]) => void>();
    const collector = { on: (event: string, handler: (...args: never[]) => void) => listeners.set(event, handler) };
    vi.mocked(requireGuildContext).mockResolvedValue({ guildId: "g1", memberId: "m1" } as never);
    const tooBig = Object.assign(new Error("Invalid Form Body\nembeds[0][BASE_TYPE_MAX_LENGTH]: Embed size exceeds maximum size of 6000"), { code: 50035 });
    const editReply = vi.fn(async (payload: { content?: string; embeds?: unknown[] }) => {
      if (payload.embeds?.length && editReply.mock.calls.length > 1) throw tooBig;
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await executeSetup({ guild, guildId: "discord", user: { id: "owner" }, member: { permissions: { has: () => true } },
        options: { getBoolean: () => false }, deferReply: vi.fn(), editReply,
        fetchReply: async () => ({ id: "m-short", createMessageComponentCollector: () => collector }) } as never);
      listeners.get("collect")!({ customId: "setup:jump-summary", user: { id: "owner" }, deferUpdate: vi.fn(async () => undefined), editReply: vi.fn(async () => { throw tooBig; }),
        isChannelSelectMenu: () => false, isRoleSelectMenu: () => false, isStringSelectMenu: () => false } as never);
      await vi.waitFor(() => expect(editReply.mock.calls.some(([payload]) => typeof payload.content === "string")).toBe(true));
      const short = editReply.mock.calls.map(([payload]) => payload).find((payload) => typeof payload.content === "string")!;
      expect(short.content).toContain("/setup start status:true");
      expect(short.content!.length).toBeLessThanOrEqual(2000);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("Embed size exceeds maximum size of 6000"));
    } finally {
      warn.mockRestore();
      vi.mocked(requireGuildContext).mockReset();
    }
  });
});
