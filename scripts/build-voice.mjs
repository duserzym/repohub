// Builds the macOS speech helper (src-tauri/voice) as a universal binary where
// Tauri looks for it. Needs only the Xcode Command Line Tools. Skips when current.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") process.exit(0);

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "src-tauri");
const src = join(root, "voice", "RepoHubVoice.swift");
const plist = join(root, "voice", "Info.plist");
const out = join(root, "binaries");
const targets = ["aarch64-apple-darwin", "x86_64-apple-darwin", "universal-apple-darwin"].map((t) => join(out, `repohub-voice-${t}`));

const newest = Math.max(...[src, plist, fileURLToPath(import.meta.url)].map((f) => statSync(f).mtimeMs));
if (targets.every((t) => existsSync(t) && statSync(t).mtimeMs > newest)) process.exit(0);

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
const sdk = run("xcrun", ["--sdk", "macosx", "--show-sdk-path"]);
// Weak-link the macOS 26 framework so the helper still starts on macOS 13–15.
const weak = existsSync(join(sdk, "System/Library/Frameworks/FoundationModels.framework"))
  ? ["-Xlinker", "-weak_framework", "-Xlinker", "FoundationModels"]
  : [];

mkdirSync(out, { recursive: true });
console.log("Building the speech helper…");
const parts = ["arm64", "x86_64"].map((arch) => {
  const o = join(out, `part-${arch}`);
  run("xcrun", [
    "--sdk", "macosx", "swiftc", src, "-parse-as-library", "-O", "-swift-version", "5",
    "-module-name", "RepoHubVoice", "-target", `${arch}-apple-macos13.0`,
    // The usage descriptions macOS shows when it asks for the microphone.
    "-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", plist,
    ...weak, "-o", o,
  ]);
  return o;
});
run("lipo", ["-create", ...parts, "-output", targets[2]]);
parts.forEach((p) => rmSync(p));
copyFileSync(targets[2], targets[0]);
copyFileSync(targets[2], targets[1]);
