// macOS: speaks sentences with the system voice, runs them through the speech
// helper and reports the word error rate per engine. Fails if the helper can't
// start or if an engine that works on this Mac hears badly.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const bin = new URL("../src-tauri/binaries/repohub-voice-universal-apple-darwin", import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), "voice-"));

const helper = (args, input) => {
  const r = spawnSync(bin, args, { input, encoding: "utf8", timeout: 180_000 });
  const events = r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  if (!events.some((e) => e.t === "done")) throw new Error(`helper ${args[0]} died: ${r.signal ?? r.status} ${r.stderr.slice(-800)}`);
  return events;
};

console.log("libraries:\n" + execFileSync("otool", ["-L", bin], { encoding: "utf8" }).split("\n").filter((l) => /FoundationModels|Speech|Concurrency/.test(l)).join("\n"));
console.log("probe:", JSON.stringify(helper(["probe"], "")));

const WORDS = ["basalt", "olivine", "plagioclase", "obsidian", "Yellowstone", "stratigraphy", "seismometer", "Mount Rainier"];
const SAMPLES = [
  "How do we label olivine and plagioclase in thin section photos, now that we have a good camera on the microscope?",
  "A small weather station could log rain and wind near the seismometer. Build it from cheap parts. Then compare the noise with the wind speed.",
  "Field notebooks get lost. Photos have no scale. Make an app that keeps the notes, the photos and the location together.",
  "The lava flows near Mount Rainier are mostly andesite, and the glass at Yellowstone is obsidian.",
];

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
function errors(ref, hyp) {
  let row = hyp.map((_, i) => i + 1);
  row.unshift(0);
  ref.forEach((r, i) => {
    const next = [i + 1];
    hyp.forEach((h, j) => next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (r === h ? 0 : 1))));
    row = next;
  });
  return row.at(-1);
}

let bad = 0;
for (const engine of ["transcriber", "dictation"]) {
  let wrong = 0, total = 0, ms = 0, failed = null;
  for (const [i, text] of SAMPLES.entries()) {
    const wav = join(dir, `${i}.aiff`);
    execFileSync("say", ["-o", wav, text]);
    const t0 = Date.now();
    const ev = helper(["file", wav], JSON.stringify({ locale: "en-US", words: WORDS, engine }) + "\n");
    const err = ev.find((e) => e.t === "error");
    if (err) { failed = err; break; }
    ms += Date.now() - t0;
    const heard = ev.filter((e) => e.t === "final").map((e) => e.text).join(" ");
    const ref = norm(text);
    wrong += errors(ref, norm(heard));
    total += ref.length;
    console.log(`  [${engine}] ${heard.trim()}`);
  }
  if (failed) console.log(`${engine}: not available here (${failed.code}: ${failed.message})`);
  else {
    const wer = wrong / total;
    console.log(`${engine}: word error rate ${(wer * 100).toFixed(1)}%, ${(ms / SAMPLES.length / 1000).toFixed(1)} s per sample`);
    if (wer > 0.25) bad++;
  }
}
process.exit(bad ? 1 : 0);
