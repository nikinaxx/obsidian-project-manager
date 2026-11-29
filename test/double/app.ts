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

export function make_vault(notes: Record<string, Frontmatter>): FakeVault
{
    const files = new Map(Object.keys(notes).map((path) => [path, new TFile(path)]));
    const is_folder = (path: string): boolean => [...files.keys()].some((p) => p.startsWith(path + "/"));

    const app = {
        vault: {
            getMarkdownFiles: () => [...files.values()],
            getAbstractFileByPath: (path: string) => files.get(path) ?? (is_folder(path) ? new TFolder(path) : null),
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
