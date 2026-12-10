// QR modules as runs of dark cells, for QrCode.tsx (kept apart from React Native so tests can load it).
import qrcode from "qrcode-generator";

/** The dark runs of each row: [start, length] pairs. Exported for tests. */
export function qrRuns(text: string): { size: number; rows: [number, number][][] } {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const rows: [number, number][][] = [];
  for (let r = 0; r < size; r++) {
    const runs: [number, number][] = [];
    for (let c = 0; c < size; c++) {
      if (!qr.isDark(r, c)) continue;
      const last = runs[runs.length - 1];
      if (last && last[0] + last[1] === c) last[1]++;
      else runs.push([c, 1]);
    }
    rows.push(runs);
  }
  return { size, rows };
}
