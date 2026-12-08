import { App, Notice, TFile, TFolder } from "obsidian";
import { OrderKeeper } from "../order";
import type { ProjectManagerSettings } from "../settings";
import { active_projects, people, ProjectChoice } from "../projects";
import { TaskNotes, clean_name } from "../tasks";
import type { TemplaterPlugin } from "../types";
import { last_project_key, last_when_key, NewTaskModal, NewTaskValues } from "./NewTaskModal";

/**
 * The "New task" command: creates a task note from the Task template (via Templater).
 * order-project: when today -> right after the project's last done task, else the bottom.
 * order-today is set by OrderKeeper.reconcile when the new note comes into Today.
 */
export class NewTask {
    constructor(
        private readonly app: App,
        private readonly settings: ProjectManagerSettings,
        private readonly notes: TaskNotes,
        private readonly order: OrderKeeper,
    )
    {}

    open(): void
    {
        const projects = active_projects(this.app, this.settings);
        new NewTaskModal(
            this.app,
            this.settings,
            projects,
            people(this.app, this.settings),
            (values, open) => this.create(projects, values, open),
        ).open();
    }

    private async create(projects: ProjectChoice[], values: NewTaskValues, open: boolean): Promise<boolean>
    {
        const name = clean_name(values.name);
        if (!name) {
            return fail("New task: name is empty");
        }
        if (name.toLowerCase() === "task") {
            return fail("A task can't be named \"Task\"");
        }
        const choice = projects[values.project];
        if (!choice) {
            return fail("New task: no project selected");
        }
        const tasks_folder = `${choice.folder}/${this.settings.tasks_subfolder}`;
        if (this.notes.exists(`${tasks_folder}/${name}.md`)) {
            return fail(`Task already exists: ${tasks_folder}/${name}`);
        }
        const templater = (this.app.plugins.plugins["templater-obsidian"] as TemplaterPlugin | undefined)?.templater;
        const template = this.app.vault.getAbstractFileByPath(this.settings.task_template);
        if (!templater || !(template instanceof TFile)) {
            return fail("New task: Templater or Task template not found");
        }

        this.app.saveLocalStorage(last_project_key, choice.folder);
        this.app.saveLocalStorage(last_when_key, values.when);
        if (!this.notes.exists(tasks_folder)) {
            await this.app.vault.createFolder(tasks_folder);
        }
        const folder = this.app.vault.getAbstractFileByPath(tasks_folder);
        if (!(folder instanceof TFolder)) {
            return fail(`New task: ${tasks_folder} is not a folder`);
        }

        const key = this.settings.order_project;
        const order_project = await this.order.queue.run(async () => {
            const members = this.notes.in_folder(tasks_folder);
            return values.when === "today"
                ? await this.order.make_room_after_done(members, key)
                : this.order.bottom(members, key);
        });

        const file = await templater.create_new_note_from_template(template, folder, name, false);
        if (!file) {
            return fail("New task: Templater did not create the note");
        }
        await this.notes.update(file, (fm) => {
            fm.project = choice.project;
            fm.when = values.when;
            if (values.start) {
                fm.start = values.start;
            }
            if (values.scheduled) {
                fm.scheduled = values.scheduled;
            }
            if (values.due) {
                fm.due = values.due;
            }
            fm[key] = order_project;
            if (values.tags.size > 0) {
                fm.tags = [...values.tags];
            }
        });
        if (values.person) {
            await this.app.vault.process(file, (c) => c.replace(/\s*$/, `\n[[${values.person}]]\n`));
        }

        if (open) {
            await this.app.workspace.getLeaf(false).openFile(file);
        } else {
            const notice = new Notice(`Created task: ${name} → ${tasks_folder} (click to open)`, 6000);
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
