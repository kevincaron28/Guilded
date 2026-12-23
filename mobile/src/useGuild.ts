import { keepLeads, leadsText, parseLeads } from "./alerts/alertsView";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { guildCacheKey, clearGuildCaches, readCache, writeCache } from "./cache";
import { reviewMoment } from "./review";
import { ApiError, GuildedClient, parseHub, parseManage, parseStandings, type HubView, type ManageView, type PushKinds, type StandingsView } from "./api";
import { errorText } from "./errors";
import { t, type Lang } from "./i18n";
import { PushSetupError, pushToken, syncRaidReminders, type ReminderSync } from "./notify";
import { isSignedUp, offersReminders, planReminders, soonRaids } from "./reminders";
import { parseSignupAnswer, parseSignups, signable, type Choice, type MySignup, type RaidRoleName } from "./signups";
import { localSample, sampleHubBody, sampleManageBody, sampleStandingsBody } from "./sample";
import { phoneLang } from "./phoneLang";
import { clearSession, onSessionCleared, readLang, readOrigin, readOtherSessions, readReminderOffered, readReminders, readReminderLeads, saveReminderLeads, readSession, renewSession, saveLang, saveOtherSessions, saveReminderOffered, saveReminders, saveSession, type Session } from "./storage";
import { parkSession, sameGuild, takeSession } from "./guilds";
import { widgetData } from "./widget/nextRaid";
import { refreshRaidWidget } from "./widget/refresh";

// The signed-in guild, shared by every tab (moved out of the old GuildScreen for the five-tab shell).
// Storage keys and the session format are unchanged.

export interface Snapshot {
  hub: HubView | null;
  manage: ManageView | null;
  standings: StandingsView | null;
  errors: { hub?: string; manage?: string; standings?: string };
  /** When the newest view in this snapshot was fetched (epoch ms). Set for saved copies and fresh loads alike. */
  savedAt?: number;
  /** Some view is the saved copy because its refresh failed (offline, server down). */
  stale?: boolean;
}

const isObject = (data: unknown): data is Record<string, unknown> => typeof data === "object" && data !== null;
const isHub = (data: unknown): data is HubView => isObject(data) && Array.isArray(data.characters);
const isManage = (data: unknown): data is ManageView => isObject(data) && Array.isArray(data.cores);
const isStandings = (data: unknown): data is StandingsView => isObject(data) && Array.isArray(data.standings);

/** The saved copy of a guild's three views (offline snapshot, cache.ts), or null when nothing is saved. */
export async function readGuildSnapshot(guildDiscordId: string, now = Date.now()): Promise<Snapshot | null> {
  const [hub, manage, standings] = await Promise.all([
    readCache<HubView>(guildCacheKey(guildDiscordId, "hub"), isHub, now),
    readCache<ManageView>(guildCacheKey(guildDiscordId, "manage"), isManage, now),
    readCache<StandingsView>(guildCacheKey(guildDiscordId, "standings"), isStandings, now)
  ]);
  const saved = [hub, manage, standings].filter((entry) => entry !== null);
  if (saved.length === 0) return null;
  return { hub: hub?.data ?? null, manage: manage?.data ?? null, standings: standings?.data ?? null, errors: {}, savedAt: Math.max(...saved.map((entry) => entry.savedAt)), stale: true };
}

/** The sample guild, its made-up raid team names in the app's language (UX audit 6 Dec, finding 15). */
export function sampleSnapshot(lang: Lang = "en"): Snapshot {
  return { hub: parseHub(localSample(sampleHubBody, lang)), manage: parseManage(localSample(sampleManageBody, lang)), standings: parseStandings(localSample(sampleStandingsBody, lang)), errors: {} };
}

