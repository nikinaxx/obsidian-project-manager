import { App, CachedMetadata, Notice, TFile } from "obsidian";
import { TaskNotes, asDate, isTask, today } from "./tasks";
import type { TasksPlugin } from "./types";

interface RecurringLine {
	index: number;
	text: string;
}

/** The first open task line with 🔁 (a recurring task of the Tasks plugin). */
function findRecurringLine(content: string, cache: CachedMetadata): RecurringLine | null {
	const lines = content.split("\n");
	for (const item of cache.listItems ?? []) {
		if (item.task !== " ") continue;
		const index = item.position.start.line;
		if (lines[index]?.includes("🔁")) return { index, text: lines[index] };
	}
	return null;
}

/** The YYYY-MM-DD date after an emoji (⏳ scheduled, 📅 due, 🛫 start) in a Tasks line. */
function dateAfter(text: string, emoji: string): string | null {
	return text.match(new RegExp(`${emoji}\\s*(\\d{4}-\\d{2}-\\d{2})`))?.[1] ?? null;
}

/**
 * Ticking and unticking task notes.
 *  - done ticked: completed = today; unticked: completed cleared
 *  - recurring note (one open 🔁 line in the body): ticking completes that line via the
 *    Tasks plugin instead; the note stays open and goes back to later. Its scheduled,
 *    due and start are kept in sync with the open line.
 */
export class Completion {
	/** path -> last seen done value, to tell a fresh tick from an edit of a done note. */
	private readonly lastDone = new Map<string, boolean>();

	constructor(
		private readonly app: App,
		private readonly notes: TaskNotes,
	) {}

	snapshot(): void {
		for (const file of this.notes.all()) this.lastDone.set(file.path, this.notes.frontmatter(file)?.done === true);
	}

	onRename(path: string, oldPath: string): void {
		const done = this.lastDone.get(oldPath);
		if (done === undefined) return;
		this.lastDone.set(path, done);
		this.lastDone.delete(oldPath);
	}

	/**
	 * Handles a change of a task note. Returns true when it wrote to the note (or gave up);
	 * the change event caused by that write does the rest.
	 */
	async onChange(file: TFile, data: string, cache: CachedMetadata): Promise<boolean> {
		const fm = cache.frontmatter;
		if (!isTask(fm)) return true;

		const done = fm.done === true;
		const wasDone = this.lastDone.get(file.path);   // undefined = not seen yet
		this.lastDone.set(file.path, done);
		const recurring = findRecurringLine(data, cache);

		if (done && wasDone === false && recurring) {
			await this.completeRecurring(file, recurring);
			return true;
		}
		if (done && wasDone === false && !fm.completed) {
			await this.notes.set(file, "completed", today());
			return true;
		}
		if (!done && fm.completed) {
			await this.notes.set(file, "completed", null);
			return true;
		}
		if (recurring) await this.syncRecurringDates(file, fm, recurring);
		return false;
	}

	/** One single write (line + done + when), so sync never sees a half state. */
	private async completeRecurring(file: TFile, recurring: RecurringLine): Promise<void> {
		const tasksApi = (this.app.plugins.plugins["obsidian-tasks-plugin"] as TasksPlugin | undefined)?.apiV1;
		if (!tasksApi) {
			new Notice("Project Manager: Tasks plugin not available");
			return;
		}
		const toggled = tasksApi.executeToggleTaskDoneCommand(recurring.text, file.path);
		let ok = false;
		await this.app.vault.process(file, content => {
			const lines = content.split("\n");
			if (lines[recurring.index] !== recurring.text) return content;   // changed meanwhile
			lines.splice(recurring.index, 1, toggled);
			ok = true;
			return lines.join("\n")
				.replace(/^(---\n[\s\S]*?^)done:[ \t]*true[ \t]*$/m, "$1done: false")
				.replace(/^(---\n[\s\S]*?^)when:[ \t]*today[ \t]*$/m, "$1when: later");
		});
		if (!ok) new Notice(`Project Manager: "${file.basename}" changed meanwhile, untick and tick again`);
	}

	private async syncRecurringDates(file: TFile, fm: Record<string, unknown>, recurring: RecurringLine): Promise<void> {
		const scheduled = dateAfter(recurring.text, "⏳");
		const due = dateAfter(recurring.text, "📅");
		const start = dateAfter(recurring.text, "🛫");
		if (asDate(fm.scheduled) === scheduled && asDate(fm.due) === due && asDate(fm.start) === start) return;
		await this.notes.update(file, f => {
			f.scheduled = scheduled;
			f.due = due;
			f.start = start;
		});
	}
}
