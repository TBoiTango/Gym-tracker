import { describe, expect, it } from "vitest";
import { gzipSync } from "node:zlib";
import { parseGpx } from "@/lib/files/gpx";
import { parseTcx } from "@/lib/files/tcx";
import { parseFit, mapFitSport } from "@/lib/files/fit";
import { readWorkoutFile } from "@/lib/files/index";
import { elevationGain, fileExternalId, parseFileBatch, sportFromWord, toFileActivityRow, type FileWorkout } from "@/lib/files/workout";

const GPX = `<?xml version="1.0"?>
<gpx creator="StravaGPX" version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
 <trk><name>Morning Run &amp; Coffee</name><type>9</type><trkseg>
  <trkpt lat="33.0000" lon="-117.0000"><ele>10</ele><time>2026-11-20T14:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr><gpxtpx:cad>85</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions></trkpt>
  <trkpt lat="33.0045" lon="-117.0000"><ele>20</ele><time>2026-11-20T14:02:30Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>150</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
  <trkpt lat="33.0090" lon="-117.0000"><ele>15</ele><time>2026-11-20T14:05:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>160</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
  <trkpt lat="40.0000" lon="-117.0000"><time>2026-11-20T14:05:01Z</time></trkpt>
 </trkseg></trk></gpx>`;

const TCX = `<?xml version="1.0"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
 <Activities><Activity Sport="Biking"><Id>2026-11-21T15:00:00Z</Id>
  <Lap StartTime="2026-11-21T15:00:00Z"><TotalTimeSeconds>1800</TotalTimeSeconds><DistanceMeters>15000</DistanceMeters><Calories>400</Calories>
   <AverageHeartRateBpm><Value>130</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>150</Value></MaximumHeartRateBpm>
   <Track><Trackpoint><Time>2026-11-21T15:00:00Z</Time><DistanceMeters>0</DistanceMeters><Cadence>88</Cadence><Extensions><ns3:TPX><ns3:Watts>200</ns3:Watts></ns3:TPX></Extensions></Trackpoint>
   <Trackpoint><Time>2026-11-21T15:30:00Z</Time><DistanceMeters>15000</DistanceMeters><Cadence>92</Cadence><Extensions><ns3:TPX><ns3:Watts>220</ns3:Watts></ns3:TPX></Extensions></Trackpoint></Track></Lap>
  <Lap StartTime="2026-11-21T15:30:00Z"><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>5000</DistanceMeters><Calories>150</Calories>
   <AverageHeartRateBpm><Value>160</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>170</Value></MaximumHeartRateBpm></Lap>
  <Creator><Name>Zwift</Name></Creator>
 </Activity></Activities></TrainingCenterDatabase>`;

// ── A tiny FIT writer, just enough to build test files ────────────────────
const FIT_EPOCH_S = 631_065_600;
const fitTs = (iso: string) => Date.parse(iso) / 1000 - FIT_EPOCH_S;
type F = [num: number, base: number, size: number, value: number];
function fitFile(messages: { local: number; global: number; fields: F[] }[], extra?: (b: number[]) => void): ArrayBuffer {
  const body: number[] = [];
  const push = (n: number, size: number) => { for (let i = 0; i < size; i++) body.push((n >>> (8 * i)) & 0xff); };
  const defined = new Set<string>();
  for (const m of messages) {
    const key = `${m.local}:${m.global}:${m.fields.map((f) => f[0]).join(",")}`;
    if (!defined.has(key)) {
      body.push(0x40 | m.local, 0, 0); push(m.global, 2); body.push(m.fields.length);
      for (const [num, base, size] of m.fields) body.push(num, size, base);
      defined.add(key);
    }
    body.push(m.local);
    for (const [, , size, value] of m.fields) push(value, size);
  }
  extra?.(body);
  const header = [14, 0x20, 0, 0];
  const out = new Uint8Array(14 + body.length + 2);
  out.set(header, 0);
  new DataView(out.buffer).setUint32(4, body.length, true);
  out.set([0x2e, 0x46, 0x49, 0x54], 8); // ".FIT"
  out.set(body, 14);
  return out.buffer;
}
const U8 = 0x02, U16 = 0x84, U32 = 0x86, ENUM = 0x00;
function session(start: string, sport: number, sub: number, timerS: number, distM: number, extra: F[] = []) {
  const st = fitTs(start);
  return { local: 1, global: 18, fields: [
    [253, U32, 4, st + timerS + 30], [2, U32, 4, st], [5, ENUM, 1, sport], [6, ENUM, 1, sub],
    [7, U32, 4, (timerS + 30) * 1000], [8, U32, 4, timerS * 1000], [9, U32, 4, distM * 100], ...extra,
  ] as F[] };
}
const fileId = { local: 0, global: 0, fields: [[0, ENUM, 1, 4], [1, U16, 2, 1]] as F[] };

