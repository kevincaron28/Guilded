import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createLandingSnapshots } from "../src/services/landing-snapshot.js";
import type { WebResponse } from "../src/services/web-app.js";

const page = (body: string, extra: Partial<WebResponse> = {}): WebResponse => ({ status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body, ...extra });
// A wait the test releases by hand: the budget runs out only when the test says so.
function manualWait() {
  const pending: (() => void)[] = [];
  return { wait: () => new Promise<void>((done) => { pending.push(done); }), expire: () => { for (const done of pending.splice(0)) done(); } };
}
const never = () => new Promise<WebResponse | null>(() => {});
const flush = () => new Promise((done) => setTimeout(done, 20));

const dirs: string[] = [];
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }); });
const tempDir = async () => { const dir = await mkdtemp(join(tmpdir(), "landing-")); dirs.push(dir); return dir; };

describe("leaderboards landing page snapshots", () => {
  it("answers with the fresh page when it is built within the budget", async () => {
    const snapshots = createLandingSnapshots({ wait: manualWait().wait });
    expect((await snapshots.serve("forever-en", async () => page("fresh")))?.body).toBe("fresh");
  });

  it("serves the last good copy when a cold build runs past the budget, then replaces it", async () => {
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ wait: clock.wait });
    await snapshots.serve("forever-en", async () => page("first"));
    let finish!: (response: WebResponse) => void;
    const slow = snapshots.serve("forever-en", () => new Promise((done) => { finish = done; }));
    clock.expire();
    const served = await slow;
    expect(served?.status).toBe(200);
    expect(served?.body).toBe("first");
    expect(served?.headers["cache-control"]).toBe("no-store");
    finish(page("second"));
    await flush();
    const next = snapshots.serve("forever-en", never);
    clock.expire();
    expect((await next)?.body).toBe("second");
  });

  it("keeps the copy on disk, so the first visitor after a restart gets it", async () => {
    const dir = await tempDir();
    await createLandingSnapshots({ dir }).serve("forever-fr", async () => page("avant le redémarrage"));
    await flush();
    const clock = manualWait();
    const afterRestart = createLandingSnapshots({ dir, wait: clock.wait });
    const served = afterRestart.serve("forever-fr", never);
    clock.expire();
    expect((await served)?.body).toBe("avant le redémarrage");
  });

  it("waits for the build when there is no copy, or only an old one", async () => {
    let time = 0;
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ wait: clock.wait, now: () => time, maxAgeMs: 1_000 });
    const noCopy = snapshots.serve("forever-en", () => new Promise((done) => setTimeout(() => done(page("built")), 30)));
    clock.expire();
    expect((await noCopy)?.body).toBe("built");
    time = 5_000;
    const tooOld = snapshots.serve("forever-en", () => new Promise((done) => setTimeout(() => done(page("rebuilt")), 30)));
    clock.expire();
    expect((await tooOld)?.body).toBe("rebuilt");
  });

  it("never keeps an error page, a page that sets a cookie or a binary answer", async () => {
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ wait: clock.wait });
    await snapshots.serve("forever-en", async () => page("down", { status: 502 }));
    await snapshots.serve("forever-en", async () => page("signed", { headers: { "set-cookie": ["a=b"] } }));
    await snapshots.serve("forever-en", async () => page("", { binaryBody: Buffer.from("x") }));
    const served = snapshots.serve("forever-en", () => new Promise((done) => setTimeout(() => done(page("built")), 30)));
    clock.expire();
    expect((await served)?.body).toBe("built");
  });

  it("drop() forgets every copy in memory and on disk (a guild hid its pages or a member hid a profile)", async () => {
    const dir = await tempDir();
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ dir, wait: clock.wait });
    await snapshots.serve("forever-en", async () => page("with a name"));
    await flush();
    expect(await readdir(dir)).toEqual(["forever-en.json"]);
    snapshots.drop();
    await flush();
    await expect(readdir(dir)).rejects.toThrow();
    const served = snapshots.serve("forever-en", () => new Promise((done) => setTimeout(() => done(page("without")), 30)));
    clock.expire();
    expect((await served)?.body).toBe("without");
  });

  it("does not save a build that started before drop()", async () => {
    const clock = manualWait();
    const snapshots = createLandingSnapshots({ wait: clock.wait });
    let finish!: (response: WebResponse) => void;
    const slow = snapshots.serve("forever-en", () => new Promise((done) => { finish = done; }));
    snapshots.drop();
    finish(page("from before"));
    await slow;
    const next = snapshots.serve("forever-en", () => new Promise((done) => setTimeout(() => done(page("after")), 30)));
    clock.expire();
    expect((await next)?.body).toBe("after");
  });

  it("only takes plain keys (no paths into the folder)", async () => {
    const dir = await tempDir();
    const snapshots = createLandingSnapshots({ dir });
    expect((await snapshots.serve("../x", async () => page("ok")))?.body).toBe("ok");
    await flush();
    expect(await readdir(dir)).toEqual([]);
  });
});
