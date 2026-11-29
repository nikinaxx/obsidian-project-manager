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
const build_dir = "build";
const plugin_dir = process.env.OBSIDIAN_PLUGIN_DIR;

/** Files next to main.js that make up the plugin: [source, name in build/]. */
const static_files = [
    ["manifest.json", "manifest.json"],
    ["src/styles.css", "styles.css"],
];
const plugin_files = ["main.js", ...static_files.map(([, name]) => name)];

const assemble_plugin = {
    name: "assemble-plugin",
    setup(build)
    {
        build.onEnd(async (result) => {
            if (result.errors.length > 0) {
                return;
            }
            for (const [source, name] of static_files) {
                await copyFile(source, path.join(build_dir, name));
            }
            if (!plugin_dir) {
                return;
            }
            await mkdir(plugin_dir, { recursive: true });
            for (const name of plugin_files) {
                await copyFile(path.join(build_dir, name), path.join(plugin_dir, name));
            }
            console.log(`Copied ${plugin_files.join(", ")} to ${plugin_dir}`);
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
    outfile: path.join(build_dir, "main.js"),
    sourcemap: production ? false : "inline",
    treeShaking: true,
    logLevel: "info",
    plugins: [assemble_plugin],
});

if (production) {
    await context.rebuild();
    await context.dispose();
} else {
    await context.watch();
}
