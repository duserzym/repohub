import assert from "node:assert/strict";
import { test } from "node:test";
import { fixTerms, lostNumbers, sentences, structureNote, tidySpeech, titleFrom, vocabulary } from "../src/lib/md/tidy.ts";
import { Transcript } from "../src/lib/transcript.ts";

const hear = (...e: [string, string, boolean?][]) => {
  const t = new Transcript();
  for (const [k, text, sealed] of e) t.add({ t: k, text, sealed });
  return t.text;
};

test("phrases append, guesses are replaced", () => {
  assert.equal(hear(["partial", "river"], ["partial", "river sand"], ["final", "River sand settles."], ["partial", " it"], ["final", " It settles."]), "River sand settles. It settles.");
});

test("older macOS: growing text is not duplicated", () => {
  assert.equal(hear(["whole", "their"], ["whole", "there are"], ["whole", "There are two layers", true], ["whole", "There are two layers in the cliff", true]), "There are two layers in the cliff");
});

test("older macOS: text before a pause survives a restart", () => {
  assert.equal(hear(["whole", "River sand is common"], ["whole", "River sand is common.", true], ["whole", "It"], ["whole", "It settles over time.", true], ["whole", ""]), "River sand is common. It settles over time.");
  assert.equal(hear(["whole", "strong floods move bigger cobbles"], ["whole", "then"], ["whole", "then model it"]), "strong floods move bigger cobbles then model it");
});

test("spoken commands", () => {
  assert.equal(tidySpeech("New section. Methods. We pick grains. Bullet point feldspar. Bullet point quartz. New paragraph. Done after that today"), "## Methods\n\nWe pick grains.\n\n- Feldspar\n- Quartz\n\nDone after that today.");
  assert.equal(tidySpeech("things to buy bullet point tape bullet point rope next task order them"), "Things to buy\n\n- Tape\n- Rope\n- [ ] Order them");
  assert.equal(tidySpeech("Next numbered item, dissolve. Next numbered item, dry."), "1. Dissolve\n2. Dry");
});

test("command words in ordinary speech stay", () => {
  for (const s of ["We measured a new section of the crust.", "This is a new line of evidence.", "Each bullet point in the paper matters.", "We logged new section at Dover.".replace(" at", " from")]) assert.equal(tidySpeech(s), s);
});

test("fillers and stumbles go, meaning stays", () => {
  assert.equal(tidySpeech("um so the the rock, uh, cools. i think it's, you know, cracking"), "So the rock, cools. I think it's, cracking.");
  assert.equal(tidySpeech("I know that that is true and we had had enough."), "I know that that is true and we had had enough.");
  assert.equal(tidySpeech("pH matters here. δ18O too."), "pH matters here. δ18O too.");
});

test("first, second, third becomes a list", () => {
  assert.equal(tidySpeech("The plan is simple. First, crush the rock. Second, load it. Third, run the XRD. Then we compare."), "The plan is simple.\n\n1. Crush the rock.\n2. Load it.\n3. Run the XRD.\n\nThen we compare.");
});

test("sentences survive abbreviations and decimals", () => {
  assert.deepEqual(sentences("Use e.g. quartz sand at 3.5 M. See Smith et al. for details. We used U. S. samples."), ["Use e.g. quartz sand at 3.5 M. See Smith et al. for details.", "We used U. S. samples."]);
});

test("long dictation is split into paragraphs without losing words", () => {
  const s = "Rain falls. It drains. That moves sand. We see it weekly. However nobody has mapped it. We could film it. We could time it. Then we publish.";
  const out = tidySpeech(s);
  assert.ok(out.includes("\n\n"));
  assert.equal(out.replace(/\s+/g, " "), s);
});

test("offline structure moves questions and to-dos, touches nothing structured", () => {
  assert.equal(structureNote("River sand settles. Why does it move? We need to film the river."), "River sand settles.\n\n## Open questions\n\n- Why does it move?\n\n## Next steps\n\n- [ ] Film the river");
  const md = "## A\n\n```python\nx = 1\n```\n\n| a | b |\n| --- | --- |";
  assert.equal(structureNote(md), md);
});

test("titles", () => {
  assert.deepEqual(titleFrom("River flood map. Floods move bigger cobbles downstream."), { title: "River flood map", body: "Floods move bigger cobbles downstream." });
  assert.deepEqual(titleFrom("pocket GPS rock hammer"), { title: "Pocket GPS rock hammer", body: "" });
  const long = titleFrom("going back to the coast, how do we explain the missing layers in the cliff section?");
  assert.equal(long.title, "Going back to the coast");
  assert.match(long.body, /missing layers/);
});

test("lost numbers", () => {
  assert.deepEqual(lostNumbers("Depth 200-400 at 1,250 m, 3.5 M", "- 1250 m\n- 200–400 depth"), ["3.5"]);
  assert.deepEqual(lostNumbers("use 5 grains", "1. use five grains"), ["5"]);
});

test("vocabulary prefers names and technical terms", () => {
  const v = vocabulary(["XRD scans of the Mount Rainier and plagioclase. The map is old."], ["Field GPS"]);
  assert.equal(v[0], "Field GPS");
  for (const w of ["Rainier", "plagioclase"]) assert.ok(v.includes(w), w);
  assert.ok(!v.includes("The") && !v.includes("map"));
});

test("known terms are repaired, ordinary words are not swapped", () => {
  const v = ["plagioclase", "XRD", "particles", "feldspar"];
  assert.equal(fixTerms("the plagio clase and xrd dates", v), "the plagioclase and XRD dates");
  assert.equal(fixTerms("Plagio clase first. One particle moves, some times.", v), "Plagioclase first. One particle moves, some times.");
});
