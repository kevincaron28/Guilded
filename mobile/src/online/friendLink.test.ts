import { describe, expect, it } from "vitest";
import { friendCodeFromUrl, friendLinkUrl } from "./friendLink";
import { qrRuns } from "./qr";

describe("friend links", () => {
  it("reads the code from the app link and the web link", () => {
    expect(friendCodeFromUrl("trashpull://f/abcdef")).toBe("ABCDEF");
    expect(friendCodeFromUrl(friendLinkUrl("QWERTY"))).toBe("QWERTY");
    expect(friendCodeFromUrl("https://guildedwow.com/trash-pull-friend/?lang=fr&c=ZXCVBN")).toBe("ZXCVBN");
    expect(friendCodeFromUrl("trashpull://f/ABC")).toBeNull();
    expect(friendCodeFromUrl("https://guildedwow.com/")).toBeNull();
    expect(friendCodeFromUrl(null)).toBeNull();
  });

  it("draws a QR of the link as runs of dark modules", () => {
    const { size, rows } = qrRuns(friendLinkUrl("QWERTY"));
    expect(size).toBeGreaterThanOrEqual(21);
    expect(rows).toHaveLength(size);
    // the top-left finder pattern: a 7-module dark run on the first row
    expect(rows[0]![0]).toEqual([0, 7]);
  });
});
