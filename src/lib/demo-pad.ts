import { IDEAS_REPO, serialize, type Idea, type IdeaPad, type IdeaStatus } from "./ideas";
import { fromPlan, planFile, planKey, toMarkdown } from "./structure";

// Sample Idea Pad and project plans, for exploring without signing in.

/** Each part is "title|step|step"; a step starts with its state: + done, > doing now, - next, ! stuck. */
const PLANS: Record<string, string[]> = {
  "tims-data-reduction": ["Read the runs|+Load the lab's file format|+Check each run for gaps|+Skip bad cycles", "Correct the ratios|+Blank correction|>Fractionation correction for Pb|-Isobaric interference", "Uncertainty|-Propagate errors|-Compare with standards", "Report|-Tables for the paper|-Figures|-Batch mode"],
  "zircon-upb-ages": ["Ages|+Decay constants|+206Pb/238U ages|+Discordance filter", "Concordia plot|+Curve and axes|>Error ellipses|-Export to SVG", "Documentation|+Example data|-Method notes"],
  "icpms-trace-pipeline": ["Import|+Read laser logs|+Match spots to samples", "Calibrate|+Drift correction|>Internal standard|-Detection limits", "Field work|-Template for new samples|-Quick look on a laptop"],
  "isotope-dilution-calc": ["Spike calibration|+Enter spike data|+Solve for concentration", "Calculator|+Sample weights|>Missing spike values|-Unit checks", "Release|-Export results|-User guide"],
  "paleomag-apwp-viewer": ["Pole data|+Import poles|+Filter by age", "Globe view|+Draw the path|>Smooth dragging|-Confidence circles", "First release|-Compare two plates|-Share a view|-Help page"],
  "seismic-tomo-notebooks": ["Lessons|+Rays and travel times|+Building the matrix|+Inversion", "Exercises|+Checkerboard test|>Answer key", "Paper|+Draft|-Final figures"],
  "gravity-anomaly-maps": ["Corrections|+Free-air|+Bouguer slab|+Terrain", "Maps|+Gridding|+Colour map|!Tile export fails on large maps", "Field maps|+Station list|-Print the base map"],
  "magnetometer-firmware": ["Sensor|+Read three axes|>Lower the noise floor|-Temperature drift", "Motor|+Spin control|-Safe stop", "Bench tests|!Waiting for the new sensor board|-Test on the bench|-Flash the lab unit"],
  "lake-shoreline-3d": ["Terrain|+Load elevation|+Shading", "Water level|+Slider|>Shorelines by age|-Labels", "First release|-Faster tiles|-Embed in a page"],
  "lab-website": ["Pages|+People|+Research|-Publications", "Paper|>Project page|-Data links"],
  "field-notes-app": ["Notes|+Write offline|+Photos|-Sample labels", "Sync|!Photos are lost when two phones sync|-Resolve conflicts"],
};
const BOX: Record<string, string> = { "+": "x", ">": "/", "-": " ", "!": "!" };

function demoPlans(): IdeaPad["projects"] {
  return Object.fromEntries(
    Object.entries(PLANS).map(([name, parts]) => {
      const md = parts.map((p) => {
        const [title, ...steps] = p.split("|");
        return `## ${title}\n\n${steps.map((s) => `- [${BOX[s[0]]}] ${s.slice(1)}`).join("\n")}`;
      }).join("\n\n");
      const repo = `demo-lab/${name}`;
      return [planKey(repo), { sha: "demo", raw: planFile(repo, toMarkdown(fromPlan(md))) }];
    }),
  );
}

