import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { active_projects, people, plan_project, ProjectValues } from "../src/projects";
import { default_settings } from "../src/settings";
import { make_vault } from "./double/app";

const project = (status: unknown): Record<string, unknown> => ({ category: ["[[Projects]]"], status });

describe("active_projects", () => {
    const vault = make_vault({
        "Projects/Strips/Zeta/Zeta.md": project("on"),
        "Projects/Private/Alpha/Alpha.md": project("ongoing"),
        "Projects/Private/Caps/Caps.md": project("On"),
        "Projects/Private/Bool/Bool.md": project(true),
        "Projects/Private/Off/Off.md": project("off"),
        "Projects/Private/Empty/Empty.md": project(undefined),
        "Projects/Private/Alpha/Notes.md": { category: ["[[Notes]]"], status: "on" },
        "Projects/Private/Alpha/Tasks/Task.md": { type: "task", status: "on" },
        "Archive/Old/Old.md": project("on"),
    });
    const projects = active_projects(vault.app, default_settings);

    test("only notes with the project category and an active status, inside the projects folder", () => {
        assert.deepEqual(projects.map((p) => p.project), [
            "[[Alpha]]",
            "[[Bool]]",
            "[[Caps]]",
            "[[Zeta]]",
        ]);
    });

    test("label, folder and link", () => {
        assert.deepEqual(projects[0], {
            label: "Private › Alpha",
            folder: "Projects/Private/Alpha",
            project: "[[Alpha]]",
        });
    });

    test("sorted by label", () => {
        assert.deepEqual(projects.map((p) => p.label), [
            "Private › Alpha",
            "Private › Bool",
            "Private › Caps",
            "Strips › Zeta",
        ]);
    });
});

describe("people", () => {
    const vault = make_vault({
        "People/Zoe.md": { category: ["[[People]]"] },
        "People/Ana.md": { category: ["[[People]]", "[[Friends]]"] },
        "Inbox/Bob.md": { category: "[[People]]" },
        "People/People.md": {},
        "Projects/Private/Alpha/Alpha.md": { category: ["[[Projects]]"] },
        "_Meta/Templates/Insert/Person.md": { category: ["[[People]]"] },
    });

    test("notes with the people category outside _Meta, sorted by name", () => {
        assert.deepEqual(people(vault.app, default_settings), ["Ana", "Bob", "Zoe"]);
    });
});

describe("plan_project", () => {
    const vault = make_vault({
        "Projects/Private/Taken/Taken.md": project("on"),
    });
    const settings = { ...default_settings, workspaces: ["Private", "Strips"], workspace_note: "{workspace} projects" };
    const plan = (changes: Partial<ProjectValues> = {}): ReturnType<typeof plan_project> =>
        plan_project(vault.app, settings, { name: "Alpha", workspace: "Strips", ...changes });

    test("folder and note named after the project, in the workspace folder", () => {
        const result = plan();
        assert.ok(result.ok);
        assert.equal(result.folder, "Projects/Strips/Alpha");
        assert.equal(result.name, "Alpha");
    });

    test("name is cleaned", () => {
        const result = plan({ name: "  Al/pha:  2 " });
        assert.ok(result.ok);
        assert.equal(result.name, "Alpha 2");
    });

    test("workspace property links to the workspace note", () => {
        const result = plan();
        assert.ok(result.ok);
        assert.deepEqual(result.properties, { workspace: ["[[Strips projects]]"] });
    });

    test("empty name", () => {
        assert.deepEqual(plan({ name: " ? " }), { ok: false, error: "New project: name is empty" });
    });

    test("workspace not in the settings", () => {
        assert.deepEqual(plan({ workspace: "Domzy" }), { ok: false, error: "New project: no workspace selected" });
    });

    test("project already exists", () => {
        assert.deepEqual(plan({ name: "Taken", workspace: "Private" }), {
            ok: false,
            error: "Project already exists: Projects/Private/Taken",
        });
    });
});
