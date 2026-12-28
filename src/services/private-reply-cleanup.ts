// Private replies tidy themselves up (owner, 28 December 2026: "can the bot cleanup after itself and the messages only one member sees").
//
// Discord lets a bot change or delete an "Only you can see this" message only with the token of an interaction, and a token
// lasts 15 minutes. So a private reply is removed a few minutes after its member stops using it, never "after 24 hours".
// One place does it for every command, button, menu and form: main.ts hands each interaction to watchPrivateReplies() before
// anything answers it, and the answers are noticed as they go out. Commands need nothing, except keepPrivateReply() before
// an answer that cannot be asked for again (a code shown once).
//
//   short answer or small menu        5 minutes after the last use
//   something to read, or a screen    14 minutes after the last use (long text, embed, picture, file, link)
//   a form is open on it              14 minutes, so it is still there when the form is sent
//   a warning with nothing to press   stays: it says what the member has to do by hand
//   keepPrivateReply()                stays
//
// Every press on a private message brings a new token, so a message somebody keeps using never runs out. Timers live in
// memory only: after a restart a message stays until its member dismisses it, or presses it again (it is picked up then).

const MINUTE = 60_000;
export const SHORT_LIFE_MS = 5 * MINUTE;
export const LONG_LIFE_MS = 14 * MINUTE;
/** Discord's 15 minutes, less a margin for a slow request. */
export const TOKEN_LIFE_MS = 14.5 * MINUTE;
/** An answer that came late in its token's life is left alone rather than taken away before it can be read. */
export const MIN_READING_MS = 3 * MINUTE;
const LONG_TEXT = 400;
const LONG_LINES = 6;
const EPHEMERAL = 64;
const MODAL_SUBMIT = 5;

type Call = (...args: unknown[]) => Promise<unknown>;
interface View { content?: unknown; embeds?: unknown; components?: unknown; files?: unknown }
/** A discord.js Message, or Discord's own raw one when the bot does not know the channel (discord.js passes it through as is). */
interface SeenMessage extends View {
  id: string;
  flags?: { has?: (flag: number) => boolean } | number | null;
  attachments?: { size?: number } | unknown[] | null;
  interactionMetadata?: { id?: string; originalResponseMessageId?: string | null } | null;
  interaction_metadata?: { id?: string; original_response_message_id?: string | null } | null;
}
/** What is used of a discord.js interaction; read loosely, because each kind has only some of the methods. */
interface Watched {
  id?: string;
  type?: number;
  user?: { id?: string } | null;
  channelId?: string | null;
  message?: SeenMessage | null;
  webhook?: { editMessage: Call; deleteMessage: Call };
  reply?: Call; deferReply?: Call; followUp?: Call; update?: Call; deferUpdate?: Call; showModal?: Call;
}
/** One private message, and the tokens that can still remove it (newest last). */
interface PrivateReply {
  id: string | null; // Discord does not say it for a first reply: learned from the first edit or press
  place: string; // whose it is, and where
  view: View | null; // null: "is thinking…", nothing to read yet
  ways: { expires: number; remove: () => Promise<unknown> }[];
  usedAt: number;
  formOpen: boolean;
  keep: boolean;
  gone: boolean;
  last: unknown;
  timer: NodeJS.Timeout | null;
}
/** One interaction: the message its "@original" means, and whether its answers stay. */
interface Session { main: PrivateReply | null; keep: boolean }

const sessions = new Map<string, Session>();
const byMessage = new Map<string, PrivateReply>();

const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const field = (value: unknown, key: string): unknown => typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
/** A builder keeps its values in `data`; a received or plain object has them directly. */
const part = (value: unknown, key: string): unknown => field(value, key) ?? field(field(value, "data"), key);

const presses = (view: View) => list(view.components).flatMap((row) => list(part(row, "components")));
const isLink = (component: unknown) => typeof part(component, "url") === "string";

/** Pure: how long an unused private reply stays; null: until the member dismisses it. */
export function privateReplyLife(view: View): number | null {
  const content = typeof view.content === "string" ? view.content : "";
  const buttons = presses(view);
  if (content.startsWith("⚠") && !buttons.some((button) => !isLink(button))) return null;
  const long = content.length > LONG_TEXT || content.split("\n").length > LONG_LINES || content.includes("```") || /https?:\/\//.test(content)
    || list(view.embeds).length > 0 || list(view.files).length > 0 || buttons.some(isLink);
  return long ? LONG_LIFE_MS : SHORT_LIFE_MS;
}

