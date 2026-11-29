// Builds the plugin into build/: main.js (from src/main.ts), manifest.json and styles.css.
//   node scripts/esbuild.config.mjs             watch mode (npm run dev)
//   node scripts/esbuild.config.mjs production  single build (npm run build)
// If OBSIDIAN_PLUGIN_DIR is set (by direnv from .envrc, see .envrc.example), build/ is
// copied there after every successful build. Run from the repo root (npm does that).

import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const production = process.argv[2] === "production";
const BUILD_DIR = "build";
const pluginDir = process.env.OBSIDIAN_PLUGIN_DIR;

/** Files next to main.js that make up the plugin: [source, name in build/]. */
const STATIC_FILES = [
	["manifest.json", "manifest.json"],
	["src/styles.css", "styles.css"],
];
const PLUGIN_FILES = ["main.js", ...STATIC_FILES.map(([, name]) => name)];

const assemblePlugin = {
	name: "assemble-plugin",
	setup(build) {
		build.onEnd(async result => {
			if (result.errors.length > 0) return;
			for (const [source, name] of STATIC_FILES) await copyFile(source, path.join(BUILD_DIR, name));
			if (!pluginDir) return;
			await mkdir(pluginDir, { recursive: true });
			for (const name of PLUGIN_FILES) await copyFile(path.join(BUILD_DIR, name), path.join(pluginDir, name));
			console.log(`Copied ${PLUGIN_FILES.join(", ")} to ${pluginDir}`);
		});
	},
};

const context = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtinModules],
	format: "cjs",
	target: "es2022",
	platform: "browser",
	outfile: path.join(BUILD_DIR, "main.js"),
	sourcemap: production ? false : "inline",
	treeShaking: true,
	logLevel: "info",
	plugins: [assemblePlugin],
});

if (production) {
	await context.rebuild();
	await context.dispose();
} else {
	await context.watch();
}
