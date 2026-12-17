// FIT (Garmin, Wahoo, COROS, Suunto, Zwift, Polar…): the binary format most
// watches and bike computers record. A small reader for the messages we need:
// session summaries (one per sport, so a multisport/brick file gives several)
// and, if a file has no session message, its raw records.
//
// Format reference: the FIT SDK's protocol description (public).
import type { Environment } from "@/lib/health/apple";
import type { ActivityType } from "@/lib/activity-types";
import { average, maxOf, minOf, type FileWorkout } from "./workout";

const FIT_EPOCH_S = 631_065_600; // 1989-12-31T00:00:00Z

const MANUFACTURERS: Record<number, string> = {
  1: "Garmin", 23: "Suunto", 32: "Wahoo", 123: "Polar", 260: "Zwift", 294: "COROS", 255: "Unknown device",
};

type FieldDef = { num: number; size: number; base: number };
type Def = { little: boolean; global: number; fields: FieldDef[]; devBytes: number };
type Msg = Record<number, number | null>;

/** Read one numeric field; null for FIT's "invalid" markers and for types we don't need. */
function readField(view: DataView, off: number, f: FieldDef, little: boolean): number | null {
  const t = f.base & 0x1f;
  const sizes: Record<number, number> = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 8: 4, 9: 8, 10: 1, 11: 2, 12: 4, 13: 1 };
  if (sizes[t] !== f.size) return null; // arrays and strings: not needed
  let v: number;
  switch (t) {
    case 0: case 2: case 13: v = view.getUint8(off); return v === 0xff ? null : v;
    case 10: v = view.getUint8(off); return v === 0 ? null : v;
    case 1: v = view.getInt8(off); return v === 0x7f ? null : v;
    case 3: v = view.getInt16(off, little); return v === 0x7fff ? null : v;
    case 4: v = view.getUint16(off, little); return v === 0xffff ? null : v;
    case 11: v = view.getUint16(off, little); return v === 0 ? null : v;
    case 5: v = view.getInt32(off, little); return v === 0x7fffffff ? null : v;
    case 6: v = view.getUint32(off, little); return v === 0xffffffff ? null : v;
    case 12: v = view.getUint32(off, little); return v === 0 ? null : v;
    case 8: v = view.getFloat32(off, little); return Number.isFinite(v) ? v : null;
    case 9: v = view.getFloat64(off, little); return Number.isFinite(v) ? v : null;
    default: return null;
  }
}

type Decoded = { sessions: Msg[]; records: Msg[]; sports: Msg[]; fileId: Msg | null };

export function decodeFit(buf: ArrayBuffer): Decoded {
  const view = new DataView(buf);
  if (buf.byteLength < 14) throw new Error("Not a FIT file");
  const headerSize = view.getUint8(0);
  const sig = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if ((headerSize !== 12 && headerSize !== 14) || sig !== ".FIT") throw new Error("Not a FIT file");
  const dataSize = view.getUint32(4, true);
  const endOfData = Math.min(buf.byteLength, headerSize + dataSize);

  const defs = new Map<number, Def>();
  const out: Decoded = { sessions: [], records: [], sports: [], fileId: null };
  let off = headerSize;
  let lastTs = 0;

  while (off < endOfData) {
    const h = view.getUint8(off++);
    let local: number;
    let compressedTs: number | null = null;

    if (h & 0x80) {
      // Compressed-timestamp data message.
      local = (h >> 5) & 0x03;
      const offset = h & 0x1f;
      let ts = (lastTs & ~0x1f) + offset;
      if (offset < (lastTs & 0x1f)) ts += 0x20;
      compressedTs = ts;
    } else if (h & 0x40) {
      // Definition message.
      local = h & 0x0f;
      const hasDev = (h & 0x20) !== 0;
      if (off + 5 > endOfData) break;
      const little = view.getUint8(off + 1) === 0;
      const global = view.getUint16(off + 2, little);
      const n = view.getUint8(off + 4);
      off += 5;
      const fields: FieldDef[] = [];
      for (let i = 0; i < n; i++) {
        if (off + 3 > endOfData) throw new Error("This FIT file is damaged");
        fields.push({ num: view.getUint8(off), size: view.getUint8(off + 1), base: view.getUint8(off + 2) });
        off += 3;
      }
      let devBytes = 0;
      if (hasDev) {
        const nd = view.getUint8(off++);
        for (let i = 0; i < nd; i++) { devBytes += view.getUint8(off + 1); off += 3; }
      }
      defs.set(local, { little, global, fields, devBytes });
      continue;
    } else {
      local = h & 0x0f;
    }

    const def = defs.get(local);
    if (!def) throw new Error("This FIT file is damaged");
    const size = def.fields.reduce((s, f) => s + f.size, 0) + def.devBytes;
    if (off + size > endOfData) break;
    const wanted = def.global === 18 || def.global === 20 || def.global === 12 || def.global === 0;
    const msg: Msg = {};
    let p = off;
    for (const f of def.fields) {
      if (wanted || f.num === 253) msg[f.num] = readField(view, p, f, def.little);
      p += f.size;
    }
    off += size;
    if (compressedTs != null) msg[253] = compressedTs;
    if (typeof msg[253] === "number") lastTs = msg[253] as number;

    if (def.global === 18) out.sessions.push(msg);
    else if (def.global === 20) out.records.push(msg);
    else if (def.global === 12) out.sports.push(msg);
    else if (def.global === 0 && !out.fileId) out.fileId = msg;
  }
  return out;
}