/** Pure: whether these reply options make an "Only you can see this" message. */
export function asksPrivate(options: unknown): boolean {
  if (field(options, "ephemeral") === true) return true;
  return [field(options, "flags")].flat().some((flag) => flag === "Ephemeral" || (typeof flag === "number" && (flag & EPHEMERAL) !== 0));
}

function isPrivate(message: unknown): message is SeenMessage {
  if (typeof field(message, "id") !== "string") return false;
  const { flags } = message as SeenMessage;
  return typeof flags === "number" ? (flags & EPHEMERAL) !== 0 : flags?.has?.(EPHEMERAL) === true;
}

function later(run: () => void, ms: number): NodeJS.Timeout {
  const timer = setTimeout(run, Math.max(0, ms));
  timer.unref?.();
  return timer;
}

function open(place: string): PrivateReply {
  return { id: null, place, view: null, ways: [], usedAt: Date.now(), formOpen: false, keep: false, gone: false, last: undefined, timer: null };
}

function name(reply: PrivateReply, id: unknown): void {
  if (typeof id !== "string") return;
  reply.id = id;
  byMessage.set(id, reply);
}

function forget(reply: PrivateReply): void {
  if (reply.timer) clearTimeout(reply.timer);
  reply.timer = null;
  if (reply.id && byMessage.get(reply.id) === reply) byMessage.delete(reply.id);
}

/** (Re)starts the clock: called whenever the message changes or its member uses it. */
function used(reply: PrivateReply): void {
  if (reply.timer) clearTimeout(reply.timer);
  const now = Date.now();
  reply.usedAt = now;
  const limit = Math.max(now, ...reply.ways.map((way) => way.expires));
  const life = reply.keep || !reply.view ? null : reply.formOpen ? LONG_LIFE_MS : privateReplyLife(reply.view);
  const due = life === null ? null : Math.min(now + life, limit);
  reply.timer = due !== null && due - now >= MIN_READING_MS
    ? later(() => void remove(reply), due - now)
    : later(() => forget(reply), limit - now);
}

/** Never throws: a message already dismissed, a dead token or Discord being down all just end the watch. */
async function remove(reply: PrivateReply): Promise<void> {
  const usedAt = reply.usedAt;
  for (const way of reply.ways.filter((entry) => entry.expires > Date.now()).reverse()) {
    try {
      await way.remove();
      reply.gone = true;
      break;
    } catch {
      if (reply.usedAt !== usedAt) return; // used again meanwhile: its new clock runs
    }
  }
  // A removed message is remembered for a while: a wizard's late "timed out" line for it is dropped quietly (see editMessage).
  if (reply.gone) reply.timer = later(() => forget(reply), TOKEN_LIFE_MS);
  else forget(reply);
}

function show(reply: PrivateReply, options: unknown, keep: boolean): void {
  const given: View = typeof options === "string" ? { content: options } : (options ?? {}) as View;
  const view: View = { ...reply.view };
  for (const key of ["content", "embeds", "components", "files"] as const) if (given[key] !== undefined) view[key] = given[key];
  reply.view = view;
  reply.formOpen = false;
  reply.keep = keep;
  used(reply);
}

/** The private message a button, menu or form sits on. One from before a restart is picked up here. */
function sourceOf(message: SeenMessage, place: string): PrivateReply {
  const madeBy = message.interactionMetadata?.id ?? message.interaction_metadata?.id;
  const followUp = message.interactionMetadata?.originalResponseMessageId ?? message.interaction_metadata?.original_response_message_id;
  const known = byMessage.get(message.id) ?? (madeBy && !followUp ? sessions.get(madeBy)?.main : undefined);
  // Not recognised: it could be any of this member's replies here whose id is not known yet. Those then stay, so none is taken away in use.
  if (!known) for (const { main } of sessions.values()) if (main && !main.id && main.place === place) forget(main);
  const reply = known ?? open(place);
  const files = Array.isArray(message.attachments) ? message.attachments.length : message.attachments?.size;
  reply.view = { content: message.content, embeds: message.embeds, components: message.components, files: files ? [message.attachments] : [] };
  name(reply, message.id);
  return reply;
}

