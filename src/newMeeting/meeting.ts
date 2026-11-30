import type { App } from "obsidian";
import type { ProjectChoice } from "../projects";
import type { ProjectManagerSettings } from "../settings";
import { clean_name } from "../tasks";

export interface MeetingValues {
    topic: string;
    project: number; // index into the project list
    date: string; // YYYY-MM-DD
    attendees: string[]; // note names of people
}

export interface MeetingProperties {
    project: string;
    date: string;
    attendees?: string[];
}

export type MeetingPlan =
    | { ok: true; folder: string; name: string; properties: MeetingProperties; }
    | { ok: false; error: string; };

/** Where the meeting note goes ("<project>/Meetings/<date> <topic>") and the properties it gets. */
export function plan_meeting(
    app: App,
    settings: ProjectManagerSettings,
    projects: ProjectChoice[],
    values: MeetingValues,
): MeetingPlan
{
    const topic = clean_name(values.topic);
    if (!topic) {
        return { ok: false, error: "New meeting: topic is empty" };
    }
    if (!values.date) {
        return { ok: false, error: "New meeting: date is empty" };
    }
    const choice = projects[values.project];
    if (!choice) {
        return { ok: false, error: "New meeting: no project selected" };
    }
    const folder = `${choice.folder}/${settings.meetings_subfolder}`;
    const name = `${values.date} ${topic}`;
    if (app.vault.getAbstractFileByPath(`${folder}/${name}.md`)) {
        return { ok: false, error: `Meeting already exists: ${folder}/${name}` };
    }
    const properties: MeetingProperties = { project: choice.project, date: values.date };
    if (values.attendees.length > 0) {
        properties.attendees = values.attendees.map((a) => `[[${a}]]`);
    }
    return { ok: true, folder, name, properties };
}
