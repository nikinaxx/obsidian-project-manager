import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CachedMetadata } from "obsidian";
import { Completion } from "../src/completion";
import { TaskNotes } from "../src/tasks";
import { type Frontmatter, make_vault, task } from "./double/app";

const path = "P/Tasks/a.md";
const evening = new Date(2026, 11, 5, 22, 30).getTime();

function setup(fm: Frontmatter, storage: Record<string, unknown> = {})
{
    const vault = make_vault({ [path]: fm }, { [path]: evening }, storage);
    const completion = new Completion(vault.app, new TaskNotes(vault.app));
    const change = (): Promise<boolean> =>
        completion.on_change(vault.file(path), "", { frontmatter: vault.notes[path] } as unknown as CachedMetadata);
    return { vault, completion, change };
}

describe("Completion", () => {
    test("a tick sets completed to the day the note was modified", async () => {
        const { vault, completion, change } = setup(task());
        completion.load();
        vault.notes[path].done = true;
        await change();
        assert.equal(vault.notes[path].completed, "2026-12-05");
    });

    test("an untick clears completed", async () => {
        const { vault, completion, change } = setup(task({ done: true, completed: "2026-12-05" }));
        completion.load();
        vault.notes[path].done = false;
        await change();
        assert.equal(vault.notes[path].completed, null);
    });

    test("catch_up: a tick made while away gets completed", async () => {
        const { vault, completion } = setup(task({ done: true }), { "project-manager-done": { [path]: false } });
        completion.load();
        await completion.catch_up();
        assert.equal(vault.notes[path].completed, "2026-12-05");
    });

    test("catch_up: a task already done before is left alone", async () => {
        const { vault, completion } = setup(task({ done: true }), { "project-manager-done": { [path]: true } });
        completion.load();
        await completion.catch_up();
        assert.equal(vault.notes[path].completed, undefined);
    });

    test("catch_up: without saved states, the current ones count as seen", async () => {
        const { vault, completion } = setup(task({ done: true }));
        completion.load();
        await completion.catch_up();
        assert.equal(vault.notes[path].completed, undefined);
    });
});
