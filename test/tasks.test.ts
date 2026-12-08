import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { App } from "obsidian";
import { TaskNotes, local_date, today } from "../src/tasks";
import { type Frontmatter, make_vault, task } from "./double/app";

describe("TaskNotes.frontmatter while the metadata cache lags", () => {
    const on_disk: Record<string, Frontmatter> = { "P/Tasks/a.md": task({ "order-today": 5 }) };
    const cached: Frontmatter = { ...on_disk["P/Tasks/a.md"] };
    const app = {
        metadataCache: { getFileCache: () => ({ frontmatter: cached }) },
        fileManager: {
            processFrontMatter: async (file: { path: string; }, change: (fm: Frontmatter) => void) =>
                change(on_disk[file.path]),
        },
    } as unknown as App;
    const vault = make_vault({ "P/Tasks/a.md": task() });
    const file = vault.file("P/Tasks/a.md");
    const notes = new TaskNotes(app);

    test("shows what this plugin wrote until the cache re-reads the file", async () => {
        await notes.set(file, "order-today", 6);
        assert.equal(notes.frontmatter(file)?.["order-today"], 6);
        cached["order-today"] = 7;
        notes.cache_updated(file.path);
        assert.equal(notes.frontmatter(file)?.["order-today"], 7);
    });
});

describe("TaskNotes.is_in_today", () => {
    const vault = make_vault({
        "P/Tasks/open.md": task({ when: "today" }),
        "P/Tasks/done today.md": task({ when: "today", done: true, completed: today() }),
        "P/Tasks/done yesterday.md": task({ when: "today", done: true, completed: local_date(-1) }),
        "P/Tasks/waiting.md": task({ when: "today", tags: ["waiting"] }),
        "P/Tasks/assigned.md": task({ when: "today", tags: ["assigned"] }),
        "P/Tasks/future.md": task({ when: "today", start: local_date(3) }),
        "P/Tasks/later.md": task({ when: "later" }),
        "P/Tasks/later done today.md": task({ when: "later", done: true, completed: today() }),
        "P/Tasks/waiting done today.md": task({ when: "today", tags: ["waiting"], done: true, completed: today() }),
        "P/Tasks/future done today.md": task({ when: "today", start: local_date(3), done: true, completed: today() }),
        "P/Tasks/later done yesterday.md": task({ when: "later", done: true, completed: local_date(-1) }),
    });
    const notes = new TaskNotes(vault.app);
    const is_in_today = (name: string): boolean => notes.is_in_today(vault.file(`P/Tasks/${name}.md`));

    test("open task with when: today", () => {
        assert.equal(is_in_today("open"), true);
    });

    test("done today", () => {
        assert.equal(is_in_today("done today"), true);
    });

    test("done yesterday", () => {
        assert.equal(is_in_today("done yesterday"), false);
    });

    test("waiting or assigned", () => {
        assert.equal(is_in_today("waiting"), false);
        assert.equal(is_in_today("assigned"), false);
    });

    test("start in the future", () => {
        assert.equal(is_in_today("future"), false);
    });

    test("when is not today", () => {
        assert.equal(is_in_today("later"), false);
    });

    test("completed today, whatever its when, tags or start", () => {
        assert.equal(is_in_today("later done today"), true);
        assert.equal(is_in_today("waiting done today"), true);
        assert.equal(is_in_today("future done today"), true);
    });

    test("completed yesterday with when: later", () => {
        assert.equal(is_in_today("later done yesterday"), false);
    });
});
