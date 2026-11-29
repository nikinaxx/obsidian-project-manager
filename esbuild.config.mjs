// Builds src/main.ts into main.js.
//   node esbuild.config.mjs             watch mode (npm run dev)
//   node esbuild.config.mjs production  single build (npm run build)
// If OBSIDIAN_PLUGIN_DIR is set (by direnv from .envrc, see .envrc.example), the built
// plugin (main.js, manifest.json, styles.css) is copied there after every successful build.

import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const production = process.argv[2] === "production";

const pluginDir = process.env.OBSIDIAN_PLUGIN_DIR;
const PLUGIN_FILES = ["main.js", "manifest.json", "styles.css"];

const copyToVault = {
	name: "copy-to-vault",
	setup(build) {
		build.onEnd(async result => {
			if (result.errors.length > 0 || !pluginDir) return;
			await mkdir(pluginDir, { recursive: true });
			for (const file of PLUGIN_FILES) await copyFile(file, path.join(pluginDir, file));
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
	outfile: "main.js",
	sourcemap: production ? false : "inline",
	treeShaking: true,
	logLevel: "info",
	plugins: [copyToVault],
});

if (production) {
	await context.rebuild();
	await context.dispose();
} else {
	await context.watch();
}
