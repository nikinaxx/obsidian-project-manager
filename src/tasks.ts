import { App, FrontMatterCache, TFile, getAllTags } from "obsidian";

/** A local date as YYYY-MM-DD, `offset_days` from today. */
export function local_date(offset_days = 0): string
{
    const date = new Date();
    date.setDate(date.getDate() + offset_days);
    return date_string(date);
}

/** A Date as local YYYY-MM-DD. */
export function date_string(date: Date): string
{
    const pad = (n: number): string => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today's date as YYYY-MM-DD. */
export const today = (): string => local_date();

/** A frontmatter date (string or Date-like) as YYYY-MM-DD, or null when empty. */
export const as_date = (value: unknown): string | null => (value ? String(value).slice(0, 10) : null);

/** Characters that are not allowed in file names (or break links). */
const invalid_name_chars = /[\\/:*?"<>|#^[\]]/g;

/** A name usable as a file name: invalid characters removed, spaces collapsed. */
export const clean_name = (name: string): string => name.replace(invalid_name_chars, "").replace(/\s+/g, " ").trim();

export const is_number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export const is_task = (fm: FrontMatterCache | undefined): fm is FrontMatterCache => fm?.type === "task";

export const has_category = (fm: FrontMatterCache | undefined, category: string): boolean =>
    [fm?.category ?? []].flat().some((c) => String(c).includes(category));

/** Tags that keep a task out of Today (someone else has to act first). */
const blocking_tags = ["#waiting", "#assigned"];

/** Task notes (type: task) as seen by Obsidian's metadata cache. */
export class TaskNotes {
    /** Frontmatter this plugin wrote that the metadata cache does not show yet. */
    private readonly written = new Map<string, FrontMatterCache>();

    constructor(private readonly app: App)
    {}

    frontmatter(file: TFile): FrontMatterCache | undefined
    {
        return this.written.get(file.path) ?? this.app.metadataCache.getFileCache(file)?.frontmatter;
    }

    /** Call when the metadata cache has re-read the file. */
    cache_updated(path: string): void
    {
        this.written.delete(path);
    }

    all(): TFile[]
    {
        return this.app.vault.getMarkdownFiles().filter((f) => is_task(this.frontmatter(f)));
    }

    /** Task notes in a folder and its subfolders. */
    in_folder(folder: string): TFile[]
    {
        return this.all().filter((f) => f.path.startsWith(folder + "/"));
    }

    exists(path: string): boolean
    {
        return this.app.vault.getAbstractFileByPath(path) !== null;
    }

    set(file: TFile, key: string, value: unknown): Promise<void>
    {
        return this.update(file, (fm) => {
            fm[key] = value;
        });
    }

    /** Changes the frontmatter in the file (read, change and write in one step). */
    update(file: TFile, change: (fm: FrontMatterCache) => void): Promise<void>
    {
        return this.app.fileManager.processFrontMatter(file, (fm: FrontMatterCache) => {
            change(fm);
            this.written.set(file.path, { ...fm });
        });
    }

    /**
     * Whether a task is a row of the Today view. Must match the filters at the top of
     * Tasks today.base: open with when today, started and not waiting/assigned; or completed today.
     */
    is_in_today(file: TFile): boolean
    {
        const cache = this.app.metadataCache.getFileCache(file);
        const fm = this.frontmatter(file);
        if (!cache || !is_task(fm)) {
            return false;
        }
        if (as_date(fm.completed) === today()) {
            return true;
        }
        if (fm.done === true || fm.when !== "today") {
            return false;
        }
        const start = as_date(fm.start);
        if (start && start > today()) {
            return false;
        }
        const tags = (getAllTags(cache) ?? []).map((t) => t.toLowerCase());
        return !blocking_tags.some((t) => tags.includes(t));
    }

    in_today(): TFile[]
    {
        return this.all().filter((f) => this.is_in_today(f));
    }
}