export function useGuild(defaultOrigin: string) {
  const [lang, setLangState] = useState<Lang>(phoneLang);
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  // The other guild servers signed in on this phone (guilds.ts), newest first.
  const [others, setOthers] = useState<Session[]>([]);
  const [preview, setPreview] = useState(false);
  const [originDraft, setOriginDraft] = useState(defaultOrigin);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [remindersOn, setRemindersState] = useState(false);
  const [reminderSync, setReminderSync] = useState<ReminderSync | null>(null);
  // page review 29: which phone reminders to keep (a day, 2 hours, 1 hour before)
  const [reminderLeads, setReminderLeadsState] = useState<Set<number>>(() => parseLeads(null));
  const [remoteOn, setRemoteOn] = useState(false);
  // The raid whose "I'm in" brought up the reminder offer (it stays there to say how it went).
  const [reminderOffer, setReminderOffer] = useState<string | null>(null);
  const reminderOffered = useRef(true);
  const [pushKinds, setPushKinds] = useState<PushKinds>({ helpCalls: true, raidSpots: true, newRaids: true, raidNudges: true, raidReminders: true, raidChanges: true, groupJoins: true, groupAccepted: true, groupFull: true, groupMatches: true, craftUpdates: true, wishlistDrops: true, bankUpdates: true, newPolls: true, newApplications: false });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [pushNeedsSettings, setPushNeedsSettings] = useState(false);
  // My own answer per upcoming raid (0.5.1), by raid id. Reminders skip a raid answered "Can't come".
  const [answers, setAnswers] = useState<Record<string, MySignup>>({});
  const [answersRead, setAnswersRead] = useState(false);
  const snapshotRef = useRef<Snapshot | null>(null);
  snapshotRef.current = snapshot;
  const sessionRef = useRef<Session | null>(null);
  const previewRef = useRef(false);
  previewRef.current = preview;
  // The server a load is running for: a load of another server (after a switch) may start meanwhile.
  const inFlight = useRef<string | null>(null);
  // Counts the member's own push switches, so a background re-registration never undoes one made meanwhile.
  const pushChanges = useRef(0);
  sessionRef.current = session;

  useEffect(() => {
    let active = true;
    void (async () => {
      const [stored, language, reminders, savedOrigin, offered, parked, leads] = await Promise.all([readSession(), readLang(), readReminders(), readOrigin(), readReminderOffered(), readOtherSessions(), readReminderLeads()]);
      if (!active) return;
      setReminderLeadsState(parseLeads(leads));
      reminderOffered.current = offered;
      setLangState(language);
      setRemindersState(reminders);
      if (savedOrigin) setOriginDraft(savedOrigin);
      setOthers(stored ? parked.filter((other) => !sameGuild(other, stored)) : parked);
      setSession(stored);
      setReady(true);
    })();
    return () => { active = false; };
  }, []);

  // A screen that met a revoked sign-in (401) erased it from the phone: the app follows and shows the signed-out screens.
  useEffect(() => onSessionCleared(() => { if (!previewRef.current) { setSession(null); setSnapshot(null); setAnswers({}); setRemoteOn(false); } }), []);

  const load = useCallback(async (original: Session) => {
    if (inFlight.current === original.guildDiscordId) return;
    inFlight.current = original.guildDiscordId;
    // After a switch to another server, this load's answers are dropped.
    const stillCurrent = () => sessionRef.current?.guildDiscordId === original.guildDiscordId;
    setLoading(true);
    try {
    // Renewal is housekeeping: only a revoked credential (401) stops here; other failures must not hide guild data.
    let current = original;
    try { current = await renewSession(original); }
    catch (renewError) { if (!stillCurrent()) return; if (!(renewError instanceof ApiError) || renewError.status === 401) { await clearSession(); void clearGuildCaches(); setSession(null); setSnapshot(null); setRemoteOn(false); setLoading(false); return; } }
    if (!stillCurrent()) return;
    if (current !== original) setSession(current);
    const client = new GuildedClient(current.apiOrigin, current.companionCredential);
    const [hub, manage, standings] = await Promise.allSettled([
      client.hub(current.guildDiscordId),
      client.manage(current.guildDiscordId),
      client.standings(current.guildDiscordId)
    ]);
    if (!stillCurrent()) return;
    // A view that failed to refresh keeps its saved copy (shown with "last updated"); only a view with nothing saved shows the error.
    const previous = snapshotRef.current;
    const errors: Snapshot["errors"] = {};
    if (hub.status === "rejected" && !previous?.hub) errors.hub = errorText(hub.reason, lang, t(lang, "loading"));
    if (manage.status === "rejected" && !previous?.manage) errors.manage = errorText(manage.reason, lang, t(lang, "loading"));
    if (standings.status === "rejected" && !previous?.standings) errors.standings = errorText(standings.reason, lang, t(lang, "loading"));
    const unauthorized = [hub, manage, standings].some((result) => result.status === "rejected" && result.reason instanceof ApiError && result.reason.status === 401);
    if (unauthorized) {
      await clearSession();
      void clearGuildCaches();
      setSession(null);
      setSnapshot(null);
      setRemoteOn(false);
      setLoading(false);
      return;
    }
    const pushAtStart = pushChanges.current;
    void client.deviceState(current.guildDiscordId).then(async (state) => {
      if (!stillCurrent()) return;
      setRemoteOn(state.enabled);
      setPushKinds({ helpCalls: state.helpCalls, raidSpots: state.raidSpots, newRaids: state.newRaids, raidNudges: state.raidNudges,
        raidReminders: state.raidReminders, raidChanges: state.raidChanges,
        groupJoins: state.groupJoins, groupAccepted: state.groupAccepted, groupFull: state.groupFull, groupMatches: state.groupMatches, craftUpdates: state.craftUpdates, wishlistDrops: state.wishlistDrops, bankUpdates: state.bankUpdates, newPolls: state.newPolls, newApplications: state.newApplications });
      // Push was turned on before calls for help had their own channel: register again, without any prompt.
      if (!state.needsHelpChannel) return;
      const token = await pushToken(true);
      if (pushChanges.current === pushAtStart) await client.device(current.guildDiscordId, true, lang, token);
    }).catch(() => {});
    // A server without the route (older bot) leaves the buttons off; a failed read keeps the answers already shown.
    void client.mySignups(current.guildDiscordId).then((body) => { if (!stillCurrent()) return; setAnswers(parseSignups(body)); setAnswersRead(true); }).catch(() => {});
    const now = Date.now();
    if (hub.status === "fulfilled") void writeCache(guildCacheKey(current.guildDiscordId, "hub"), hub.value, now);
    // 0.7.0: the guild refreshed fine; review.ts allows the review sheet once, from the third session, never in the first minute.
    if (hub.status === "fulfilled") void reviewMoment();
    if (manage.status === "fulfilled") void writeCache(guildCacheKey(current.guildDiscordId, "manage"), manage.value, now);
    if (standings.status === "fulfilled") void writeCache(guildCacheKey(current.guildDiscordId, "standings"), standings.value, now);
    const fellBack = [hub, manage, standings].some((result) => result.status === "rejected") && Boolean(previous);
    setSnapshot({
      hub: hub.status === "fulfilled" ? hub.value : previous?.hub ?? null,
      manage: manage.status === "fulfilled" ? manage.value : previous?.manage ?? null,
      standings: standings.status === "fulfilled" ? standings.value : previous?.standings ?? null,
      errors,
      savedAt: fellBack ? previous?.savedAt ?? now : now,
      stale: fellBack
    });
    setLoading(false);
    } finally { if (inFlight.current === original.guildDiscordId) { inFlight.current = null; setLoading(false); } }
  }, [lang]);

  // Back in the app: refresh the guild (also renews the credential and re-checks push).
  useEffect(() => {
    const resume = AppState.addEventListener("change", (state) => {
      const current = sessionRef.current;
      if (state === "active" && current && !current.personal && !preview) void load(current);
    });
    return () => resume.remove();
  }, [load, preview]);

  useEffect(() => {
    if (!ready || preview || !session || session.personal) return;
    let active = true;
    // The saved copy shows at once (also offline); the refresh replaces it when it arrives.
    if (!snapshotRef.current) void readGuildSnapshot(session.guildDiscordId).then((saved) => { if (active && saved && !snapshotRef.current) setSnapshot(saved); });
    void load(session);
    return () => { active = false; };
  }, [ready, preview, session, load]);

  const raids = snapshot?.standings?.raids;
  const declinedIds = useMemo(() => new Set(Object.values(answers).filter((answer) => answer.status === "CANCELLED").map((answer) => answer.raidId)), [answers]);
  // Without push, the day-before reminder of a bot raid I have not answered says so (the on-device stand-in for the server's nudge).
  // Only once the answers were read: an empty list from an older bot must not call every raid unanswered.
  const unansweredIds = useMemo(() => answersRead ? new Set((raids ?? []).filter((raid) => signable(raid.id) && !answers[raid.id]?.status).map((raid) => raid.id)) : new Set<string>(), [raids, answers, answersRead]);
  // Raid notification settings (1.3.1): on-device reminders follow the push rule, only for raids I signed up for (in, waiting list
  // or maybe), and none with the reminders switch off. Before the answers are read, every raid keeps its reminders, as before.
  const signedIds = useMemo(() => answersRead ? new Set(Object.values(answers).filter((answer) => isSignedUp(answer.status)).map((answer) => answer.raidId)) : undefined, [answers, answersRead]);
  const planned = useMemo(() => keepLeads(planReminders(raids ?? [], Date.now(), lang, declinedIds, pushKinds.raidNudges ? unansweredIds : new Set(), pushKinds.raidReminders ? signedIds : new Set()), reminderLeads),
    [raids, lang, declinedIds, unansweredIds, pushKinds.raidNudges, pushKinds.raidReminders, signedIds, reminderLeads]);
  const imminent = useMemo(() => soonRaids(raids ?? []), [raids]);

  useEffect(() => {
    if (!snapshot || preview) return;
    let active = true;
    // Server push replaces on-device reminders so a raid is never announced twice.
    void syncRaidReminders(remindersOn && !remoteOn, planned, session?.guildDiscordId, lang).then((result) => { if (active) setReminderSync(result); });
    return () => { active = false; };
  }, [snapshot, preview, remindersOn, remoteOn, planned, session?.guildDiscordId, lang]);

  // The Android home-screen widget redraws from a saved copy of the next raids and my answers (not in the sample guild).
  useEffect(() => {
    if (!snapshot || preview || !session || session.personal) return;
    void refreshRaidWidget(widgetData(raids ?? [], answers, lang, Date.now(), session.guildDiscordId));
  }, [snapshot, preview, session, raids, answers, lang]);

  /**
   * I'm in / Maybe / Can't come on one raid. Throws the server's refusal (SignupClosedError, or an ApiError with its reason).
   * The sample guild answers on this phone only.
   */
  const answerRaid = async (raidId: string, choice: Choice, role?: RaidRoleName): Promise<MySignup> => {
    let saved: MySignup | null;
    if (preview || !session || session.personal) {
      const before = answers[raidId];
      saved = choice === "CLEAR" ? { raidId, status: null, role: null, late: false, closesAt: null }
        : { raidId, status: choice === "NO" ? "CANCELLED" : choice === "MAYBE" ? "MAYBE" : "SIGNED_UP", role: role ?? before?.role ?? "DPS", late: false, closesAt: null };
    } else saved = parseSignupAnswer(await new GuildedClient(session.apiOrigin, session.companionCredential).signUp(session.guildDiscordId, raidId, choice, role));
    if (!saved) throw new ApiError("The server answer was not understood.", 502);
    const answer = saved;
    setAnswers((current) => ({ ...current, [raidId]: answer }));
    // 0.7.0: a raid sign-up saved is a good moment for the one-time review sheet (review.ts decides; never in the sample).
    if (!preview && choice === "YES") void reviewMoment();
    if (offersReminders({ status: answer.status, remindersOn, remoteOn, preview, web: Platform.OS === "web", offered: reminderOffered.current })) setReminderOffer(raidId);
    return answer;
  };

  /** "Running late" on a raid I answered I'm in or Maybe; the sample guild keeps it on this phone. */
  const markLate = async (raidId: string, late: boolean): Promise<MySignup> => {
    const before = answers[raidId];
    let saved: MySignup | null;
    if (preview || !session || session.personal) saved = before ? { ...before, late } : null;
    else saved = parseSignupAnswer(await new GuildedClient(session.apiOrigin, session.companionCredential).setLate(session.guildDiscordId, raidId, late));
    if (!saved) throw new ApiError("The server answer was not understood.", 502);
    const answer = saved;
    setAnswers((current) => ({ ...current, [raidId]: answer }));
    return answer;
  };

  /** Open guild raids: lead one I signed up for, or step down; the sample guild keeps it on this phone. */
  const markLead = async (raidId: string, lead: boolean): Promise<MySignup> => {
    const before = answers[raidId];
    let saved: MySignup | null;
    if (preview || !session || session.personal) saved = before?.open ? { ...before, open: { ...before.open, leading: lead, leader: lead ? "You" : null } } : null;
    else saved = parseSignupAnswer(await new GuildedClient(session.apiOrigin, session.companionCredential).setLead(session.guildDiscordId, raidId, lead));
    if (!saved) throw new ApiError("The server answer was not understood.", 502);
    const answer = saved;
    setAnswers((current) => ({ ...current, [raidId]: answer }));
    return answer;
  };

  const setLang = (next: Lang) => { setLangState(next); void saveLang(next); };
  const setRemindersOn = (on: boolean) => { setRemindersState(on); if (!preview) void saveReminders(on); };
  const setReminderLeads = (next: Set<number>) => { setReminderLeadsState(next); if (!preview) void saveReminderLeads(leadsText(next)); };
  const answerReminderOffer = (yes: boolean) => {
    reminderOffered.current = true;
    void saveReminderOffered();
    if (!yes) { setReminderOffer(null); return; }
    // Forget the "off" result: the offer waits for the one that asked Android for permission.
    setReminderSync(null);
    setRemindersOn(true);
  };
  const startPreview = () => { setPreview(true); setSnapshot(sampleSnapshot(lang)); };
  // A language change in the sample redraws it with that language's team names.
  useEffect(() => { if (preview) setSnapshot(sampleSnapshot(lang)); }, [lang, preview]);
  const togglePush = async () => {
    if (!session || session.personal || preview || pushBusy) return;
    setPushBusy(true); setPushNotice(null); setPushNeedsSettings(false);
    pushChanges.current++;
    try {
      const token = remoteOn ? undefined : await pushToken();
      await new GuildedClient(session.apiOrigin, session.companionCredential).device(session.guildDiscordId, !remoteOn, lang, token);
      if (sessionRef.current?.companionCredential !== session.companionCredential) return;
      setRemoteOn(!remoteOn);
    } catch (error) {
      setPushNotice(error instanceof PushSetupError ? t(lang, error.key) : errorText(error, lang, t(lang, "alertsDenied")));
      setPushNeedsSettings(error instanceof PushSetupError && error.needsSettings);
    }
    finally { setPushBusy(false); }
  };
  /** Turns one of the two optional pushes on or off (push itself stays on). */
  const setPushKind = (kind: keyof PushKinds, on: boolean) => setPushKindsMany({ [kind]: on });
  // Page review 29: a group's "All on" / "All off" sends its switches in one request.
  const setPushKindsMany = async (changes: Partial<PushKinds>) => {
    if (!session || session.personal || preview || pushBusy || !remoteOn || Object.keys(changes).length === 0) return;
    setPushBusy(true); setPushNotice(null);
    try {
      const token = await pushToken();
      await new GuildedClient(session.apiOrigin, session.companionCredential).device(session.guildDiscordId, true, lang, token, changes);
      if (sessionRef.current?.companionCredential !== session.companionCredential) return;
      setPushKinds((current) => ({ ...current, ...changes }));
    } catch (error) {
      setPushNotice(error instanceof PushSetupError ? t(lang, error.key) : errorText(error, lang, t(lang, "alertsDenied")));
    }
    finally { setPushBusy(false); }
  };
  const refresh = async () => { if (!preview && session && !session.personal) await load(session); };

  /** Clears what belongs to the server on screen, before another one is shown. */
  const resetGuildView = () => {
    setSnapshot(null);
    setAnswers({});
    setAnswersRead(false);
    setReminderOffer(null);
    setRemoteOn(false);
    setPushNotice(null);
    setPushNeedsSettings(false);
  };
  const keepOthers = (next: Session[]) => { setOthers(next); void saveOtherSessions(next); };

  /** Shows another signed-in server. Its own sign-in is kept; the one on screen waits in the list. */
  const switchGuild = async (guildDiscordId: string) => {
    if (preview || loading) return;
    const { chosen, rest } = takeSession(others, guildDiscordId);
    if (!chosen) return;
    // The stored copy holds a renewal finished since the last render.
    const current = (await readSession()) ?? session;
    const next = parkSession(rest, current && !current.personal ? current : null);
    await saveSession(chosen);
    keepOthers(next);
    resetGuildView();
    setSession(chosen);
  };

  /** "Add a server": the server on screen waits in the list and the sign-in screen opens for the next one. */
  const addGuild = async () => {
    if (preview || !session || session.personal) return;
    const current = (await readSession()) ?? session;
    keepOthers(parkSession(others, current));
    resetGuildView();
    // Only this phone's copy is set aside; the server keeps the sign-in, so switching back needs no new sign-in.
    await clearSession();
    setSession(null);
  };

  /** Page review 16: signs out of a server waiting in the list (the one on screen signs out with leave). */
  const forgetGuild = async (guildDiscordId: string) => {
    const { chosen, rest } = takeSession(others, guildDiscordId);
    if (!chosen) return;
    keepOthers(rest);
    // The phone forgets it either way; the server's sign-in goes too when it can be reached.
    try { await new GuildedClient(chosen.apiOrigin, chosen.companionCredential).logout(chosen.guildDiscordId); } catch { /* forgotten on this phone */ }
  };

  /** A finished sign-in: if that server was waiting in the list, its older copy goes. */
  const acceptSession = (next: Session) => {
    if (others.some((other) => sameGuild(other, next))) keepOthers(others.filter((other) => !sameGuild(other, next)));
    setSession(next);
  };

  const leave = async () => {
    if (session && !preview) await new GuildedClient(session.apiOrigin, session.companionCredential).logout(session.guildDiscordId);
    if (!preview) {
      await clearSession();
      void clearGuildCaches();
      if (remindersOn) void syncRaidReminders(false, []);
      void refreshRaidWidget(null);
    }
    setPreview(false);
    setSession(null);
    resetGuildView();
    // Signed out of this server only: another signed-in server takes its place.
    const [next, ...rest] = preview ? [] : others;
    if (next) { await saveSession(next); keepOthers(rest); setSession(next); }
  };

  /**
   * Delete my data, then forget the sign-in on this phone. Throws with the server's reason when it refuses;
   * returns "unavailable" (and changes nothing) when the server does not offer the route. A sign-in the server no
   * longer knows counts as deleted: the phone must not stay signed in with a dead credential.
   */
  const deleteMyData = async (): Promise<"deleted" | "unavailable"> => {
    if (!session || preview) return "unavailable";
    const outcome = await new GuildedClient(session.apiOrigin, session.companionCredential).deleteMyData();
    if (outcome === "unavailable") return outcome;
    // The server removed the sign-in with the rest: nothing to sign out of, only the phone's copy to clear.
    await clearSession();
    void clearGuildCaches();
    if (remindersOn) void syncRaidReminders(false, []);
    void refreshRaidWidget(null);
    setSession(null);
    setSnapshot(null);
    setAnswers({});
    setRemoteOn(false);
    setPushNotice(null);
    return "deleted";
  };

  /** A guild to show: signed in to a guild server, or the sample guild. */
  const hasGuild = preview || Boolean(session && !session.personal);
  /** Signed in at all (a personal sign-in has badges but no guild), or the sample. */
  const signedIn = preview || Boolean(session);
  const guildName = snapshot?.hub?.guildName || snapshot?.manage?.guildName || snapshot?.standings?.guildName || session?.guildName || null;

  return {
    lang, setLang, ready, session, setSession, preview, startPreview, leave, deleteMyData, refresh,
    others, switchGuild, addGuild, forgetGuild, acceptSession,
    originDraft, setOriginDraft, snapshot, setSnapshot, loading,
    remindersOn, setRemindersOn, reminderLeads, setReminderLeads, planned, imminent, reminderSync, answers, answerRaid, markLate, markLead, reminderOffer, answerReminderOffer,
    remoteOn, pushBusy, pushNotice, pushNeedsSettings, togglePush, pushKinds, setPushKind, setPushKindsMany,
    hasGuild, signedIn, guildName, answersRead
  };
}

export type GuildState = ReturnType<typeof useGuild>;
