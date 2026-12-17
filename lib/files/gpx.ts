// GPX (Garmin, Strava, Komoot, most watches). Reads the track's timed points.
// Text matching rather than a full XML parser: it runs the same in the
// browser and in tests, and GPX tracks are simple enough.
import { average, maxOf, minOf, elevationGain, haversine, sportFromWord, type FileWorkout } from "./workout";

const tag = (body: string, name: string) => {
  const m = body.match(new RegExp(`<(?:\\w+:)?${name}>\\s*([^<]*?)\\s*</(?:\\w+:)?${name}>`));
  return m ? m[1] : null;
};
const num = (s: string | null) => (s == null || s === "" ? NaN : Number(s));
const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export function parseGpx(xml: string): FileWorkout[] {
  if (!/<gpx[\s>]/i.test(xml)) throw new Error("Not a GPX file");
  const trks = xml.match(/<trk[\s>][\s\S]*?<\/trk>/g) ?? [];
  const device = xml.match(/<gpx[^>]*\screator="([^"]*)"/)?.[1] ?? null;
  const out: FileWorkout[] = [];

  for (const trk of trks) {
    const head = trk.split(/<trkseg[\s>]/)[0];
    const name = tag(head, "name");
    const type = sportFromWord(tag(head, "type"));
    const pts: { t: number; lat: number; lon: number; ele: number; hr: number; cad: number; pw: number }[] = [];
    for (const m of Array.from(trk.matchAll(/<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/g))) {
      const attrs = m[1];
      const body = m[2] ?? "";
      const t = Date.parse(tag(body, "time") ?? "");
      if (Number.isNaN(t)) continue;
      pts.push({
        t,
        lat: num(attrs.match(/lat="([^"]+)"/)?.[1] ?? null),
        lon: num(attrs.match(/lon="([^"]+)"/)?.[1] ?? null),
        ele: num(tag(body, "ele")),
        hr: num(tag(body, "hr")),
        cad: num(tag(body, "cad")),
        pw: num(tag(body, "power")),
      });
    }
    if (pts.length < 2) continue;
    pts.sort((a, b) => a.t - b.t);

    let distance = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (![a.lat, a.lon, b.lat, b.lon].every(Number.isFinite)) continue;
      const d = haversine(a.lat, a.lon, b.lat, b.lon);
      const dt = Math.max(1, (b.t - a.t) / 1000);
      if (d / dt < 100) distance += d; // drop GPS jumps faster than 360 km/h
    }
    const hrs = pts.map((p) => p.hr).filter((n) => n > 20 && n < 250);
    const cads = pts.map((p) => p.cad).filter((n) => n > 0 && n < 300);
    const pws = pts.map((p) => p.pw).filter((n) => n > 0 && n < 3000);
    const start = pts[0].t, end = pts[pts.length - 1].t;
    if (end <= start) continue;

    out.push({
      format: "gpx",
      type,
      environment: type === "run" || type === "bike" || type === "walk" || type === "hike" ? "outdoor" : null,
      title: name ? decode(name).slice(0, 80) : null,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      duration_s: Math.round((end - start) / 1000),
      distance_m: distance > 0 ? Math.round(distance) : null,
      elevation_m: elevationGain(pts.map((p) => p.ele)),
      avg_hr: average(hrs),
      max_hr: hrs.length ? maxOf(hrs) : null,
      avg_power_w: average(pws),
      avg_cadence: average(cads),
      energy_kcal: null, // GPX has no calories
      device: device ? decode(device).slice(0, 60) : null,
    });
  }
  if (!out.length) throw new Error("No timed track found in this GPX file");
  return out;
}
