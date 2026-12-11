// One-off (11 December 2026, owner): Québec Gold had "Rules required" on since 10 December, so people who joined and never
// pressed Accept on the rules got no applicant role (Recrue). The owner chose "role on join" again: this turns the gate off
// (the same switch as /setup -> welcome -> "Rules required") and gives the applicant role to everyone who is missing it.
// Nobody is pinged and no second bot is started: Discord is read and written through the REST API only.
//   npx tsx scripts/give-missing-applicant-role.ts --guild "quebec"            dry run: the gate state and who would get the role
//   npx tsx scripts/give-missing-applicant-role.ts --guild "quebec" --apply    turns the gate off and adds the role
//   --since 2026-12-10T16:00:00Z   only members who joined on or after this time (default: the gate's start, 10 Dec 16:00 UTC)
// Skips bots and anyone who already holds the applicant or the Member role. Prints names only, never Discord ids.
// Never run without the owner's yes.
import { REST, Routes } from "discord.js";
import { createPrismaClient } from "../src/database.js";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const argOf = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] ?? "" : ""; };
const wanted = argOf("--guild").toLowerCase();
const since = new Date(argOf("--since") || "2026-12-10T16:00:00Z");
const token = process.env["DISCORD_TOKEN"] ?? "";
const prisma = createPrismaClient();
const rest = new REST({ version: "10" }).setToken(token);

type Member = { user?: { id: string; username: string; bot?: boolean }; nick?: string | null; roles: string[]; joined_at: string };

try {
  if (!wanted) throw new Error("Give --guild <name>.");
  if (Number.isNaN(since.getTime())) throw new Error("--since is not a date.");
  const guilds = (await prisma.guild.findMany({ select: { id: true, discordId: true, name: true } })).filter((g) => (g.name ?? "").toLowerCase().includes(wanted));
  if (guilds.length !== 1) throw new Error(`${guilds.length} servers match "${wanted}": ${guilds.map((g) => g.name).join(", ")}`);
  const guild = guilds[0]!;
  const settings = await prisma.guildSettings.findUnique({ where: { guildId: guild.id } });
  if (!settings?.applicantRoleId) throw new Error("This server has no applicant role set.");
  const roles = (await rest.get(Routes.guildRoles(guild.discordId))) as { id: string; name: string }[];
  const roleName = roles.find((r) => r.id === settings.applicantRoleId)?.name ?? "(deleted role)";
  console.log(`${guild.name}: applicant role ${roleName}; Rules required: ${settings.rulesGate ? "ON" : "off"} (rules channel ${settings.rulesChannelId ? "set" : "none"})`);

  // Owner (11 Dec): the role must not block anything. Report what it denies: its own permission bits and every channel overwrite
  // that denies it something (a deny on the role beats an allow on @everyone for whoever holds it).
  const applicant = (roles as { id: string; name: string; permissions?: string }[]).find((r) => r.id === settings.applicantRoleId);
  console.log(`  ${roleName} role permissions: ${applicant?.permissions ?? "?"}`);
  const channels = (await rest.get(Routes.guildChannels(guild.discordId))) as { id: string; name?: string; permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] }[];
  const VIEW = 1n << 10n, SEND = 1n << 11n, CONNECT = 1n << 20n, SPEAK = 1n << 21n, HISTORY = 1n << 16n, REACT = 1n << 6n;
  const bits: [bigint, string][] = [[VIEW, "view"], [SEND, "send"], [HISTORY, "history"], [REACT, "react"], [CONNECT, "connect"], [SPEAK, "speak"]];
  const denied = channels.flatMap((c) => (c.permission_overwrites ?? []).filter((o) => o.id === settings.applicantRoleId && BigInt(o.deny) !== 0n)
    .map((o) => `#${c.name ?? "?"}: denies ${bits.filter(([b]) => BigInt(o.deny) & b).map(([, n]) => n).join("/") || `bits ${o.deny}`}`));
  console.log(`  channels that deny ${roleName} something: ${denied.length}`);
  for (const line of denied) console.log(`    ${line}`);

  const members: Member[] = [];
  for (let after = "0"; ;) {
    const page = (await rest.get(Routes.guildMembers(guild.discordId), { query: new URLSearchParams({ limit: "1000", after }) })) as Member[];
    members.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1]!.user!.id;
  }
  const missing = members.filter((m) => m.user && !m.user.bot && new Date(m.joined_at) >= since
    && !m.roles.includes(settings.applicantRoleId!) && !(settings.memberRoleId && m.roles.includes(settings.memberRoleId)));
  console.log(`  ${members.length} members; ${missing.length} joined since ${since.toISOString().slice(0, 16)} without ${roleName}:`);
  for (const m of missing) console.log(`    ${m.nick ?? m.user!.username} (joined ${m.joined_at.slice(0, 16)})`);

  if (!apply) { console.log("Dry run: add --apply to turn Rules required off and give the role."); }
  else {
    if (settings.rulesGate) { await prisma.guildSettings.update({ where: { guildId: guild.id }, data: { rulesGate: false } }); console.log("  Rules required: turned off (new members get the role on join again)."); }
    let given = 0;
    for (const m of missing) {
      await rest.put(Routes.guildMemberRole(guild.discordId, m.user!.id, settings.applicantRoleId), { reason: "Rules gate turned off: role on join (owner, 11 Dec 2026)" })
        .then(() => { given++; })
        .catch((error: unknown) => console.log(`    could not give it to ${m.nick ?? m.user!.username}: ${error instanceof Error ? error.message : String(error)}`));
    }
    console.log(`  gave ${roleName} to ${given} of ${missing.length}.`);
  }
} finally {
  await prisma.$disconnect();
}
