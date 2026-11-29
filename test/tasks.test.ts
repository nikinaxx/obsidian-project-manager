import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { TaskNotes, local_date, today } from "../src/tasks";
import { make_vault, task } from "./double/app";

describe("TaskNotes.is_in_today", () => {
    const vault = make_vault({
        "P/Tasks/open.md": task({ when: "today" }),
        "P/Tasks/done today.md": task({ when: "today", done: true, completed: today() }),
        "P/Tasks/done yesterday.md": task({ when: "today", done: true, completed: local_date(-1) }),
        "P/Tasks/waiting.md": task({ when: "today", tags: ["waiting"] }),
        "P/Tasks/assigned.md": task({ when: "today", tags: ["assigned"] }),
        "P/Tasks/future.md": task({ when: "today", start: local_date(3) }),
        "P/Tasks/later.md": task({ when: "later" }),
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
});
