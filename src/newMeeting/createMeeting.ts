import { App, Notice, TFile, TFolder } from "obsidian";
import { active_projects, people, ProjectChoice } from "../projects";
import type { ProjectManagerSettings } from "../settings";
import type { TemplaterPlugin } from "../types";
import { MeetingValues, plan_meeting } from "./meeting";
import { last_meeting_project_key, NewMeetingModal } from "./NewMeetingModal";

/** The "New meeting" command: creates a meeting note from the Meeting template (via Templater). */
export class NewMeeting {
    constructor(private readonly app: App, private readonly settings: ProjectManagerSettings)
    {}

    open(): void
    {
        const projects = active_projects(this.app, this.settings);
        new NewMeetingModal(
            this.app,
            projects,
            people(this.app, this.settings),
            (values, open) => this.create(projects, values, open),
        ).open();
    }

    private async create(projects: ProjectChoice[], values: MeetingValues, open: boolean): Promise<boolean>
    {
        const plan = plan_meeting(this.app, this.settings, projects, values);
        if (!plan.ok) {
            return fail(plan.error);
        }
        const templater = (this.app.plugins.plugins["templater-obsidian"] as TemplaterPlugin | undefined)?.templater;
        const template = this.app.vault.getAbstractFileByPath(this.settings.meeting_template);
        if (!templater || !(template instanceof TFile)) {
            return fail("New meeting: Templater or Meeting template not found");
        }

        this.app.saveLocalStorage(last_meeting_project_key, projects[values.project]!.folder);
        if (!this.app.vault.getAbstractFileByPath(plan.folder)) {
            await this.app.vault.createFolder(plan.folder);
        }
        const folder = this.app.vault.getAbstractFileByPath(plan.folder);
        if (!(folder instanceof TFolder)) {
            return fail(`New meeting: ${plan.folder} is not a folder`);
        }

        const file = await templater.create_new_note_from_template(template, folder, plan.name, false);
        if (!file) {
            return fail("New meeting: Templater did not create the note");
        }
        await this.app.fileManager.processFrontMatter(file, (fm) => Object.assign(fm, plan.properties));

        if (open) {
            await this.app.workspace.getLeaf(false).openFile(file);
        } else {
            const notice = new Notice(`Created meeting: ${plan.name} → ${plan.folder} (click to open)`, 6000);
            notice.messageEl.style.cursor = "pointer";
            notice.messageEl.addEventListener("click", () => void this.app.workspace.getLeaf(false).openFile(file));
        }
        return true;
    }
}

function fail(message: string): false
{
    new Notice(message);
    return false;
}