describe("GPX", () => {
  it("reads a Strava track: type, name, distance, HR, climbing; drops GPS jumps", () => {
    const [w] = parseGpx(GPX);
    expect(w.type).toBe("run");
    expect(w.title).toBe("Morning Run & Coffee");
    expect(w.environment).toBe("outdoor");
    expect(w.duration_s).toBe(301);
    expect(w.distance_m).toBeGreaterThan(990);
    expect(w.distance_m).toBeLessThan(1010); // the 780 km jump is ignored
    expect(w.elevation_m).toBe(10);
    expect(w.avg_hr).toBe(150);
    expect(w.max_hr).toBe(160);
    expect(w.avg_power_w).toBeNull();
    expect(w.device).toBe("StravaGPX");
  });
  it("leaves the type unknown when the file has none", () => {
    const [w] = parseGpx(GPX.replace("<type>9</type>", ""));
    expect(w.type).toBeNull();
  });
  it("handles a long ride (60,000 points) quickly", () => {
    const t0 = Date.parse("2026-11-20T06:00:00Z");
    const pts = Array.from({ length: 60_000 }, (_, i) => `<trkpt lat="${33 + i * 0.00005}" lon="-117"><ele>${100 + (i % 400)}</ele><time>${new Date(t0 + i * 1000).toISOString()}</time><extensions><hr>${120 + (i % 40)}</hr></extensions></trkpt>`).join("");
    const started = Date.now();
    const [w] = parseGpx(`<gpx creator="x"><trk><type>cycling</type><trkseg>${pts}</trkseg></trk></gpx>`);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(w.type).toBe("bike");
    expect(w.duration_s).toBe(59_999);
    expect(w.max_hr).toBe(159);
  });
  it("rejects files without a timed track", () => {
    expect(() => parseGpx(`<gpx><wpt lat="1" lon="1"/></gpx>`)).toThrow(/No timed track/);
    expect(() => parseGpx(`<foo/>`)).toThrow(/Not a GPX/);
  });
});

describe("TCX", () => {
  it("sums laps, time-weights heart rate and spots a trainer ride", () => {
    const [w] = parseTcx(TCX);
    expect(w.type).toBe("bike");
    expect(w.environment).toBe("indoor"); // distance but no GPS positions
    expect(w.duration_s).toBe(2400);
    expect(w.distance_m).toBe(20000);
    expect(w.avg_hr).toBeCloseTo((130 * 1800 + 160 * 600) / 2400);
    expect(w.max_hr).toBe(170);
    expect(w.avg_power_w).toBe(210);
    expect(w.avg_cadence).toBe(90);
    expect(w.device).toBe("Zwift");
    expect(w.energy_kcal).toBe(550);
    expect(w.start).toBe("2026-11-21T15:00:00.000Z");
  });
});

describe("FIT", () => {
  it("reads a session summary", () => {
    const buf = fitFile([fileId, session("2026-11-22T13:00:00Z", 1, 0, 3000, 10000, [[16, U8, 1, 145], [17, U8, 1, 172], [18, U8, 1, 85], [22, U16, 2, 120], [11, U16, 2, 612]])]);
    const [w] = parseFit(buf);
    expect(w).toMatchObject({
      format: "fit", type: "run", start: "2026-11-22T13:00:00.000Z", end: "2026-11-22T13:50:30.000Z",
      duration_s: 3000, distance_m: 10000, avg_hr: 145, max_hr: 172, avg_cadence: 170, elevation_m: 120, energy_kcal: 612, device: "Garmin",
    });
  });
  it("splits a multisport (brick) file into legs and skips transitions", () => {
    const buf = fitFile([
      fileId,
      session("2026-11-23T13:00:00Z", 2, 7, 3600, 30000),
      session("2026-11-23T14:01:00Z", 3, 0, 60, 0),
      session("2026-11-23T14:02:00Z", 1, 0, 1200, 4000),
    ]);
    const ws = parseFit(buf);
    expect(ws.map((w) => [w.type, w.environment])).toEqual([["bike", "outdoor"], ["run", null]]);
  });
  it("treats FIT's 'invalid' markers as missing, not zero", () => {
    const buf = fitFile([session("2026-11-24T13:00:00Z", 5, 17, 1800, 1500, [[16, U8, 1, 0xff], [20, U16, 2, 0xffff]])]);
    const [w] = parseFit(buf);
    expect(w.type).toBe("swim");
    expect(w.environment).toBe("pool");
    expect(w.avg_hr).toBeNull();
    expect(w.avg_power_w).toBeNull();
    expect(w.device).toBeNull();
  });
  it("falls back to records when there is no session", () => {
    const t0 = fitTs("2026-11-25T13:00:00Z");
    const rec = (dt: number, hr: number, dist: number) => ({ local: 2, global: 20, fields: [[253, U32, 4, t0 + dt], [3, U8, 1, hr], [5, U32, 4, dist * 100]] as F[] });
    const sport = { local: 3, global: 12, fields: [[0, ENUM, 1, 2], [1, ENUM, 1, 6]] as F[] };
    const [w] = parseFit(fitFile([sport, rec(0, 120, 0), rec(600, 140, 5000), rec(1200, 160, 10000)]));
    expect(w).toMatchObject({ type: "bike", environment: "indoor", duration_s: 1200, distance_m: 10000, avg_hr: 140, max_hr: 160 });
  });
  it("handles compressed-timestamp records", () => {
    const t0 = fitTs("2026-11-25T13:00:00Z");
    const buf = fitFile(
      [{ local: 2, global: 20, fields: [[253, U32, 4, t0], [3, U8, 1, 120]] as F[] }, { local: 3, global: 20, fields: [[3, U8, 1, 130]] as F[] }],
      (b) => { b.push(0x80 | (3 << 5) | ((t0 + 10) & 0x1f), 150); },
    );
    const [w] = parseFit(buf);
    expect(w.duration_s).toBe(10);
    expect(w.max_hr).toBe(150);
  });
  it("rejects non-FIT data", () => {
    expect(() => parseFit(new Uint8Array(20).buffer)).toThrow(/Not a FIT/);
  });
  it("maps sports", () => {
    expect(mapFitSport(10, 20)?.type).toBe("strength");
    expect(mapFitSport(10, 43)?.type).toBe("mobility");
    expect(mapFitSport(5, 18)).toEqual({ type: "swim", environment: "open_water" });
    expect(mapFitSport(3, 0)).toBeNull();
    expect(mapFitSport(99, 0)?.type).toBe("other");
  });
});

