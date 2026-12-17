// TCX (Garmin Training Center; also exported by TrainingPeaks, Zwift and others).
// Lap totals are used where the file has them; track points fill the gaps.
import { average, maxOf, minOf, elevationGain, sportFromWord, type FileWorkout } from "./workout";

const first = (body: string, re: RegExp) => body.match(re)?.[1] ?? null;
const num = (s: string | null) => (s == null || s === "" ? NaN : Number(s));
const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export function parseTcx(xml: string): FileWorkout[] {
  if (!/<TrainingCenterDatabase[\s>]/.test(xml)) throw new Error("Not a TCX file");
  const out: FileWorkout[] = [];

  for (const am of Array.from(xml.matchAll(/<Activity\b([^>]*)>([\s\S]*?)<\/Activity>/g))) {
    const sportAttr = first(am[1], /Sport="([^"]*)"/);
    const body = am[2];
    const type = sportAttr === "Biking" ? "bike" : sportAttr === "Running" ? "run" : sportFromWord(sportAttr === "Other" ? null : sportAttr);
    const device = first(body, /<Creator\b[\s\S]*?<Name>([^<]*)<\/Name>/);

    let timer = 0, lapDistance = 0, hasLapDistance = false;
    let hrWeighted = 0, hrTime = 0, lapMaxHr = NaN, calories = 0;
    let lapStart = NaN;
    const times: number[] = [], alts: number[] = [], hrs: number[] = [], cads: number[] = [], pws: number[] = [];
    let positions = 0, lastTrackDistance = NaN;

    for (const lm of Array.from(body.matchAll(/<Lap\b([^>]*)>([\s\S]*?)<\/Lap>/g))) {
      const st = Date.parse(first(lm[1], /StartTime="([^"]*)"/) ?? "");
      if (!Number.isNaN(st) && (Number.isNaN(lapStart) || st < lapStart)) lapStart = st;
      const lap = lm[2];
      const head = lap.split(/<Track[\s>]/)[0];
      const t = num(first(head, /<TotalTimeSeconds>([^<]*)</));
      if (t > 0) timer += t;
      const d = num(first(head, /<DistanceMeters>([^<]*)</));
      if (d >= 0) { lapDistance += d; hasLapDistance = true; }
      const ahr = num(first(head, /<AverageHeartRateBpm>\s*<Value>([^<]*)</));
      if (ahr > 0 && t > 0) { hrWeighted += ahr * t; hrTime += t; }
      const mhr = num(first(head, /<MaximumHeartRateBpm>\s*<Value>([^<]*)</));
      if (mhr > 0 && !(mhr <= lapMaxHr)) lapMaxHr = mhr;
      const kcal = num(first(head, /<Calories>([^<]*)</));
      if (kcal > 0) calories += kcal;

      for (const tp of Array.from(lap.matchAll(/<Trackpoint>([\s\S]*?)<\/Trackpoint>/g))) {
        const p = tp[1];
        const time = Date.parse(first(p, /<Time>([^<]*)</) ?? "");
        if (!Number.isNaN(time)) times.push(time);
        if (/<Position>/.test(p)) positions++;
        const alt = num(first(p, /<AltitudeMeters>([^<]*)</));
        if (Number.isFinite(alt)) alts.push(alt);
        const hr = num(first(p, /<HeartRateBpm>\s*<Value>([^<]*)</));
        if (hr > 20 && hr < 250) hrs.push(hr);
        const cad = num(first(p, /<(?:Cadence|(?:\w+:)?RunCadence)>([^<]*)</));
        if (cad > 0 && cad < 300) cads.push(cad);
        const pw = num(first(p, /<(?:\w+:)?Watts>([^<]*)</));
        if (pw > 0 && pw < 3000) pws.push(pw);
        const td = num(first(p, /<DistanceMeters>([^<]*)</));
        if (td >= 0) lastTrackDistance = td;
      }
    }

    const start = !Number.isNaN(lapStart) ? lapStart : times.length ? minOf(times) : Date.parse(first(body, /<Id>([^<]*)</) ?? "");
    if (Number.isNaN(start)) continue;
    const lastPoint = times.length ? maxOf(times) : NaN;
    const end = Number.isFinite(lastPoint) && lastPoint > start ? lastPoint : start + timer * 1000;
    const duration = timer > 0 ? timer : (end - start) / 1000;
    if (!(duration > 0)) continue;
    const distance = hasLapDistance && lapDistance > 0 ? lapDistance : lastTrackDistance > 0 ? lastTrackDistance : null;

    // Runs and rides with a distance but no GPS points were on a treadmill or trainer.
    const indoorOutdoor = type === "run" || type === "bike"
      ? (positions === 0 && distance ? "indoor" : positions > 0 ? "outdoor" : null)
      : null;
    // Garmin writes run cadence as strides per minute; double it to steps.
    const cadence = average(cads);

    out.push({
      format: "tcx",
      type,
      environment: indoorOutdoor,
      title: null,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
      duration_s: Math.round(duration),
      distance_m: distance,
      elevation_m: elevationGain(alts),
      avg_hr: hrTime > 0 ? hrWeighted / hrTime : average(hrs),
      max_hr: Number.isFinite(lapMaxHr) ? lapMaxHr : hrs.length ? maxOf(hrs) : null,
      avg_power_w: average(pws),
      avg_cadence: cadence != null && type === "run" && cadence < 120 ? cadence * 2 : cadence,
      energy_kcal: calories > 0 ? calories : null,
      device: device ? decode(device).slice(0, 60) : null,
    });
  }
  if (!out.length) throw new Error("No activity found in this TCX file");
  return out;
}