export function demoPad(): IdeaPad {
  const mk = (slug: string, title: string, tags: string[], status: IdeaStatus, body: string, days: number, repo?: string): Idea => {
    const i = { slug, sha: "demo", title, tags, status, created: new Date(Date.now() - days * 864e5).toISOString(), body, repo, raw: "" };
    return { ...i, raw: serialize(i) };
  };
  const ideas = [
    mk("zircon-image-classifier", "Zircon CL image classifier", ["geochronology", "machine-learning"], "planning",
      `Classify cathodoluminescence images of zircon grains (oscillatory zoning, cores, rims) to speed up spot selection for **LA-ICP-MS**.

## Structure

\`\`\`tree
zircon-cl/
├── README.md
├── pyproject.toml
├── src/zircon_cl/
│   ├── segment.py      # cellpose wrapper
│   ├── classify.py     # texture → zoning type
│   └── export.py       # spot list for the laser
└── tests/
\`\`\`

## Pipeline

\`\`\`mermaid
flowchart LR
  mosaic[CL mosaic] --> seg[Segment grains] --> cls[Classify zoning] --> spots[Spot CSV]
\`\`\`

## Classes

| Zoning | Typical origin | Spot? |
| --- | --- | --- |
| Oscillatory | Magmatic | ✓ |
| Sector | Fast growth | maybe |
| Core–rim | Inheritance | rim + core |

## Next steps

- [x] Export 3 CL mosaics
- [ ] Label 30 grains in napari
- [ ] Try cellpose \`cyto2\` model

Age check: $t = \\frac{1}{\\lambda}\\ln\\left(1 + \\frac{^{206}Pb^*}{^{238}U}\\right)$

\`\`\`python
from cellpose import models
model = models.Cellpose(model_type="cyto2")
masks, *_ = model.eval(img, diameter=40)
\`\`\`
`, 2),
    mk("paleomag-field-app", "Offline paleomag field notebook", ["paleomagnetism", "mobile"], "idea",
      "Phone app for logging cores in the field: GPS, sun/magnetic compass, photos, sync to MagIC format later.", 6),
    mk("tims-run-dashboard", "Live TIMS run dashboard", ["tims", "instrument"], "active",
      "Stream ratios from the Phoenix during a run and show drift, beam stability and an ETA.", 12, "demo-lab/tims-data-reduction"),
    mk("magnetometer-firmware-self-test", "Magnetometer firmware self-test", ["embedded"], "idea",
      "Run a calibration check at power-on and refuse to measure when the noise floor is too high.", 15),
  ];
  return {
    repo: `demo-user/${IDEAS_REPO}`, url: "https://github.com/", branch: "main", ideas, projects: demoPlans(), templateCurrent: true, plannerInstalled: true,
    lastRun: { status: "completed", conclusion: "success", url: "https://github.com/", createdAt: new Date(Date.now() - 5 * 3600e3).toISOString() },
    plans: {
      "zircon-image-classifier": {
        slug: "zircon-image-classifier", sourceHash: "", model: "claude-sonnet-4-6", refinedAt: new Date(Date.now() - 5 * 3600e3).toISOString(),
        related: ["napari/napari", "scikit-image/scikit-image", "MouseLand/cellpose"],
        body: `## Summary
A small Python tool that segments zircon grains in CL mosaics and labels internal textures so analysts can pick laser spots faster.

## Goals
- Segment grains in whole-mount CL mosaics
- Label zoning type per grain (oscillatory, sector, core–rim, homogeneous)
- Export spot suggestions as CSV for the laser software

## Reuse before you build
- **cellpose**: pretrained segmentation that handles touching grains; fine-tune on ~200 labelled grains
- **napari**: annotation UI for labels and for reviewing predictions
- **scikit-image**: texture features for a fast baseline classifier

## Proposed approach
Python package + napari plugin. Segmentation with cellpose → per-grain crops → gradient-boosted baseline on texture features, then a small CNN if needed.

## Milestones
- [ ] Label 200 grains in napari (1 week)
- [ ] Segmentation fine-tune + metrics (1 week)
- [ ] Texture classifier baseline (3 days)
- [ ] Spot-suggestion export (2 days)

## First issues to open
- Set up package skeleton with pyproject and CI
- Write mosaic loader for the lab's CL TIFF exports
- Add napari labelling workflow and label schema
- Fine-tune cellpose on labelled grains
- Baseline texture classifier with cross-validation
- CSV export of suggested spots

## Risks and open questions
- Label consistency between analysts
- CL brightness varies between sessions — normalise per mosaic?

## Next step today
Export 3 representative CL mosaics and label 30 grains in napari.

## Changes since last plan
First plan.`,
      },
    },
  };
}
