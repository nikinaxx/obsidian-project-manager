import { App, Notice, TFile, TFolder } from "obsidian";
import { OrderKeeper } from "../order";
import type { ProjectManagerSettings } from "../settings";
import { TaskNotes, hasCategory } from "../tasks";
import type { TemplaterPlugin } from "../types";
import { LAST_PROJECT_KEY, LAST_WHEN_KEY, NewTaskModal, NewTaskValues, ProjectChoice } from "./NewTaskModal";

/** Characters that are not allowed in file names (or break links). */
const INVALID_NAME_CHARS = /[\\/:*?"<>|#^[\]]/g;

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
	) {}

	open(): void {
		const projects = this.activeProjects();
		new NewTaskModal(this.app, this.settings, projects, this.people(), (values, open) =>
			this.create(projects, values, open)).open();
	}

	/** Projects with an active status, labelled "Workspace › Project". */
	private activeProjects(): ProjectChoice[] {
		const { projectsFolder, projectCategory, activeStatuses, tasksSubfolder } = this.settings;
		return this.app.vault.getMarkdownFiles()
			.filter(f => f.path.startsWith(projectsFolder + "/") && f.parent)
			.filter(f => {
				const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
				if (!fm) return false;
				const status = fm.status === true ? "on" : String(fm.status ?? "").toLowerCase();
				return hasCategory(fm, projectCategory) && activeStatuses.includes(status);
			})
			.map(f => ({
				label: `${f.path.slice(projectsFolder.length + 1).split("/")[0]} › ${f.parent!.name}`,
				folder: `${f.parent!.path}/${tasksSubfolder}`,
				project: `[[${f.basename}]]`,
			}))
			.sort((a, b) => a.label.localeCompare(b.label));
	}

	/** Notes in the people category (outside _Meta, so the Person template is skipped). */
	private people(): string[] {
		return this.app.vault.getMarkdownFiles()
			.filter(f => !f.path.startsWith("_Meta/"))
			.filter(f => hasCategory(this.app.metadataCache.getFileCache(f)?.frontmatter, this.settings.peopleCategory))
			.map(f => f.basename)
			.sort((a, b) => a.localeCompare(b));
	}

	private async create(projects: ProjectChoice[], values: NewTaskValues, open: boolean): Promise<boolean> {
		const name = values.name.replace(INVALID_NAME_CHARS, "").replace(/\s+/g, " ").trim();
		if (!name) return fail("New task: name is empty");
		if (name.toLowerCase() === "task") return fail('A task can\'t be named "Task"');
		const choice = projects[values.project];
		if (!choice) return fail("New task: no project selected");
		if (this.notes.exists(`${choice.folder}/${name}.md`)) return fail(`Task already exists: ${choice.folder}/${name}`);
		const templater = (this.app.plugins.plugins["templater-obsidian"] as TemplaterPlugin | undefined)?.templater;
		const template = this.app.vault.getAbstractFileByPath(this.settings.taskTemplate);
		if (!templater || !(template instanceof TFile)) return fail("New task: Templater or Task template not found");

		this.app.saveLocalStorage(LAST_PROJECT_KEY, choice.folder);
		this.app.saveLocalStorage(LAST_WHEN_KEY, values.when);
		if (!this.notes.exists(choice.folder)) await this.app.vault.createFolder(choice.folder);
		const folder = this.app.vault.getAbstractFileByPath(choice.folder);
		if (!(folder instanceof TFolder)) return fail(`New task: ${choice.folder} is not a folder`);

		const key = this.settings.orderProject;
		const members = this.notes.inFolder(choice.folder);
		const orderProject = values.when === "today"
			? await this.order.makeRoomAfterDone(members, key)
			: this.order.bottom(members, key);

		const file = await templater.create_new_note_from_template(template, folder, name, false);
		if (!file) return fail("New task: Templater did not create the note");
		await this.notes.update(file, fm => {
			fm.project = choice.project;
			fm.when = values.when;
			if (values.start) fm.start = values.start;
			if (values.scheduled) fm.scheduled = values.scheduled;
			if (values.due) fm.due = values.due;
			fm[key] = orderProject;
			if (values.tags.size > 0) fm.tags = [...values.tags];
		});
		if (values.person) await this.app.vault.process(file, c => c.replace(/\s*$/, `\n[[${values.person}]]\n`));

		if (open) {
			await this.app.workspace.getLeaf(false).openFile(file);
		} else {
			const notice = new Notice(`Created task: ${name} → ${choice.folder} (click to open)`, 6000);
			notice.messageEl.style.cursor = "pointer";
			notice.messageEl.addEventListener("click", () => void this.app.workspace.getLeaf(false).openFile(file));
		}
		return true;
	}
}

function fail(message: string): false {
	new Notice(message);
	return false;
}