describe("readWorkoutFile", () => {
  it("detects the format from content and opens .gz files", async () => {
    const gz = gzipSync(Buffer.from(GPX));
    const ws = await readWorkoutFile("activity.gpx.gz", gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength));
    expect(ws[0].format).toBe("gpx");
    const tcx = new TextEncoder().encode(TCX);
    expect((await readWorkoutFile("ride.xml", tcx.buffer))[0].format).toBe("tcx");
    await expect(readWorkoutFile("notes.txt", new TextEncoder().encode("hello").buffer)).rejects.toThrow(/Not a FIT, GPX or TCX/);
  });
});

describe("rows and checks", () => {
  const base: FileWorkout = {
    format: "fit", type: "run", environment: "pool", title: null, start: "2026-11-22T13:00:42Z", end: "2026-11-22T13:50:00Z",
    duration_s: 2958.4, distance_m: 0, elevation_m: 12.4, avg_hr: 300, max_hr: 171.6, avg_power_w: null, avg_cadence: 170, energy_kcal: 0, device: "Garmin",
  };
  it("builds a row: zeros and impossible values become null, ids are stable to the minute", () => {
    const r = toFileActivityRow({ ...base, type: "run" });
    expect(r).toMatchObject({
      title: "Run", environment: null, duration_s: 2958, distance_m: null, energy_kcal: null, elevation_m: 12, avg_hr: null, max_hr: 172,
      source: "import:file", external_id: "run:2026-11-22T13:00", notes: "Imported from a FIT file (Garmin)",
    });
    expect(fileExternalId("run", "2026-11-22T13:00:05Z")).toBe(r.external_id);
  });
  it("drops distance for strength", () => {
    expect(toFileActivityRow({ ...base, type: "strength", distance_m: 500 }).distance_m).toBeNull();
  });
  it("validates what the browser sends", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    const good = { ...base };
    const { workouts, rejected } = parseFileBatch({ workouts: [
      good,
      { ...good, type: null },                                      // type not chosen
      { ...good, start: "2027-06-01T00:00:00Z", end: "2027-06-01T01:00:00Z" }, // future
      { ...good, end: "2026-11-22T12:00:00Z" },                     // ends before it starts
      { ...good, format: "csv" },
      { ...good, avg_hr: "150" },
    ] }, now);
    expect(workouts).toHaveLength(1);
    expect(rejected).toEqual([1, 2, 3, 4, 5]);
    expect(() => parseFileBatch({ nope: 1 })).toThrow();
    expect(() => parseFileBatch({ workouts: new Array(51).fill(good) })).toThrow(/at most 50/);
  });
  it("helpers", () => {
    expect(elevationGain([0, 1, 2, 1, 5, 4, 10])).toBe(10);
    expect(elevationGain([5])).toBeNull();
    expect(sportFromWord("cycling")).toBe("bike");
    expect(sportFromWord("Running")).toBe("run");
    expect(sportFromWord("1")).toBe("bike");
    expect(sportFromWord("kayaking")).toBeNull();
  });
});
