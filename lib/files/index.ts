// Read a workout file of any supported kind. Runs in the browser.
import { parseFit } from "./fit";
import { parseGpx } from "./gpx";
import { parseTcx } from "./tcx";
import type { FileWorkout } from "./workout";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const ACCEPT = ".fit,.gpx,.tcx,.gz";

async function gunzip(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === "undefined") throw new Error("This browser can't open .gz files; unzip it first");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** Parse the bytes of one file. Throws an Error with a readable message. */
export async function readWorkoutFile(name: string, data: ArrayBuffer): Promise<FileWorkout[]> {
  if (data.byteLength > MAX_FILE_BYTES) throw new Error("File is larger than 50 MB");
  let bytes = data;
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] === 0x1f && head[1] === 0x8b) bytes = await gunzip(bytes);

  const u8 = new Uint8Array(bytes);
  const isFit = u8.length >= 12 && String.fromCharCode(u8[8], u8[9], u8[10], u8[11]) === ".FIT";
  if (isFit) return parseFit(bytes);

  const text = new TextDecoder().decode(bytes.slice(0, Math.min(bytes.byteLength, 4096)));
  if (/<gpx[\s>]/i.test(text)) return parseGpx(new TextDecoder().decode(bytes));
  if (/<TrainingCenterDatabase[\s>]/.test(text)) return parseTcx(new TextDecoder().decode(bytes));
  const ext = name.toLowerCase().replace(/\.gz$/, "").split(".").pop();
  throw new Error(ext === "fit" ? "This FIT file is damaged" : "Not a FIT, GPX or TCX workout file");
}
