import { App, FrontMatterCache, TFile, getAllTags } from "obsidian";

/** A local date as YYYY-MM-DD, `offsetDays` from today. */
export function localDate(offsetDays = 0): string {
	const date = new Date();
	date.setDate(date.getDate() + offsetDays);
	const pad = (n: number): string => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today's date as YYYY-MM-DD. */
export const today = (): string => localDate();

/** A frontmatter date (string or Date-like) as YYYY-MM-DD, or null when empty. */
export const asDate = (value: unknown): string | null => (value ? String(value).slice(0, 10) : null);

export const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export const isTask = (fm: FrontMatterCache | undefined): fm is FrontMatterCache => fm?.type === "task";

export const hasCategory = (fm: FrontMatterCache | undefined, category: string): boolean =>
	[fm?.category ?? []].flat().some(c => String(c).includes(category));

/** Tags that keep a task out of Today (someone else has to act first). */
const BLOCKING_TAGS = ["#waiting", "#assigned"];

/** Task notes (type: task) as seen by Obsidian's metadata cache. */
export class TaskNotes {
	constructor(private readonly app: App) {}

	frontmatter(file: TFile): FrontMatterCache | undefined {
		return this.app.metadataCache.getFileCache(file)?.frontmatter;
	}

	all(): TFile[] {
		return this.app.vault.getMarkdownFiles().filter(f => isTask(this.frontmatter(f)));
	}

	/** Task notes in a folder and its subfolders. */
	inFolder(folder: string): TFile[] {
		return this.all().filter(f => f.path.startsWith(folder + "/"));
	}

	exists(path: string): boolean {
		return this.app.vault.getAbstractFileByPath(path) !== null;
	}

	set(file: TFile, key: string, value: unknown): Promise<void> {
		return this.update(file, fm => {
			fm[key] = value;
		});
	}

	/** Changes the frontmatter in the file (read, change and write in one step). */
	update(file: TFile, change: (fm: FrontMatterCache) => void): Promise<void> {
		return this.app.fileManager.processFrontMatter(file, change);
	}

	/**
	 * Whether a task is a row of the Today view. Must match the filters at the top of
	 * Tasks today.base: when is today, open or done today, started, not waiting/assigned.
	 */
	isInToday(file: TFile): boolean {
		const cache = this.app.metadataCache.getFileCache(file);
		const fm = cache?.frontmatter;
		if (!cache || !isTask(fm) || fm.when !== "today") return false;
		if (fm.done === true && asDate(fm.completed) !== today()) return false;
		const start = asDate(fm.start);
		if (start && start > today()) return false;
		const tags = (getAllTags(cache) ?? []).map(t => t.toLowerCase());
		return !BLOCKING_TAGS.some(t => tags.includes(t));
	}

	inToday(): TFile[] {
		return this.all().filter(f => this.isInToday(f));
	}
}
