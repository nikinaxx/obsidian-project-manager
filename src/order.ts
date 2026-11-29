import { TFile } from "obsidian";
import type { ProjectManagerSettings } from "./settings";
import { TaskNotes, isNumber, isTask } from "./tasks";

/**
 * The two order properties.
 *
 * order-today   Only tasks in Today have a number. A task that comes into Today goes
 *               right after the last task done today; a task that leaves gets it cleared.
 * order-project A checklist of the whole project: done tasks keep their number.
 *               Set when a task is created or moved to another project, otherwise only by ↑/↓.
 */
export class OrderKeeper {
	/** True while the start-of-day job runs; single-note updates wait for it. */
	batching = false;

	constructor(
		private readonly notes: TaskNotes,
		private readonly settings: ProjectManagerSettings,
	) {}

	/**
	 * Makes room for `count` entries right after the last done member (the highest
	 * number among done members; none done = the top). Members from that spot down
	 * move by `count`, but only if the spot is taken. Returns the first free number.
	 */
	async makeRoomAfterDone(members: TFile[], key: string, count = 1): Promise<number> {
		const numbered = members
			.map(file => ({ file, value: this.notes.frontmatter(file)?.[key], done: this.notes.frontmatter(file)?.done === true }))
			.filter((m): m is { file: TFile; value: number; done: boolean } => isNumber(m.value));
		const position = 1 + Math.max(0, ...numbered.filter(m => m.done).map(m => m.value));
		const below = numbered.filter(m => m.value >= position);
		if (below.some(m => m.value < position + count)) {
			for (const m of below) await this.shift(m.file, key, count);
		}
		return position;
	}

	/** The number after the highest one among the members. */
	bottom(members: TFile[], key: string): number {
		const values = members.map(f => this.notes.frontmatter(f)?.[key]).filter(isNumber);
		return 1 + Math.max(0, ...values);
	}

	/** Gives a task that came into Today its number, or clears it for a task that left. */
	async reconcile(file: TFile): Promise<void> {
		if (this.batching) return;
		const key = this.settings.orderToday;
		const inside = this.notes.isInToday(file);
		if (inside && !isNumber(this.notes.frontmatter(file)?.[key])) {
			const others = this.notes.inToday().filter(f => f !== file);
			await this.notes.set(file, key, await this.makeRoomAfterDone(others, key));
		} else if (!inside && this.hasOrderToday(file)) {
			await this.notes.set(file, key, null);
		}
	}

	/** reconcile() for all task notes at once (newcomers in name order). */
	async reconcileAll(): Promise<void> {
		const key = this.settings.orderToday;
		const files = this.notes.all();
		for (const file of files.filter(f => !this.notes.isInToday(f) && this.hasOrderToday(f))) {
			await this.notes.set(file, key, null);
		}
		const inside = files.filter(f => this.notes.isInToday(f));
		const newcomers = inside
			.filter(f => !isNumber(this.notes.frontmatter(f)?.[key]))
			.sort((a, b) => a.basename.localeCompare(b.basename));
		if (newcomers.length === 0) return;
		const first = await this.makeRoomAfterDone(inside.filter(f => !newcomers.includes(f)), key, newcomers.length);
		for (const [i, file] of newcomers.entries()) await this.notes.set(file, key, first + i);
	}

	/**
	 * Swaps rows i and j of a table. The rows keep the numbers they had, so rows hidden
	 * by the view's filters are never touched. Rows without a number (or with duplicates)
	 * get new numbers after the highest one anywhere.
	 */
	async swap(rows: TFile[], i: number, j: number, key: string): Promise<void> {
		const numbers = [...new Set(rows.map(f => this.notes.frontmatter(f)?.[key]).filter(isNumber))].sort((a, b) => a - b);
		let next = this.bottom(this.notes.all(), key);
		while (numbers.length < rows.length) numbers.push(next++);
		const order = [...rows];
		[order[i], order[j]] = [order[j], order[i]];
		for (const [k, file] of order.entries()) {
			if (this.notes.frontmatter(file)?.[key] !== numbers[k]) await this.notes.set(file, key, numbers[k]);
		}
	}

	/**
	 * A task moved to another folder (another project) goes to the bottom of that
	 * project. A renamed folder (the old one no longer exists) keeps its order.
	 */
	async onMoved(file: TFile, oldPath: string): Promise<void> {
		const oldFolder = oldPath.slice(0, oldPath.lastIndexOf("/"));
		if (!isTask(this.notes.frontmatter(file)) || !file.parent || file.parent.path === oldFolder) return;
		if (!this.notes.exists(oldFolder)) return;
		const key = this.settings.orderProject;
		const members = this.notes.inFolder(file.parent.path).filter(f => f !== file);
		await this.notes.set(file, key, this.bottom(members, key));
	}

	private hasOrderToday(file: TFile): boolean {
		const value = this.notes.frontmatter(file)?.[this.settings.orderToday];
		return value !== null && value !== undefined && value !== "";
	}

	/** Reads the current value from the file itself, not from the cache. */
	private shift(file: TFile, key: string, by: number): Promise<void> {
		return this.notes.update(file, fm => {
			if (isNumber(fm[key])) fm[key] += by;
		});
	}
}
