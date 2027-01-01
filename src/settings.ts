import { App, PluginSettingTab, Setting } from "obsidian";
import { automation_on, set_automation } from "./automation";
import type ProjectManagerPlugin from "./main";

export interface ProjectManagerSettings {
    task_template: string;
    meeting_template: string;
    project_template: string;
    projects_folder: string;
    workspaces: string[];
    workspace_note: string;
    project_category: string;
    active_statuses: string[];
    tasks_subfolder: string;
    meetings_subfolder: string;
    people_category: string;
    tags: string[];
    when_values: string[];
    default_when: string;
    order_today: string;
    order_project: string;
    open_files: string[];
}

/**
 * Renaming the order properties here or in the settings does not change the bases:
 * the sort in the Today and project views must use the same names.
 */
export const default_settings: ProjectManagerSettings = {
    task_template: "_Meta/Templates/Insert/Task.md",
    meeting_template: "_Meta/Templates/Insert/Meeting.md",
    project_template: "_Meta/Templates/Insert/Project.md",
    projects_folder: "Projects",
    workspaces: ["Private", "Domzy", "Strips"],
    workspace_note: "{workspace} projects",
    project_category: "[[Projects]]",
    active_statuses: ["on", "ongoing"],
    tasks_subfolder: "Tasks",
    meetings_subfolder: "Meetings",
    people_category: "[[People]]",
    tags: ["quick", "discuss", "waiting", "assigned"],
    when_values: ["today", "this-week", "later"],
    default_when: "later",
    order_today: "order-today",
    order_project: "order-project",
    open_files: ["Projects/Tasks.md"],
};

type KeysOfType<T> = {
    [K in keyof ProjectManagerSettings]: ProjectManagerSettings[K] extends T ? K : never;
}[keyof ProjectManagerSettings];

/** Settings are read each time they are used, so changes apply immediately. Empty fields fall back to the default. */
export class ProjectManagerSettingTab extends PluginSettingTab {
    constructor(app: App, private readonly plugin: ProjectManagerPlugin)
    {
        super(app, plugin);
    }

    override display(): void
    {
        this.containerEl.empty();

        this.heading("This device");
        new Setting(this.containerEl)
            .setName("Run automation on this device")
            .setDesc(
                "Sets completed, completes recurring tasks, keeps the order and runs start of day. Turn on on one device only.",
            )
            .addToggle((toggle) =>
                toggle.setValue(automation_on(this.app)).onChange((on) => set_automation(this.app, on))
            );

        this.heading("New task");
        this.text(
            "task_template",
            "Task template",
            "Path of the template new task notes are created from (via Templater).",
        );
        this.list("tags", "Tags", "Tag buttons in the New task window, comma-separated.");
        this.list(
            "when_values",
            "When values",
            "Values in the New task window and the when menu in bases, comma-separated.",
        );
        this.text("default_when", "Default when", "Used until a value has been chosen once.");

        this.heading("New meeting");
        this.text(
            "meeting_template",
            "Meeting template",
            "Path of the template new meeting notes are created from (via Templater).",
        );

        this.heading("New project");
        this.text(
            "project_template",
            "Project template",
            "Path of the template new project notes are created from (via Templater).",
        );
        this.list("workspaces", "Workspaces", "Workspaces in the New project window, comma-separated.");
        this.text(
            "workspace_note",
            "Workspace note",
            "Note the workspace property of a new project links to; {workspace} is replaced by its name.",
        );

        this.heading("Projects and people");
        this.text(
            "projects_folder",
            "Projects folder",
            "Top folder; the next folder level is the workspace (Private, Strips…).",
        );
        this.text("project_category", "Project category", "A note is a project if its category contains this.");
        this.list(
            "active_statuses",
            "Active statuses",
            "Projects with these statuses appear in the New task and New meeting windows, comma-separated.",
        );
        this.text("tasks_subfolder", "Tasks subfolder", "Task notes go into this folder next to the project note.");
        this.text(
            "meetings_subfolder",
            "Meetings subfolder",
            "Meeting notes go into this folder next to the project note.",
        );
        this.text("people_category", "People category", "A note is a person if its category contains this.");

        this.heading("Order properties");
        new Setting(this.containerEl).setDesc(
            "If you rename these, change the bases too (Tasks today.base, Project tasks.base) and rename the property in the task notes.",
        );
        this.text("order_today", "Today order", "Written by ↑/↓ in Today and set for tasks that come into Today.");
        this.text(
            "order_project",
            "Project order",
            "Every task of a project, 1…n. ↑/↓ moves ±1; new tasks go to the bottom.",
        );

        this.heading("Commands");
        this.list(
            "open_files",
            "Open files",
            "One Open … command per path, comma-separated. Reload the plugin after changing.",
        );
    }

    private heading(name: string): void
    {
        new Setting(this.containerEl).setName(name).setHeading();
    }

    private text(key: KeysOfType<string>, name: string, desc: string): void
    {
        const settings = this.plugin.settings;
        new Setting(this.containerEl).setName(name).setDesc(desc).addText((input) =>
            input
                .setPlaceholder(default_settings[key])
                .setValue(settings[key])
                .onChange(async (value) => {
                    settings[key] = value.trim() || default_settings[key];
                    await this.plugin.save_settings();
                })
        );
    }

    private list(key: KeysOfType<string[]>, name: string, desc: string): void
    {
        const settings = this.plugin.settings;
        new Setting(this.containerEl).setName(name).setDesc(desc).addText((input) =>
            input
                .setPlaceholder(default_settings[key].join(", "))
                .setValue(settings[key].join(", "))
                .onChange(async (value) => {
                    const values = value.split(",").map((v) => v.trim()).filter(Boolean);
                    settings[key] = values.length > 0 ? values : [...default_settings[key]];
                    await this.plugin.save_settings();
                })
        );
    }
}
