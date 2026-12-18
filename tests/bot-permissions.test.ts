import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BOT_INVITE_PERMISSIONS, BOT_PERMISSION_NAMES, missingBotPermissions } from "../src/services/bot-permissions.js";

// One list of the bot's permissions (18 Dec 2026): every "Add to Discord" link asks for all of them, events included.

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".md") ? [path] : [];
  });
}

describe("the bot's permissions", () => {
  it("asks for Create Events and Manage Events, voice and moderation in the invite link", () => {
    const granted = new PermissionsBitField(BOT_INVITE_PERMISSIONS);
    for (const flag of ["CreateEvents", "ManageEvents", "Speak", "Connect", "MoveMembers", "ModerateMembers", "ManageNicknames"] as const) expect(granted.has(PermissionFlagsBits[flag])).toBe(true);
    expect(granted.has(PermissionFlagsBits.Administrator)).toBe(false);
    expect(BOT_INVITE_PERMISSIONS).toBe(2270826941508694n);
    expect(new Set(BOT_PERMISSION_NAMES).size).toBe(BOT_PERMISSION_NAMES.length);
  });

  it("uses the same permissions in every Add to Discord link on the website and in the docs", () => {
    const links = [...files("site/pages"), ...files("docs").filter((path) => !path.includes("security"))]
      .flatMap((path) => [...readFileSync(path, "utf8").matchAll(/discord\.com\/oauth2\/authorize\?[^"\s)]*?permissions=(\d+)/g)].map((match) => ({ path, value: match[1] })));
    expect(links.length).toBeGreaterThanOrEqual(13);
    expect(links.filter((link) => link.value !== BOT_INVITE_PERMISSIONS.toString())).toEqual([]);
  });

  it("names what the bot's role lacks, and nothing with Administrator", () => {
    const guild = (granted: bigint[]) => ({ members: { me: { permissions: { has: (flag: bigint) => granted.includes(flag) } } } });
    const all = BOT_PERMISSION_NAMES.map((name) => PermissionFlagsBits[name]);
    expect(missingBotPermissions(guild(all.filter((flag) => flag !== PermissionFlagsBits.CreateEvents)) as never, "en")).toEqual(["Create Events"]);
    expect(missingBotPermissions(guild(all.filter((flag) => flag !== PermissionFlagsBits.ManageEvents)) as never, "fr")).toEqual(["Gérer les événements"]);
    expect(missingBotPermissions(guild([PermissionFlagsBits.Administrator]) as never, "en")).toEqual([]);
  });
});
