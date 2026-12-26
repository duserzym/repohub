import assert from "node:assert/strict";
import { test } from "node:test";
import { addPart, addStep, count, currentPart, fromPlan, fromReadme, partState, plain, planBody, planFile, planKey, setStep, toMarkdown } from "../src/lib/structure.ts";

test("a README's checklists become parts and steps", () => {
  const s = fromReadme("# Tool\n\n## Install\n\ntext\n\n```md\n- [ ] not a step\n```\n\n## Roadmap\n\n- [x] Loader\n  - [ ] Nested\n* [ ] **Batch** mode\n1. [/] Fit\n\n### Later\n- plain bullet\n- [!] Export\n");
  assert.equal(s.source, "checklist");
  assert.deepEqual(s.parts.map((p) => p.title), ["Roadmap", "Later"]);
  assert.deepEqual(s.parts[0].steps.map((x) => [x.state, x.depth]), [["done", 0], ["next", 1], ["next", 0], ["now", 0]]);
  assert.deepEqual(s.parts[1].steps.map((x) => x.text), ["Export"]);
});
test("without a checklist, the headings are used and the title is dropped", () => {
  const s = fromReadme("# Tool\n\n## Install\n### Mac\n#### Deep\n## Usage\n");
  assert.equal(s.source, "headings");
  assert.deepEqual(s.parts.map((p) => [p.title, p.steps.map((x) => x.text)]), [["Install", ["Mac"]], ["Usage", []]]);
  assert.equal(partState(s.parts[0]), null);
});
test("a README with neither gives nothing", () => {
  assert.deepEqual(fromReadme("# Tool\n\nHello."), { source: "none", parts: [] });
  assert.deepEqual(fromReadme(""), { source: "none", parts: [] });
});
test("a plan survives being saved and read again", () => {
  const md = "## One\n\n- [x] a\n  - [/] b `code`\n- [!] c\n- plain\n\n## Empty\n\n## Two\n\n- [ ] d\n";
  const parts = fromPlan(planFile("Lab/Tool", md));
  assert.equal(toMarkdown(parts), md);
  assert.equal(planBody(planFile("Lab/Tool", md)), md);
  assert.deepEqual(fromPlan(toMarkdown(parts)), parts);
});
test("Windows line endings are read", () => {
  assert.deepEqual(fromReadme("## A\r\n- [x] one\r\n").parts, [{ title: "A", steps: [{ text: "one", state: "done", depth: 0 }] }]);
});
test("part states, counts and the part to open", () => {
  const parts = fromPlan("## A\n- [x] a\n## B\n- [x] b\n- [ ] c\n## C\n- [ ] d\n");
  assert.deepEqual(parts.map(partState), ["done", "now", "next"]);
  assert.deepEqual(count(parts.flatMap((p) => p.steps)), { done: 2, total: 4 });
  assert.equal(currentPart(parts), 1);
  assert.equal(currentPart(setStep(parts, 2, 0, "stuck")), 2);
  assert.equal(currentPart([]), -1);
});
test("adding keeps each entry on one line", () => {
  const p = addStep(addPart([], " ## New\npart "), 0, "x\n## y");
  assert.equal(toMarkdown(p), "## New part\n\n- [ ] x ## y\n");
});
test("names and text", () => {
  assert.equal(planKey("Lab/My.Tool"), "lab--my.tool");
  assert.equal(plain("**Batch** [mode](x.md) in `snake_case` and *now*"), "Batch mode in snake_case and now");
});