/** Follows the private replies of one interaction. Call it first, before anything can answer. */
export function watchPrivateReplies(interaction: object): void {
  const i = interaction as Watched;
  const { id, webhook } = i;
  if (!id || !webhook || sessions.has(id)) return;
  const session: Session = { main: null, keep: false };
  sessions.set(id, session);
  later(() => sessions.delete(id), TOKEN_LIFE_MS);

  const place = `${i.user?.id}:${i.channelId}`;
  const expires = Date.now() + TOKEN_LIFE_MS;
  const editMessage = webhook.editMessage.bind(webhook), deleteMessage = webhook.deleteMessage.bind(webhook);
  const reach = (reply: PrivateReply, message: string) => {
    reply.ways = [...reply.ways.filter((way) => way.expires > Date.now()), { expires, remove: () => deleteMessage(message) }];
  };
  const target = (message: unknown) => message === "@original" ? session.main : byMessage.get(String(typeof message === "string" ? message : field(message, "id"))) ?? null;

  const source = isPrivate(i.message) ? sourceOf(i.message, place) : null;
  if (source) {
    // Pressing a message proves it is there; a form can still be sent from one that is gone.
    if (i.type !== MODAL_SUBMIT) source.gone = false;
    source.formOpen = false;
    reach(source, i.message!.id);
    if (!source.gone) used(source);
  }

  // Each answer goes out as before; only what it means for the message is noted after it worked.
  const after = (method: "reply" | "deferReply" | "followUp" | "update" | "deferUpdate" | "showModal", note: (options: unknown, result: unknown) => void) => {
    const send = i[method];
    if (typeof send !== "function") return;
    i[method] = async (...args) => {
      const result = await send.apply(i, args);
      note(args[0], result);
      return result;
    };
  };
  const answer = (options: unknown, shown: boolean) => {
    if (!asksPrivate(options)) return;
    const reply = open(place);
    reach(reply, "@original");
    session.main = reply;
    if (shown) show(reply, options, session.keep);
  };
  after("reply", (options) => answer(options, true));
  after("deferReply", (options) => answer(options, false));
  after("update", (options) => {
    if (!source) return;
    session.main = source;
    reach(source, "@original");
    show(source, options, session.keep);
  });
  after("deferUpdate", () => {
    if (!source) return;
    session.main = source;
    reach(source, "@original");
    if (!source.gone) used(source);
  });
  after("showModal", () => {
    if (!source) return;
    source.formOpen = true;
    used(source);
  });
  after("followUp", (options, sent) => {
    // The first follow-up after deferReply fills the "is thinking…" message instead of adding one.
    if (session.main && !session.main.view) { name(session.main, field(sent, "id")); show(session.main, options, session.keep); return; }
    const messageId = field(sent, "id");
    if (typeof messageId !== "string" || !(asksPrivate(options) || isPrivate(sent))) return;
    const reply = open(place);
    name(reply, messageId);
    reach(reply, messageId);
    show(reply, options, session.keep);
  });

  // editReply and deleteReply go through these two, as do the screens that edit a follow-up by its id.
  webhook.editMessage = async (message, options) => {
    const reply = target(message);
    if (reply?.gone) return reply.last ?? i.message;
    try {
      const edited = await editMessage(message, options);
      if (reply) {
        reply.last = edited;
        name(reply, field(edited, "id"));
        show(reply, options, session.keep);
      }
      return edited;
    } catch (error) {
      if (reply && target(message)?.gone) return reply.last ?? i.message; // removed while this was on its way
      throw error;
    }
  };
  webhook.deleteMessage = async (message = "@original", ...rest) => {
    const reply = target(message);
    if (reply?.gone) return;
    await deleteMessage(message, ...rest);
    if (reply) forget(reply);
  };
}

/** For an answer that cannot be asked for again (a code shown once, a reference): it stays until its member dismisses it. */
export function keepPrivateReply(interaction: { id: string }): void {
  const session = sessions.get(interaction.id);
  if (!session) return;
  session.keep = true;
  if (session.main) { session.main.keep = true; used(session.main); }
}
