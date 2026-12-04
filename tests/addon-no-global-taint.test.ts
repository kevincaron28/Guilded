import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Assigning one of Blizzard's own globals from addon code taints it, even when the value does not change
// (`SlashCmdList = SlashCmdList or {}`). On 8 November 2026 that line in GuildedDungeons made every /ginvite
// fail with "GuildedDungeons has been blocked from an action only available to the Blizzard UI".
// Adding our own key (SlashCmdList["GUILDED"] = ...) is fine; replacing the table is not.
const PROTECTED = ["SlashCmdList", "hash_SlashCmdList", "ChatFrame_OpenChat", "ChatEdit_SendText", "ChatEdit_ParseText", "GuildInvite", "StaticPopupDialogs", "UIParent", "GameTooltip"];

// Lua comments removed without cutting inside string literals ("--" in a quoted string is text, not a comment).
function stripComments(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === "-" && text[i + 1] === "-") {
      const long = /^--\[(=*)\[/.exec(text.slice(i, i + 40));
      if (long) {
        const end = text.indexOf("]" + (long[1] ?? "") + "]", i);
        i = end === -1 ? text.length : end + (long[1] ?? "").length + 2;
      } else {
        while (i < text.length && text[i] !== "\n") i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function luaFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return luaFiles(path);
    return name.endsWith(".lua") ? [path] : [];
  });
}

describe("addons never replace Blizzard globals (taint)", () => {
  const files = [...luaFiles("addon/Guilded"), ...luaFiles("addon/GuildedDungeons"), ...luaFiles("addon/GuildedDuels")];
  it("finds the addon sources", () => expect(files.length).toBeGreaterThan(10));
  it.each(PROTECTED)("no file assigns %s itself", (name) => {
    const assignment = new RegExp(`^\\s*(?:_G\\.)?${name}\\s*=(?!=)`, "m");
    const offenders = files.filter((file) => assignment.test(stripComments(readFileSync(file, "utf8"))));
    expect(offenders).toEqual([]);
  });
});

// 9 November 2026: "Guilded tried to call Button:SetPassThroughButtons()" after duels. The world map's own
// pins call it, and the game blocks it in combat once the map's code ran tainted. Addon code must never open
// the world map, hook its methods, add a data provider or parent frames to its canvas
// (Modules/GuildMap.lua draws on its own overlay instead).
describe("addons never run or hook the world map (taint)", () => {
  const files = [...luaFiles("addon/Guilded"), ...luaFiles("addon/GuildedDungeons"), ...luaFiles("addon/GuildedDuels")];
  const banned: Array<[string, RegExp]> = [
    ["opens the world map", /\b(?:ToggleWorldMap|OpenWorldMap)\s*\(|ShowUIPanel\s*\(\s*WorldMapFrame/],
    ["hooks WorldMapFrame", /hooksecurefunc\s*\(\s*WorldMapFrame|WorldMapFrame\s*:\s*HookScript/],
    ["adds a map data provider", /:\s*AddDataProvider\s*\(/],
    ["parents a frame to the map canvas", /CreateFrame\s*\([^)]*ScrollContainer\.Child/]
  ];
  it.each(banned)("no file %s", (_label, pattern) => {
    const offenders = files.filter((file) => pattern.test(stripComments(readFileSync(file, "utf8"))));
    expect(offenders).toEqual([]);
  });
});

// 9 November 2026: a plain /reload showed "Guilded has been blocked from an action only available to the Blizzard
// UI" (ADDON_ACTION_FORBIDDEN, "Guilded tried to call UNKNOWN()"). The Guilded chat tab reopened its chat window
// at login with FCF_OpenNewWindow; run from addon code, the chat windows' shared state is left tainted and the
// next slash command typed in the chat box runs tainted, so the (protected) reload was refused.
// Protected and chat-window functions: some are never called from addon code, the rest only from the files listed,
// where a button click (or a command the officer typed) runs them. A new caller must be added here on purpose.
describe("protected calls only where the player's click runs them (taint)", () => {
  const files = [...luaFiles("addon/Guilded"), ...luaFiles("addon/GuildedDungeons"), ...luaFiles("addon/GuildedDuels")];
  const source = (file: string) => stripComments(readFileSync(file, "utf8"));
  const rel = (file: string) => file.split("\\").join("/");
  const never: Array<[string, RegExp]> = [
    ["opens, closes or docks chat windows", /\bFCF_(?:OpenNewWindow|Close|DockFrame|UnDockFrame|SelectDockFrame|SetWindowName|ResetChatWindows)\b/],
    ["activates a chat box", /\bChatEdit_(?:ActivateChat|DeactivateChat|SetLastActiveWindow)\b/],
    // 13 November 2026: setting a chat window's groups, size, colour or lock from addon code writes into Blizzard's chat frames
    // (the same class of taint as FCF_OpenNewWindow). Guilded only reads window names and adds its own lines.
    ["changes a chat window's groups, size, colour, lock or channels", /\b(?:ChatFrame_(?:AddMessageGroup|RemoveMessageGroup|AddChannel|RemoveChannel|AddSingleMessageType|RemoveSingleMessageType|ReceiveAllPrivateMessages|ResetAllMessageTypes)|FCF_(?:SetChatWindowFontSize|SetWindowColor|SetWindowAlpha|SetLocked|SetUninteractable|SetTabPosition|SavePositionAndDimensions|ResetAllWindows|ToggleLock|SetWindowName|SetShown)|SetChatWindow(?:Size|Shown|Name|Locked)|ChatFrame_RemoveAllMessageGroups|ChatFrame_RemoveAllChannels|ToggleChatColorNamesByClassGroup|ChangeChatColor)\b/],
    ["reloads the UI itself (only the secure /reload macro button may)", /\bReloadUI\s*\(|\bC_UI\.Reload\b/],
    ["sets the guild message of the day", /\b(?:GuildSetMOTD|C_GuildInfo\.SetMOTD)\b/],
    ["runs macro text from addon code", /\bRunMacroText\b/]
    // (The guild invite API is under "allowed" below: only util.guildInvite, inside the Invite button's own click.)
  ];
  it.each(never)("no file %s", (_label, pattern) => {
    expect(files.filter((file) => pattern.test(source(file))).map(rel)).toEqual([]);
  });

  const allowed: Array<[string, RegExp, string[]]> = [
    // Party invites: the Invite buttons (call for help, layer invite) show the /invite line in the copy box (ns.util.inviteButton).
    // (9.4) A PARTY invite is not protected (AutoLayer and ForeverLayers call it from events; Guilded's refusals were the
    // guild invite, macro buttons and addon-written chat lines). Only util.partyInvite calls it: out of combat, alone or as
    // leader, inside ns.guardedCall, and never again on a client build that refused it once. Guild invites stay copy-box.
    ["party invites", /\bInviteUnit\b/, ["addon/Guilded/Util.lua", "addon/GuildedDuels/Shared/Util.lua", "addon/GuildedDungeons/Shared/Util.lua"]],
    // (9.5.2) On 9 Nov 2026 and again on 23 Nov 2026 (owner test of 9.5.1, from the click of a plain button) WoW Forever
    // refused the guild invite API. util.guildInvite therefore skips it on Forever unless inviteDirect.guildTry is set by hand;
    // the copy box is the default. The API stays confined to Util.lua for clients that may take it.
    ["guild invites", /\b(?:C_GuildInfo\.Invite|GuildInvite)\b/, ["addon/Guilded/Util.lua", "addon/GuildedDuels/Shared/Util.lua", "addon/GuildedDungeons/Shared/Util.lua"]],
    ["guild rank, kick and note changes", /\b(?:GuildPromote|GuildDemote|GuildUninvite|GuildRosterSetPublicNote|GuildRosterSetOfficerNote|SetGuildMemberRank|SetGuildRankOrder|RemoveFromGuild)\b/, [
      "addon/Guilded/Modules/RosterTools.lua"   // roster admin, confirmed per click; refusals remembered per build
    ]],
    ["opening the chat box", /\bChatFrame_(?:SendTell|OpenChat|ReplyTell)\b/, []]  // no file opens the chat box: whispers show a /w line in the copy box
  ];
  it.each(allowed)("%s only from the click-driven files", (_label, pattern, files_) => {
    expect(files.filter((file) => pattern.test(source(file))).map(rel).sort()).toEqual([...files_].sort());
  });

  it("every guild or party Invite button is a plain button from ns.util.inviteButton that shows the line in the copy box", () => {
    const buttons: Array<[string, string]> = [
      ["addon/Guilded/Modules/InviteQueue.lua", '"guild"'],
      ["addon/Guilded/Modules/CallForHelp.lua", '"party"'],
      ["addon/Guilded/Modules/LayerInvite.lua", '"party"']
    ];
    for (const [file, kind] of buttons) {
      expect(source(file), file).toContain("ns.util.inviteButton(");
      expect(source(file), file).toContain(kind);
    }
    // SyncNow.lua legitimately keeps a secure /reload macro button, so the checks are scoped to Util.lua's inviteButton.
    const util = source("addon/Guilded/Util.lua");
    expect(util).toContain('"/ginvite "');
    expect(util).toContain('"/invite "');
    expect(util).not.toContain("openChatLine");
    const start = util.indexOf("function util.inviteButton(");
    expect(start).toBeGreaterThan(-1);
    const end = util.slice(start).search(/\r?\nend\r?\n/);
    expect(end).toBeGreaterThan(-1);
    const invite = util.slice(start, start + end);
    expect(invite).toContain('"UIPanelButtonTemplate"');
    expect(invite).toContain("ns.showCopyText");
    expect(invite).not.toContain("OpenChat");
    expect(invite).not.toContain("SecureActionButtonTemplate");
    expect(invite).not.toContain('SetAttribute("macrotext"');
    expect(invite).not.toContain('SetAttribute("type"');
    expect(util).not.toMatch(/SetAttribute\("macrotext"/);
  });

  it("the auto-invite whisper handler hands out /ginvite instead of inviting", () => {
    const text = source("addon/Guilded/Modules/AutoInvite.lua");
    expect(text).not.toMatch(/\b(?:C_GuildInfo\.Invite|GuildInvite)\b/);
    expect(text).toContain("/ginvite");
  });
});

// 13 November 2026 (9.2.0): "Guilded tried to call UNKNOWN() (after UNIT_INVENTORY_CHANGED)" with nothing protected
// on the inventory path (it only reads). The item and unit tooltip post-calls run inside the game's own tooltip
// code, so they are the way Guilded can leave a game routine tainted. They must stay small: skip combat, and the
// decorators only act on the main tooltips (never on the comparison tooltips filled while gear is swapped).
describe("tooltip post-calls stay out of the game's way (taint)", () => {
  const source = (file: string) => stripComments(readFileSync(file, "utf8"));
  it.each(["addon/Guilded/Modules/Tooltip.lua", "addon/Guilded/Modules/Scores.lua"])("%s skips combat and non-main tooltips", (file) => {
    const text = source(file);
    expect(text).toMatch(/ns\.util\.inCombat\(\)/);
    expect(text).toMatch(/tooltip ~= GameTooltip/);
  });
  it("the inventory path only reads (no protected or tooltip call)", () => {
    const core = source("addon/Guilded/Core.lua");
    const start = core.indexOf("inspectReadiness = function(");
    const end = core.indexOf("local function canonicalKey", start);
    expect(start).toBeGreaterThan(-1);
    const body = core.slice(start, end);
    expect(body).not.toMatch(/\b(?:EquipItemByName|UseInventoryItem|PickupInventoryItem|SocketInventoryItem|NotifyInspect|SetCVar|RepairAllItems)\b|SetInventoryItem\s*\(|C_TooltipInfo/);
  });
});

// 13 November 2026 (9.3.0): the game's tooltips run code the game owns (equipment comparison, the data processor).
// Guilded never drives them: no refresh, no filling from a link, an inventory slot, a bag slot or a unit, on the game's
// tooltips or the comparison ones. Showing a tooltip over Guilded's own buttons (SetOwner/AddLine/Show on hover) is fine,
// but the code that decorates the game's tooltips (item tooltips, unit tooltips, the guild roster rows) only adds lines
// inside the game's own post-call or uses a tooltip frame Guilded owns.
describe("addons do not drive the game's tooltips (taint)", () => {
  const files = [...luaFiles("addon/Guilded"), ...luaFiles("addon/GuildedDungeons"), ...luaFiles("addon/GuildedDuels")];
  const source = (file: string) => stripComments(readFileSync(file, "utf8"));
  const gameTips = "(?:GameTooltip|ItemRefTooltip|ShoppingTooltip[12]|ItemRefShoppingTooltip[12])";
  it("no file refreshes or fills a game tooltip (RefreshData, SetHyperlink, SetInventoryItem, SetBagItem, SetUnit...)", () => {
    const drive = new RegExp(String.raw`\b${gameTips}\s*[:.]\s*(?:RefreshData|SetHyperlink|SetInventoryItem|SetBagItem|SetUnit|SetItemByID|SetSpellByID)\b`);
    expect(files.filter((file) => drive.test(source(file))).map((f) => f.split("\\").join("/"))).toEqual([]);
  });
  it("the Addon Compartment callbacks use a tooltip of Guilded's own, never the game's", () => {
    const text = stripComments(readFileSync("addon/Guilded/Modules/Minimap.lua", "utf8"));
    const start = text.indexOf("function Guilded_OnAddonCompartmentEnter");
    const leave = text.indexOf("function Guilded_OnAddonCompartmentLeave");
    expect(start).toBeGreaterThan(-1);
    expect(leave).toBeGreaterThan(start);
    const block = text.slice(start, text.indexOf("\nend", leave) + 4);
    expect(block).not.toMatch(/\bGameTooltip\b/);
    expect(block).toContain("compartmentTooltip()");
  });
  it("the comment stripper keeps text after -- inside a string literal", () => {
    expect(stripComments('local s = "a -- b" -- gone\nx = 1')).toBe('local s = "a -- b" \nx = 1');
    expect(stripComments("y = 2 --[[ long\ncomment ]] z = 3")).toBe("y = 2  z = 3");
  });
  it("the decorators never show, hide, own or refresh the game's tooltip and keep their state Guilded-side", () => {
    const own = new RegExp(String.raw`\b${gameTips}\s*[:.]\s*(?:SetOwner|Show|Hide|ClearLines|SetPoint)\b`);
    for (const file of ["addon/Guilded/Modules/Tooltip.lua", "addon/Guilded/Modules/Scores.lua", "addon/Guilded/Modules/RosterProfessions.lua"]) {
      const text = source(file);
      expect(own.test(text), file).toBe(false);
      expect(text, file).not.toMatch(/\btooltip\s*:\s*(?:RefreshData|SetHyperlink|Show|Hide|SetOwner)\b/);
      expect(text, file).not.toMatch(/\btooltip\.guilded\w+\s*=/);
      expect(text, file).not.toContain("MODIFIER_STATE_CHANGED");
    }
  });
});
