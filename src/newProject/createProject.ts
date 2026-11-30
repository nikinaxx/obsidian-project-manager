import { App, Notice, TFile, TFolder } from "obsidian";
import { plan_project, ProjectValues } from "../projects";
import type { ProjectManagerSettings } from "../settings";
import type { TemplaterPlugin } from "../types";
import { last_workspace_key, NewProjectModal } from "./NewProjectModal";

/** The "New project" command: creates a project folder and its note from the Project template (via Templater). */
export class NewProject {
    constructor(private readonly app: App, private readonly settings: ProjectManagerSettings)
    {}

    open(): void
    {
        new NewProjectModal(this.app, this.settings.workspaces, (values, open) => this.create(values, open)).open();
    }

    private async create(values: ProjectValues, open: boolean): Promise<boolean>
    {
        const plan = plan_project(this.app, this.settings, values);
        if (!plan.ok) {
            return fail(plan.error);
        }
        const templater = (this.app.plugins.plugins["templater-obsidian"] as TemplaterPlugin | undefined)?.templater;
        const template = this.app.vault.getAbstractFileByPath(this.settings.project_template);
        if (!templater || !(template instanceof TFile)) {
            return fail("New project: Templater or Project template not found");
        }

        this.app.saveLocalStorage(last_workspace_key, values.workspace);
        await this.app.vault.createFolder(plan.folder);
        const folder = this.app.vault.getAbstractFileByPath(plan.folder);
        if (!(folder instanceof TFolder)) {
            return fail(`New project: ${plan.folder} is not a folder`);
        }

        const file = await templater.create_new_note_from_template(template, folder, plan.name, false);
        if (!file) {
            return fail("New project: Templater did not create the note");
        }
        await this.app.fileManager.processFrontMatter(file, (fm) => Object.assign(fm, plan.properties));

        if (open) {
            await this.app.workspace.getLeaf(false).openFile(file);
        } else {
            const notice = new Notice(`Created project: ${plan.name} → ${plan.folder} (click to open)`, 6000);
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
