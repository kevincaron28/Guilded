import type { APIEmbed } from "discord.js";
import type { MessageCreateOptions } from "discord.js";

/**
 * Card-only messages (9.3). A queued post stores its full message (the text fallback) and, next to it, `cardOnly`: the reduced
 * message to send when the card was drawn, holding only what the card cannot carry. If the picture could not be drawn (the
 * renderer is busy, an error) the full message goes out as it always did; a post queued before this existed has no `cardOnly`
 * and is delivered exactly as before. Buttons, mentions (`allowedMentions` is set by the delivery) and files are never touched.
 */
export interface CardOnly { /** Replaces the message's text line; absent or empty means no text line. */ content?: string | undefined; embeds: APIEmbed[] }

/** An embed with no text at all: it only carries the picture and the delivery marker (a link Discord does not show). */
export const textlessEmbed = (color?: number): Record<string, number> => ({ ...(color === undefined ? {} : { color }) });

/** The message to send: the card-only one when the card drew and the post has one, else the stored message unchanged. */
export function messageForDelivery(message: MessageCreateOptions, cardOnly: unknown, cardDrawn: boolean): MessageCreateOptions {
  if (!cardDrawn || !cardOnly || typeof cardOnly !== "object") return message;
  const reduced = cardOnly as Partial<CardOnly>;
  if (!Array.isArray(reduced.embeds) || !reduced.embeds.length) return message;
  const rest = { ...message };
  delete rest.content;
  return { ...rest, ...(typeof reduced.content === "string" && reduced.content ? { content: reduced.content } : {}), embeds: reduced.embeds };
}

/**
 * Cards post as plain pictures (22 Dec 2026, owner): Discord shows a picture inside an embed at a reduced size, and a plain
 * attached picture at full width (like the community badges), so a queued card is attached without an embed pointing at it.
 * The card file carries the delivery job id in its name, so a retry after a crash still finds a post that has no embed left.
 */
export const cardFileName = (jobId: string, index = 1): string => `guilded-card-${jobId}${index > 1 ? `-${index}` : ""}.png`;
/** A card file the delivery attached (any job): what the dungeon cleanup accepts on an ordinary run post. */
export const CARD_FILE_PATTERN = /^guilded-card-[A-Za-z0-9]+(?:-\d+)?\.png$/;
/** True when the file belongs to this job's post. */
export const isCardFileOf = (name: string | null | undefined, jobId: string): boolean => !!name && (name === cardFileName(jobId) || name.startsWith(`guilded-card-${jobId}-`));

/** An embed that shows nothing once the picture is attached on its own: no text, no picture, no author or footer. */
export function showsNothing(embed: Partial<APIEmbed>): boolean {
  return !embed.title && !embed.description && !embed.fields?.length && !embed.author && !embed.footer && !embed.thumbnail && !(embed.image?.url && !embed.image.url.startsWith("attachment://"));
}
