// Fake vault for the tests: each note is a plain frontmatter object in memory, and
// processFrontMatter changes it in place, like Obsidian writing the file.

import type { App, TFile as ObsidianFile } from "obsidian";
import { TFile, TFolder } from "./obsidian";

export type Frontmatter = Record<string, unknown>;

export interface FakeVault {
    app: App;
    /** The frontmatter of every note, by path. Tests read the results here. */
    notes: Record<string, Frontmatter>;
    file(path: string): ObsidianFile;
}

/** A task note's frontmatter: open, plus the given properties. */
export function task(properties: Frontmatter = {}): Frontmatter
{
    return { type: "task", done: false, ...properties };
}

/** `mtimes`: modification times by path (default: now). `storage`: local storage at the start. */
export function make_vault(
    notes: Record<string, Frontmatter>,
    mtimes: Record<string, number> = {},
    storage: Record<string, unknown> = {},
): FakeVault
{
    const files = new Map(Object.keys(notes).map((path) => [path, new TFile(path)]));
    for (const [path, mtime] of Object.entries(mtimes)) {
        files.get(path)!.stat.mtime = mtime;
    }
    const is_folder = (path: string): boolean => [...files.keys()].some((p) => p.startsWith(path + "/"));
    const local_storage = new Map(Object.entries(storage));

    const app = {
        loadLocalStorage: (key: string) => local_storage.get(key) ?? null,
        saveLocalStorage: (key: string, data: unknown) => {
            if (data === null) {
                local_storage.delete(key);
            } else {
                local_storage.set(key, data);
            }
        },
        vault: {
            getMarkdownFiles: () => [...files.values()],
            getAbstractFileByPath: (path: string) => files.get(path) ?? (is_folder(path) ? new TFolder(path) : null),
            cachedRead: async () => "",
        },
        metadataCache: {
            getFileCache: (file: TFile) => (notes[file.path] ? { frontmatter: notes[file.path] } : null),
        },
        fileManager: {
            processFrontMatter: async (file: TFile, change: (fm: Frontmatter) => void) => {
                change(notes[file.path]);
            },
        },
    };

    return {
        app: app as unknown as App,
        notes,
        file: (path) => {
            const file = files.get(path);
            if (!file) {
                throw new Error(`No note ${path} in the fake vault`);
            }
            return file as unknown as ObsidianFile;
        },
    };
}
