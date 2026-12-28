// Discord's answers that say this person can't get a private message from the bot: closed DMs (50007), no shared server left
// (50278), or an account that no longer exists (10013). Any other failure (Discord is down, a lost connection) can be tried again.
const REFUSED = [50007, 50278, 10013];
export const dmRefused = (error: unknown): boolean => !!error && typeof error === "object" && "code" in error && REFUSED.includes(Number(error.code));
