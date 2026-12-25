import assert from "node:assert/strict";
import { test } from "node:test";
import { linkAll, linkFor, buildIndex, words } from "../src/lib/links.ts";

const repo = (name, description = "", topics = []) => ({ nameWithOwner: `lab/${name}`, name, description, topics });
const REPOS = [
  repo("Lake_AB", "Shoreline history"), repo("rotor-xy-demagnetizer"), repo("quantitative_column_model"),
  repo("mineral-dish-simulator"), repo("zircon-ages", "U-Pb zircon ages"), repo("zircon-images"), repo("fooPlotter"),
  repo("field-notes", "Offline notebook for sample logging"),
];
const idea = (title, body = "", rest = {}) => ({ slug: "x", title, body, tags: [], ...rest });
const link = (i, repos = REPOS) => linkFor(i, buildIndex(repos));

test("links when the title contains the repository's name", () => {
  const l = link(idea("Lake AB large scale water level problem"));
  assert.deepEqual([l.repo, l.how], ["lab/Lake_AB", "auto"]);
});
test("accepts shortened words and typos", () => {
  assert.equal(link(idea("rotor XY demag module")).repo, "lab/rotor-xy-demagnetizer");
  assert.equal(link(idea("quantitative numerical colunm model")).repo, "lab/quantitative_column_model");
});
test("one shared word is only a suggestion", () => {
  const l = link(idea("Swirling Petri dish", "sorting mineral grains"));
  assert.deepEqual([l.repo, l.how, l.suggestions[0].repo], [null, "open", "lab/mineral-dish-simulator"]);
});
test("equally good repositories are suggested, not picked", () => {
  const l = link(idea("alpha beta study"), [repo("alpha-beta"), { ...repo("alpha-beta"), nameWithOwner: "other/alpha-beta" }]);
  assert.equal(l.how, "open");
  assert.equal(l.suggestions.length, 2);
});
test("unrelated ideas stay unlinked", () => {
  assert.deepEqual(link(idea("Silica gel efficiency")), { repo: null, how: "open", words: [], suggestions: [] });
  assert.equal(link(idea("")).repo, null);
});
test("a repository written out in the note links; a longer name does not", () => {
  assert.equal(link(idea("Colours", "for lab/fooPlotter.")).repo, "lab/fooPlotter");
  assert.equal(link(idea("Colours", "for lab/fooPlotter-old")).repo, null);
});
test("a saved choice always wins", () => {
  assert.equal(link(idea("Lake AB", "", { repo: "none" })).how, "none");
  assert.equal(link(idea("Lake AB", "", { repo: "lab/zircon-ages" })).repo, "lab/zircon-ages");
  assert.equal(linkAll([idea("Lake AB")], REPOS).get("x").how, "auto");
});
test("splits names and joins abbreviations", () => {
  assert.deepEqual(words("fooPlotter"), ["foo", "plotter"]);
  assert.ok(words("U-Pb ages").includes("upb"));
});
