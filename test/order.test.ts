import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { OrderKeeper } from "../src/order";
import { default_settings } from "../src/settings";
import { TaskNotes, local_date, today } from "../src/tasks";
import { type Frontmatter, make_vault, task } from "./double/app";

const today_key = default_settings.order_today;
const project_key = default_settings.order_project;

/** A fake vault with the real TaskNotes and OrderKeeper on top. */
function setup(notes: Record<string, Frontmatter>)
{
    const vault = make_vault(notes);
    const task_notes = new TaskNotes(vault.app);
    const order = new OrderKeeper(task_notes, default_settings);
    /** The values of `key` in the given notes, in that order. */
    const values = (key: string, paths: string[]): unknown[] => paths.map((p) => vault.notes[p][key]);
    return { vault, task_notes, order, values };
}

describe("reconcile", () => {
    test("a task that comes into Today goes right after the last task done today", async () => {
        const { vault, order, values } = setup({
            "P/Tasks/a.md": task({ when: "today", done: true, completed: today(), [today_key]: 1 }),
            "P/Tasks/b.md": task({ when: "today", done: true, completed: today(), [today_key]: 2 }),
            "P/Tasks/c.md": task({ when: "today", [today_key]: 3 }),
            "P/Tasks/d.md": task({ when: "today", [today_key]: 4 }),
            "P/Tasks/new.md": task({ when: "today" }),
        });
        await order.reconcile(vault.file("P/Tasks/new.md"));
        assert.deepEqual(
            values(today_key, ["P/Tasks/a.md", "P/Tasks/b.md", "P/Tasks/new.md", "P/Tasks/c.md", "P/Tasks/d.md"]),
            [1, 2, 3, 4, 5],
        );
    });

    test("a task that left Today has its number cleared", async () => {
        const { vault, order } = setup({
            "P/Tasks/later.md": task({ when: "later", [today_key]: 7 }),
        });
        await order.reconcile(vault.file("P/Tasks/later.md"));
        assert.equal(vault.notes["P/Tasks/later.md"][today_key], null);
    });

    test("waits while the start-of-day job runs (batching)", async () => {
        const { vault, order } = setup({ "P/Tasks/a.md": task({ when: "today" }) });
        order.batching = true;
        await order.reconcile(vault.file("P/Tasks/a.md"));
        assert.equal(vault.notes["P/Tasks/a.md"][today_key], undefined);
    });
});

describe("reconcile_all", () => {
    test("clears tasks done yesterday, waiting or not started yet; Today stays", async () => {
        const { order, values } = setup({
            "P/Tasks/a.md": task({ when: "today", done: true, completed: today(), [today_key]: 1 }),
            "P/Tasks/b.md": task({ when: "today", [today_key]: 2 }),
            "P/Tasks/old.md": task({ when: "today", done: true, completed: local_date(-1), [today_key]: 1 }),
            "P/Tasks/wait.md": task({ when: "today", tags: ["waiting"], [today_key]: 9 }),
            "P/Tasks/future.md": task({ when: "today", start: local_date(3), [today_key]: 5 }),
        });
        await order.reconcile_all();
        assert.deepEqual(values(today_key, ["P/Tasks/old.md", "P/Tasks/wait.md", "P/Tasks/future.md"]), [
            null,
            null,
            null,
        ]);
        assert.deepEqual(values(today_key, ["P/Tasks/a.md", "P/Tasks/b.md"]), [1, 2]);
    });

    test("numbers Today 1…n in its order; duplicates by name", async () => {
        const { order, values } = setup({
            "P/Tasks/hive.md": task({ when: "today", [today_key]: 1 }),
            "P/Tasks/mail.md": task({ when: "today", [today_key]: 51 }),
            "P/Tasks/fix shared.md": task({ when: "today", [today_key]: 51 }),
            "P/Tasks/fix busy.md": task({ when: "today", [today_key]: 52 }),
        });
        await order.reconcile_all();
        assert.deepEqual(
            values(today_key, ["P/Tasks/hive.md", "P/Tasks/fix shared.md", "P/Tasks/mail.md", "P/Tasks/fix busy.md"]),
            [1, 2, 3, 4],
        );
    });

    test("newcomers go right after the last task done today", async () => {
        const { order, values } = setup({
            "P/Tasks/done.md": task({ when: "today", done: true, completed: today(), [today_key]: 4 }),
            "P/Tasks/open.md": task({ when: "today", [today_key]: 9 }),
            "P/Tasks/new.md": task({ when: "today" }),
        });
        await order.reconcile_all();
        assert.deepEqual(values(today_key, ["P/Tasks/done.md", "P/Tasks/new.md", "P/Tasks/open.md"]), [1, 2, 3]);
    });

    test("with nothing done, newcomers go to the top in name order", async () => {
        const { order, values } = setup({
            "P/Tasks/x.md": task({ when: "today", [today_key]: 1 }),
            "P/Tasks/y.md": task({ when: "today", [today_key]: 2 }),
            "P/Tasks/n1.md": task({ when: "today" }),
            "P/Tasks/n2.md": task({ when: "today" }),
        });
        await order.reconcile_all();
        assert.deepEqual(values(today_key, ["P/Tasks/n1.md", "P/Tasks/n2.md", "P/Tasks/x.md", "P/Tasks/y.md"]), [
            1,
            2,
            3,
            4,
        ]);
    });
});

