import { App, Modal, Setting } from "obsidian";
import type { ProjectManagerSettings } from "../settings";

/** Local storage (per device): the last chosen project folder and when. */
export const last_project_key = "project-manager-last-project";
export const last_when_key = "project-manager-last-when";

export interface ProjectChoice {
    /** "Workspace › Project" */
    label: string;
    /** Folder the task note goes into */
    folder: string;
    /** Link written to the project property */
    project: string;
}

export interface NewTaskValues {
    name: string;
    project: number; // index into the project list
    when: string;
    start: string;
    scheduled: string;
    due: string;
    tags: Set<string>;
    person: string;
}

/** Returns false on an error: the window then stays open with the entered values. */
export type CreateTask = (values: NewTaskValues, open: boolean) => Promise<boolean>;

/** Window with name, project, when, dates, tags and person. Enter = create, Mod+Enter = create and open. */
export class NewTaskModal extends Modal {
    private busy = false;

    constructor(
        app: App,
        private readonly settings: ProjectManagerSettings,
        private readonly projects: ProjectChoice[],
        private readonly people: string[],
        private readonly create: CreateTask,
    )
    {
        super(app);
    }

    override onOpen(): void
    {
        const content_el = this.contentEl;
        const settings = this.settings;
        this.setTitle("New task");
        this.modalEl.addClass("project-manager-new-task"); // styles.css: lines only between groups

        const last_project = this.projects.findIndex((p) => p.folder === this.app.loadLocalStorage(last_project_key));
        const last_when = this.app.loadLocalStorage(last_when_key) as string | null;
        const values: NewTaskValues = {
            name: "",
            project: Math.max(0, last_project),
            when: last_when && settings.when_values.includes(last_when) ? last_when : settings.default_when,
            start: "",
            scheduled: "",
            due: "",
            tags: new Set(),
            person: "",
        };

        // Group 1: task, project, when
        new Setting(content_el).setName("Task").addText((input) => {
            input.onChange((v) => {
                values.name = v;
            });
            input.inputEl.style.width = "100%";
            window.setTimeout(() => input.inputEl.focus(), 0);
        });
        new Setting(content_el).setName("Project").addDropdown((dropdown) => {
            this.projects.forEach((p, i) => dropdown.addOption(String(i), p.label));
            dropdown.setValue(String(values.project)).onChange((v) => {
                values.project = Number(v);
            });
        });
        new Setting(content_el).setName("When").addDropdown((dropdown) => {
            settings.when_values.forEach((w) => dropdown.addOption(w, w));
            dropdown.setValue(values.when).onChange((v) => {
                values.when = v;
            });
        });

        // Group 2: dates
        const dates = [["start", "Start"], ["scheduled", "Scheduled"], ["due", "Due"]] as const;
        for (const [key, name] of dates) {
            const row = new Setting(content_el).setName(name).addText((input) => {
                input.inputEl.type = "date";
                input.onChange((v) => {
                    values[key] = v;
                });
            });
            if (key === "start") {
                row.setClass("project-manager-group");
            }
        }

        // Group 3: tags and person
        const tag_row = new Setting(content_el).setName("Tags").setClass("project-manager-group");
        for (const tag of settings.tags) {
            const button = tag_row.controlEl.createEl("button", { text: tag });
            button.onclick = () => {
                if (values.tags.has(tag)) {
                    values.tags.delete(tag);
                } else {
                    values.tags.add(tag);
                }
                button.toggleClass("mod-cta", values.tags.has(tag));
            };
        }
        new Setting(content_el).setName("Person").addDropdown((dropdown) => {
            dropdown.addOption("", "–");
            this.people.forEach((p) => dropdown.addOption(p, p));
            dropdown.onChange((v) => {
                values.person = v;
            });
        });

        // Group 4: buttons
        new Setting(content_el)
            .setClass("project-manager-group")
            .addButton((button) => button.setButtonText("Create").onClick(() => this.submit(values, false)))
            .addButton((button) =>
                button.setButtonText("Create & open").setCta().onClick(() => this.submit(values, true))
            );
        this.scope.register([], "Enter", () => {
            void this.submit(values, false);
            return false;
        });
        this.scope.register(["Mod"], "Enter", () => {
            void this.submit(values, true);
            return false;
        });
    }

    override onClose(): void
    {
        this.contentEl.empty();
    }

    private async submit(values: NewTaskValues, open: boolean): Promise<void>
    {
        if (this.busy) {
            return;
        }
        this.busy = true;
        const ok = await this.create(values, open);
        this.busy = false;
        if (ok) {
            this.close();
        }
    }
}
