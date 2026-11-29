import { App, PluginSettingTab, Setting } from "obsidian";
import type ProjectManagerPlugin from "./main";

export interface ProjectManagerSettings {
	taskTemplate: string;
	projectsFolder: string;
	projectCategory: string;
	activeStatuses: string[];
	tasksSubfolder: string;
	peopleCategory: string;
	tags: string[];
	whenValues: string[];
	defaultWhen: string;
	orderToday: string;
	orderProject: string;
}

/**
 * Renaming the order properties here or in the settings does not change the bases:
 * the sort in the Today and project views must use the same names.
 */
export const DEFAULT_SETTINGS: ProjectManagerSettings = {
	taskTemplate: "_Meta/Templates/Insert/Task.md",
	projectsFolder: "Projects",
	projectCategory: "[[Projects]]",
	activeStatuses: ["on", "ongoing"],
	tasksSubfolder: "Tasks",
	peopleCategory: "[[People]]",
	tags: ["quick", "discuss", "waiting", "assigned"],
	whenValues: ["today", "this-week", "later"],
	defaultWhen: "later",
	orderToday: "order-today",
	orderProject: "order-project",
};

type KeysOfType<T> = {
	[K in keyof ProjectManagerSettings]: ProjectManagerSettings[K] extends T ? K : never;
}[keyof ProjectManagerSettings];

/** Settings are read each time they are used, so changes apply immediately. Empty fields fall back to the default. */
export class ProjectManagerSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: ProjectManagerPlugin) {
		super(app, plugin);
	}

	display(): void {
		this.containerEl.empty();

		this.heading("New task");
		this.text("taskTemplate", "Task template", "Path of the template new task notes are created from (via Templater).");
		this.list("tags", "Tags", "Tag buttons in the New task window, comma-separated.");
		this.list("whenValues", "When values", "Values in the New task window and the when menu in bases, comma-separated.");
		this.text("defaultWhen", "Default when", "Used until a value has been chosen once.");

		this.heading("Projects and people");
		this.text("projectsFolder", "Projects folder", "Top folder; the next folder level is the workspace (Private, Strips…).");
		this.text("projectCategory", "Project category", "A note is a project if its category contains this.");
		this.list("activeStatuses", "Active statuses", "Projects with these statuses appear in the New task window, comma-separated.");
		this.text("tasksSubfolder", "Tasks subfolder", "Task notes go into this folder next to the project note.");
		this.text("peopleCategory", "People category", "A note is a person if its category contains this.");

		this.heading("Order properties");
		new Setting(this.containerEl).setDesc(
			"If you rename these, change the bases too (Tasks today.base, Project tasks.base) and rename the property in the task notes.",
		);
		this.text("orderToday", "Today order", "Written by ↑/↓ in Today and set for tasks that come into Today.");
		this.text("orderProject", "Project order", "Written by ↑/↓ in project views and set for new tasks.");
	}

	private heading(name: string): void {
		new Setting(this.containerEl).setName(name).setHeading();
	}

	private text(key: KeysOfType<string>, name: string, desc: string): void {
		const settings = this.plugin.settings;
		new Setting(this.containerEl).setName(name).setDesc(desc).addText(input => input
			.setPlaceholder(DEFAULT_SETTINGS[key])
			.setValue(settings[key])
			.onChange(async value => {
				settings[key] = value.trim() || DEFAULT_SETTINGS[key];
				await this.plugin.saveSettings();
			}));
	}

	private list(key: KeysOfType<string[]>, name: string, desc: string): void {
		const settings = this.plugin.settings;
		new Setting(this.containerEl).setName(name).setDesc(desc).addText(input => input
			.setPlaceholder(DEFAULT_SETTINGS[key].join(", "))
			.setValue(settings[key].join(", "))
			.onChange(async value => {
				const values = value.split(",").map(v => v.trim()).filter(Boolean);
				settings[key] = values.length > 0 ? values : [...DEFAULT_SETTINGS[key]];
				await this.plugin.saveSettings();
			}));
	}
}