describe("make_room_after_done", () => {
    test("a free spot moves nobody", async () => {
        const { vault, task_notes, order } = setup({
            "P/Tasks/a.md": task({ when: "today", done: true, completed: today(), [today_key]: 1 }),
            "P/Tasks/c.md": task({ when: "today", [today_key]: 5 }),
        });
        const position = await order.make_room_after_done(task_notes.in_today(), today_key);
        assert.equal(position, 2);
        assert.equal(vault.notes["P/Tasks/c.md"][today_key], 5);
    });

    test("project: right after the last done task, the rest move down, other projects stay", async () => {
        const { vault, task_notes, order, values } = setup({
            "P/Tasks/d1.md": task({ done: true, [project_key]: 1 }),
            "P/Tasks/o2.md": task({ [project_key]: 2 }),
            "P/Tasks/d3.md": task({ done: true, [project_key]: 3 }),
            "P/Tasks/o4.md": task({ [project_key]: 4 }),
            "Q/Tasks/other.md": task({ [project_key]: 10 }),
        });
        const position = await order.make_room_after_done(task_notes.in_folder("P/Tasks"), project_key);
        assert.equal(position, 4);
        assert.deepEqual(values(project_key, ["P/Tasks/o2.md", "P/Tasks/o4.md"]), [2, 5]);
        assert.equal(vault.notes["Q/Tasks/other.md"][project_key], 10);
    });
});

describe("bottom", () => {
    test("the number after the highest in the project", () => {
        const { task_notes, order } = setup({
            "P/Tasks/a.md": task({ done: true, [project_key]: 1 }),
            "P/Tasks/b.md": task({ [project_key]: 4 }),
            "Q/Tasks/other.md": task({ [project_key]: 10 }),
        });
        assert.equal(order.bottom(task_notes.in_folder("P/Tasks"), project_key), 5);
    });
});

describe("swap", () => {
    test("rows keep the numbers the visible rows had; hidden rows are untouched", async () => {
        const { vault, order, values } = setup({
            "Private/Tasks/p1.md": task({ when: "today", [today_key]: 2 }),
            "Strips/Tasks/s1.md": task({ when: "today", [today_key]: 3 }),
            "Private/Tasks/p2.md": task({ when: "today", [today_key]: 5 }),
            "Private/Tasks/p3.md": task({ when: "today", [today_key]: 6 }),
        });
        const rows = ["Private/Tasks/p1.md", "Private/Tasks/p2.md", "Private/Tasks/p3.md"].map(vault.file);
        await order.swap(rows, 2, 1, today_key); // ↑ on p3
        assert.deepEqual(
            values(today_key, ["Private/Tasks/p1.md", "Private/Tasks/p3.md", "Private/Tasks/p2.md"]),
            [2, 5, 6],
        );
        assert.equal(vault.notes["Strips/Tasks/s1.md"][today_key], 3);
    });

    test("a row without a number gets one after the highest in its project", async () => {
        const { vault, order, values } = setup({
            "P/Tasks/a.md": task({ [project_key]: 1 }),
            "P/Tasks/b.md": task(),
            "P/Tasks/z.md": task({ [project_key]: 8 }),
        });
        await order.swap(["P/Tasks/a.md", "P/Tasks/b.md"].map(vault.file), 1, 0, project_key);
        assert.deepEqual(values(project_key, ["P/Tasks/b.md", "P/Tasks/a.md"]), [1, 9]);
    });

    test("projects never affect each other; hidden done tasks of the project count", async () => {
        const { vault, order, values } = setup({
            "A/Tasks/a.md": task({ [project_key]: 1 }),
            "A/Tasks/b.md": task(),
            "A/Tasks/c.md": task(),
            "A/Tasks/hidden.md": task({ done: true, [project_key]: 4 }), // not a row: Ready hides done tasks
            "B/Tasks/x.md": task({ [project_key]: 32 }),
        });
        await order.swap(["A/Tasks/a.md", "A/Tasks/b.md", "A/Tasks/c.md"].map(vault.file), 1, 0, project_key);
        assert.deepEqual(values(project_key, ["A/Tasks/a.md", "A/Tasks/b.md", "A/Tasks/c.md"]), [5, 1, 6]);
        assert.equal(vault.notes["B/Tasks/x.md"][project_key], 32);
    });

    test("Today: numbers continue after Today's highest; tasks outside Today get none", async () => {
        const { vault, order, values } = setup({
            "P/Tasks/t1.md": task({ when: "today", [today_key]: 1, [project_key]: 50 }),
            "P/Tasks/t2.md": task({ when: "today" }),
            "Q/Tasks/t3.md": task({ when: "today", [today_key]: 7 }), // in Today, hidden by the view
            "Q/Tasks/later.md": task({ when: "later", [project_key]: 90 }),
        });
        await order.swap(["P/Tasks/t1.md", "P/Tasks/t2.md"].map(vault.file), 1, 0, today_key);
        assert.deepEqual(values(today_key, ["P/Tasks/t2.md", "P/Tasks/t1.md"]), [1, 8]);
        assert.equal(vault.notes["Q/Tasks/later.md"][today_key], undefined);
    });
});

