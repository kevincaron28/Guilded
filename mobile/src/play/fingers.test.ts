import { describe, expect, it } from "vitest";
import { Fingers } from "./fingers";
import { directionOf } from "./stick";

/** The thumb steers right (direction 1) from 100, 600. */
function steering(): Fingers {
  const f = new Fingers();
  expect(f.down("0", 100, 600, 0)).toBe("steer");
  f.move("0", 140, 600);
  expect(directionOf(f.stick)).toBe(1);
  return f;
}

describe("the stick and a second finger", () => {
  it("holds while another finger presses the PULL, lifts, and presses it again", () => {
    const f = steering(), held = { ...f.stick };
    for (let press = 0; press < 3; press++) {
      expect(f.down("1", 330, 700, 1000 + press * 300)).toBe("other");
      f.move("1", 334, 702);
      expect(f.stick).toEqual(held);
      // the second finger's own quick lift is no tap of the steering one
      expect(f.up("1", 334, 702, 1080 + press * 300)).toBe(false);
      f.keep(["0"]);
      expect(f.stick).toEqual(held);
    }
    f.move("0", 100, 640);
    expect(directionOf(f.stick)).toBeGreaterThan(1);
    expect(f.up("0", 100, 640, 3000)).toBe(false);
    expect(f.stick.active).toBe(false);
  });

  it("starts for a thumb that lands while another finger is on the PULL", () => {
    const f = new Fingers();
    expect(f.down("0", 330, 700, 0, true)).toBe("other");
    f.move("0", 300, 690);
    expect(f.stick.active).toBe(false);
    expect(f.down("1", 100, 600, 50)).toBe("steer");
    f.move("1", 140, 600);
    expect(f.up("0", 300, 690, 90)).toBe(false);
    f.keep(["1"]);
    expect(directionOf(f.stick)).toBe(1);
  });

  it("gives the stick to the thumb when a finger waits on a PULL that is not ready", () => {
    const f = new Fingers();
    f.down("0", 330, 700, 0, false, true);
    expect(f.down("1", 100, 600, 60)).toBe("steer");
    f.move("0", 340, 720); f.move("1", 140, 600);
    expect(directionOf(f.stick)).toBe(1);
    f.up("0", 340, 720, 200);
    expect(directionOf(f.stick)).toBe(1);
    // but a thumb that steers from there keeps it
    const g = new Fingers();
    g.down("0", 330, 700, 0, false, true); g.move("0", 290, 700);
    expect(g.down("1", 100, 600, 400)).toBe("other");
    expect(directionOf(g.stick)).toBe(9);
  });

  it("follows the thumb's own id when it lifts and lands again under a finger that stays", () => {
    const f = steering();
    f.down("1", 330, 700, 500);
    f.up("0", 140, 600, 900); f.keep(["1"]);
    f.move("1", 300, 700);
    expect(f.stick.active).toBe(false);
    expect(f.down("0", 80, 500, 1200)).toBe("steer");
  });

  it("lets go when the steering finger is gone without a word", () => {
    const f = steering();
    f.keep([]);
    expect(f.stick.active).toBe(false);
    expect(f.down("0", 50, 50, 5000)).toBe("steer");
  });

  it("knows a tap from a steer", () => {
    const f = new Fingers();
    f.down("0", 100, 600, 0);
    expect(f.up("0", 104, 603, 120)).toBe(true);
    f.down("0", 100, 600, 1000);
    expect(f.up("0", 104, 603, 1400)).toBe(false);
    f.down("0", 100, 600, 2000); f.move("0", 150, 600);
    expect(f.up("0", 150, 600, 2100)).toBe(false);
  });

  it("takes up again after a pause, for a thumb that never lifted, and is no tap then", () => {
    const f = steering();
    f.rest();
    expect(f.stick.active).toBe(false);
    f.move("0", 150, 610); f.move("0", 190, 610);
    expect(directionOf(f.stick)).toBe(1);
    const late = new Fingers();
    late.move("0", 100, 600);
    expect(late.stick.active).toBe(true);
    expect(late.up("0", 100, 600, 10)).toBe(false);
  });
});
