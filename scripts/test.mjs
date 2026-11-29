// Runs the tests in test/ with Node's built-in test runner (npm test).
// Node cannot run them as they are: src/ uses TypeScript parameter properties, and the
// "obsidian" package has types only. So esbuild first bundles each test/*.test.ts into
// build/test/, with test/double/obsidian.ts in place of "obsidian".
// Run from the repo root (npm does that).

import esbuild from "esbuild";
import { spawnSync } from "node:child_process";
import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const test_dir = "test";
const out_dir = path.join("build", "test");

const tests = (await readdir(test_dir)).filter((name) => name.endsWith(".test.ts"));

await rm(out_dir, { recursive: true, force: true });
await esbuild.build({
    entryPoints: tests.map((name) => path.join(test_dir, name)),
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node24",
    outdir: out_dir,
    outExtension: { ".js": ".mjs" },
    alias: { obsidian: path.resolve(test_dir, "double", "obsidian.ts") },
    logLevel: "warning",
});

const bundles = tests.map((name) => path.join(out_dir, name.replace(/\.ts$/, ".mjs")));
const result = spawnSync(process.execPath, ["--test", ...bundles], { stdio: "inherit" });
process.exit(result.status ?? 1);
