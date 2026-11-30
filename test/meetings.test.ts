import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { MeetingValues, plan_meeting } from "../src/newMeeting/meeting";
import type { ProjectChoice } from "../src/projects";
import { default_settings } from "../src/settings";
import { clean_name } from "../src/tasks";
import { make_vault } from "./double/app";

describe("clean_name", () => {
    test("removes characters not allowed in file names and links", () => {
        assert.equal(clean_name("a\\b/c:d*e?f\"g<h>i|j#k^l[m]n"), "abcdefghijklmn");
    });

    test("collapses and trims spaces", () => {
        assert.equal(clean_name("  Motor   issues \n"), "Motor issues");
    });
});

describe("plan_meeting", () => {
    const vault = make_vault({
        "Projects/Private/Alpha/Alpha.md": {},
        "Projects/Private/Alpha/Meetings/2026-11-08 Taken.md": {},
    });
    const projects: ProjectChoice[] = [
        { label: "Private › Alpha", folder: "Projects/Private/Alpha", project: "[[Alpha]]" },
    ];
    const values = (changes: Partial<MeetingValues> = {}): MeetingValues => ({
        topic: "Motor issues",
        project: 0,
        date: "2026-11-08",
        attendees: [],
        ...changes,
    });
    const plan = (changes: Partial<MeetingValues> = {}): ReturnType<typeof plan_meeting> =>
        plan_meeting(vault.app, default_settings, projects, values(changes));

    test("name is the date and the topic, in the project's meetings folder", () => {
        const result = plan();
        assert.ok(result.ok);
        assert.equal(result.folder, "Projects/Private/Alpha/Meetings");
        assert.equal(result.name, "2026-11-08 Motor issues");
    });

    test("topic is cleaned", () => {
        const result = plan({ topic: "  Motor:  issues? # " });
        assert.ok(result.ok);
        assert.equal(result.name, "2026-11-08 Motor issues");
    });

    test("properties: project, date and attendees as links", () => {
        const result = plan({ attendees: ["Ana", "Bob"] });
        assert.ok(result.ok);
        assert.deepEqual(result.properties, {
            project: "[[Alpha]]",
            date: "2026-11-08",
            attendees: ["[[Ana]]", "[[Bob]]"],
        });
    });

    test("no attendees property without attendees", () => {
        const result = plan();
        assert.ok(result.ok);
        assert.deepEqual(result.properties, { project: "[[Alpha]]", date: "2026-11-08" });
    });

    test("empty topic", () => {
        assert.deepEqual(plan({ topic: " #? " }), { ok: false, error: "New meeting: topic is empty" });
    });

    test("empty date", () => {
        assert.deepEqual(plan({ date: "" }), { ok: false, error: "New meeting: date is empty" });
    });

    test("no project", () => {
        assert.deepEqual(plan({ project: 1 }), { ok: false, error: "New meeting: no project selected" });
    });

    test("meeting already exists", () => {
        assert.deepEqual(plan({ topic: "Taken" }), {
            ok: false,
            error: "Meeting already exists: Projects/Private/Alpha/Meetings/2026-11-08 Taken",
        });
    });
});