/** FIT sport + sub-sport → our type and setting. Transition legs return null (skipped). */
export function mapFitSport(sport: number | null, sub: number | null): { type: ActivityType; environment: Environment | null } | null {
  switch (sport) {
    case 1: // running
      return { type: "run", environment: sub === 1 || sub === 45 || sub === 58 ? "indoor" : sub === 2 || sub === 3 || sub === 4 ? "outdoor" : null };
    case 2: // cycling
      return { type: "bike", environment: sub === 5 || sub === 6 || sub === 58 ? "indoor" : sub === 7 || sub === 8 || sub === 11 || sub === 13 ? "outdoor" : null };
    case 3: return null; // transition
    case 5: // swimming
      return { type: "swim", environment: sub === 17 ? "pool" : sub === 18 ? "open_water" : null };
    case 6: case 7: case 9: return { type: "sports", environment: null }; // basketball, soccer, American football
    case 15: return { type: "row", environment: sub === 14 ? "indoor" : null };
    case 31: return { type: "climb", environment: null };
    case 11: return { type: "walk", environment: sub === 27 ? "indoor" : null };
    case 17: return { type: "hike", environment: "outdoor" };
    case 4: // fitness equipment
    case 10: // training
      if (sub === 20) return { type: "strength", environment: null };
      if (sub === 14) return { type: "row", environment: "indoor" };
      if (sub === 44) return { type: "pilates", environment: null };
      if (sub === 19 || sub === 43) return { type: "mobility", environment: null };
      if (sub === 62) return { type: "crossfit", environment: null }; // HIIT
      return { type: "other", environment: sport === 4 ? "indoor" : null };
    default:
      return { type: "other", environment: null };
  }
}

const toIso = (fitTs: number) => new Date((fitTs + FIT_EPOCH_S) * 1000).toISOString();

export function parseFit(buf: ArrayBuffer): FileWorkout[] {
  const d = decodeFit(buf);
  const man = d.fileId?.[1];
  const device = man != null ? MANUFACTURERS[man] ?? null : null;
  const out: FileWorkout[] = [];

  for (const s of d.sessions) {
    const mapped = mapFitSport(s[5] ?? null, s[6] ?? null);
    if (!mapped) continue;
    const startTs = s[2];
    const elapsed = s[7] != null ? s[7] / 1000 : null;
    const timer = s[8] != null ? s[8] / 1000 : null;
    const duration = timer ?? elapsed;
    if (startTs == null || !duration || duration <= 0) continue;
    const endTs = s[253] != null && s[253] > startTs ? s[253] : startTs + (elapsed ?? duration);
    const cadence = s[18];
    out.push({
      format: "fit",
      ...mapped,
      title: null,
      start: toIso(startTs),
      end: toIso(endTs),
      duration_s: Math.round(duration),
      distance_m: s[9] != null ? s[9] / 100 : null,
      elevation_m: s[22] ?? null,
      avg_hr: s[16] ?? null,
      max_hr: s[17] ?? null,
      avg_power_w: s[20] ?? null,
      // FIT stores run cadence as strides per minute; double it to steps.
      avg_cadence: cadence == null ? null : mapped.type === "run" ? cadence * 2 : cadence,
      energy_kcal: s[11] ?? null, // total_calories
      device,
    });
  }

  // No session message (some older or third-party files): summarise the records.
  if (!d.sessions.length && d.records.length >= 2) {
    const ts = d.records.map((r) => r[253]).filter((n): n is number => typeof n === "number");
    const sport = d.sports[0];
    const mapped = mapFitSport(sport?.[0] ?? null, sport?.[1] ?? null) ?? { type: "other" as ActivityType, environment: null };
    if (ts.length >= 2) {
      const start = minOf(ts), end = maxOf(ts);
      const hrs = d.records.map((r) => r[3]).filter((n): n is number => typeof n === "number" && n > 20 && n < 250);
      const dists = d.records.map((r) => r[5]).filter((n): n is number => typeof n === "number");
      const pws = d.records.map((r) => r[7]).filter((n): n is number => typeof n === "number" && n > 0 && n < 3000);
      if (end > start) {
        out.push({
          format: "fit",
          type: sport ? mapped.type : null,
          environment: mapped.environment,
          title: null,
          start: toIso(start),
          end: toIso(end),
          duration_s: end - start,
          distance_m: dists.length ? maxOf(dists) / 100 : null,
          elevation_m: null,
          avg_hr: average(hrs),
          max_hr: hrs.length ? maxOf(hrs) : null,
          avg_power_w: average(pws),
          avg_cadence: null,
          energy_kcal: null,
          device,
        });
      }
    }
  }
  if (!out.length) throw new Error("No workout found in this FIT file");
  return out;
}