describe("on_moved", () => {
    test("a task moved to another project goes to its bottom", async () => {
        const { vault, order } = setup({
            "Q/Tasks/q1.md": task({ [project_key]: 4 }),
            "Q/Tasks/moved.md": task({ [project_key]: 1 }),
            "P/Tasks/stay.md": task({ [project_key]: 1 }),
        });
        await order.on_moved(vault.file("Q/Tasks/moved.md"), "P/Tasks/moved.md");
        assert.equal(vault.notes["Q/Tasks/moved.md"][project_key], 5);
    });

    test("a renamed folder (the old one is gone) keeps the order", async () => {
        const { vault, order } = setup({
            "Q/Tasks/q1.md": task({ [project_key]: 4 }),
        });
        await order.on_moved(vault.file("Q/Tasks/q1.md"), "GONE/Tasks/q1.md");
        assert.equal(vault.notes["Q/Tasks/q1.md"][project_key], 4);
    });
});

describe("project order", () => {
    test("number_project: numbered keep their order, unnumbered done on top, open at the bottom", async () => {
        const { vault, order, values } = setup({
            "P/Tasks/b.md": task({ [project_key]: 7 }),
            "P/Tasks/a.md": task({ [project_key]: 3 }),
            "P/Tasks/c.md": task({ [project_key]: 7 }),
            "P/Tasks/old done.md": task({ done: true }),
            "P/Tasks/done late.md": task({ done: true, completed: "2026-12-02" }),
            "P/Tasks/done early.md": task({ done: true, completed: "2026-11-02" }),
            "P/Tasks/open late.md": task({ created: "2026-12-05" }),
            "P/Tasks/open early.md": task({ created: "2026-11-05" }),
            "Q/Tasks/other.md": task({ [project_key]: 40 }),
        });
        await order.number_project("P/Tasks");
        assert.deepEqual(
            values(project_key, [
                "P/Tasks/old done.md",
                "P/Tasks/done early.md",
                "P/Tasks/done late.md",
                "P/Tasks/a.md",
                "P/Tasks/b.md",
                "P/Tasks/c.md",
                "P/Tasks/open early.md",
                "P/Tasks/open late.md",
            ]),
            [1, 2, 3, 4, 5, 6, 7, 8],
        );
        assert.equal(vault.notes["Q/Tasks/other.md"][project_key], 40);
    });

    test("move_in_project: ±1 in the whole project, hidden neighbours included", async () => {
        const { vault, order, values } = setup({
            "P/Tasks/a.md": task({ [project_key]: 1 }),
            "P/Tasks/done.md": task({ done: true, [project_key]: 2 }),
            "P/Tasks/b.md": task({ [project_key]: 3 }),
        });
        await order.move_in_project(vault.file("P/Tasks/b.md"), -1);
        assert.deepEqual(values(project_key, ["P/Tasks/a.md", "P/Tasks/b.md", "P/Tasks/done.md"]), [1, 2, 3]);
        await order.move_in_project(vault.file("P/Tasks/a.md"), -1);
        assert.equal(vault.notes["P/Tasks/a.md"][project_key], 1);
    });

    test("move_in_project: the first click numbers the project", async () => {
        const { vault, order, values } = setup({
            "P/Tasks/a.md": task({ [project_key]: 4 }),
            "P/Tasks/b.md": task({ created: "2026-12-01" }),
        });
        await order.move_in_project(vault.file("P/Tasks/b.md"), -1);
        assert.deepEqual(values(project_key, ["P/Tasks/b.md", "P/Tasks/a.md"]), [1, 2]);
    });

    test("reconcile_project: a task without a number goes to the bottom", async () => {
        const { vault, order } = setup({
            "P/Tasks/a.md": task({ [project_key]: 5 }),
            "P/Tasks/new.md": task(),
        });
        await order.reconcile_project(vault.file("P/Tasks/new.md"));
        assert.equal(vault.notes["P/Tasks/new.md"][project_key], 6);
        await order.reconcile_project(vault.file("P/Tasks/a.md"));
        assert.equal(vault.notes["P/Tasks/a.md"][project_key], 5);
    });

    test("number_all_projects: each project on its own", async () => {
        const { order, values } = setup({
            "P/Tasks/p.md": task({ [project_key]: 9 }),
            "Q/Tasks/q1.md": task({ [project_key]: 2 }),
            "Q/Tasks/q2.md": task({ [project_key]: 5 }),
        });
        await order.number_all_projects();
        assert.deepEqual(values(project_key, ["P/Tasks/p.md", "Q/Tasks/q1.md", "Q/Tasks/q2.md"]), [1, 1, 2]);
    });
});
