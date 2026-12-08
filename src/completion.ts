import { App, CachedMetadata, Notice, TFile } from "obsidian";
import { TaskNotes, as_date, date_string, is_task } from "./tasks";
import type { TasksPlugin } from "./types";

/** Local storage (per device): path -> done, as last seen, so ticks made while away are noticed. */
const done_key = "project-manager-done";

interface RecurringLine {
    index: number;
    text: string;
}

/** The first open task line with 🔁 (a recurring task of the Tasks plugin). */
function find_recurring_line(content: string, cache: CachedMetadata): RecurringLine | null
{
    const lines = content.split("\n");
    for (const item of cache.listItems ?? []) {
        if (item.task !== " ") {
            continue;
        }
        const index = item.position.start.line;
        if (lines[index]?.includes("🔁")) {
            return { index, text: lines[index] };
        }
    }
    return null;
}

/** The YYYY-MM-DD date after an emoji (⏳ scheduled, 📅 due, 🛫 start) in a Tasks line. */
function date_after(text: string, emoji: string): string | null
{
    return text.match(new RegExp(`${emoji}\\s*(\\d{4}-\\d{2}-\\d{2})`))?.[1] ?? null;
}

/**
 * Ticking and unticking task notes.
 *  - done ticked: completed = the day the note was modified (the tick may come from
 *    another device, synced later); unticked: completed cleared
 *  - recurring note (one open 🔁 line in the body): ticking completes that line via the
 *    Tasks plugin instead; the note stays open and goes back to later. Its scheduled,
 *    due and start are kept in sync with the open line.
 */
export class Completion {
    /** path -> last seen done value, to tell a fresh tick from an edit of a done note. */
    private readonly last_done = new Map<string, boolean>();

    constructor(
        private readonly app: App,
        private readonly notes: TaskNotes,
    )
    {}

    /** The done states saved by the last session; without them, the current ones. */
    load(): void
    {
        const saved = this.app.loadLocalStorage(done_key) as Record<string, boolean> | null;
        if (saved) {
            for (const [path, done] of Object.entries(saved)) {
                this.last_done.set(path, done);
            }
            return;
        }
        for (const file of this.notes.all()) {
            this.last_done.set(file.path, this.notes.frontmatter(file)?.done === true);
        }
        this.save();
    }

    /** Handles ticks and unticks made while this device was not running. */
    async catch_up(): Promise<void>
    {
        for (const file of this.notes.all()) {
            const cache = this.app.metadataCache.getFileCache(file);
            const seen = this.last_done.get(file.path);
            if (!cache || seen === undefined || seen === (cache.frontmatter?.done === true)) {
                continue;
            }
            await this.on_change(file, await this.app.vault.cachedRead(file), cache);
        }
    }

    on_rename(path: string, old_path: string): void
    {
        const done = this.last_done.get(old_path);
        if (done === undefined) {
            return;
        }
        this.last_done.set(path, done);
        this.last_done.delete(old_path);
        this.save();
    }

    /**
     * Handles a change of a task note. Returns true when it wrote to the note (or gave up);
     * the change event caused by that write does the rest.
     */
    async on_change(file: TFile, data: string, cache: CachedMetadata): Promise<boolean>
    {
        const fm = cache.frontmatter;
        if (!is_task(fm)) {
            return true;
        }

        const done = fm.done === true;
        const was_done = this.last_done.get(file.path); // undefined = not seen yet
        if (was_done !== done) {
            this.last_done.set(file.path, done);
            this.save();
        }
        const recurring = find_recurring_line(data, cache);

        if (done && was_done === false && recurring) {
            await this.complete_recurring(file, recurring);
            return true;
        }
        if (done && was_done === false && !fm.completed) {
            await this.notes.set(file, "completed", date_string(new Date(file.stat.mtime)));
            return true;
        }
        if (!done && fm.completed) {
            await this.notes.set(file, "completed", null);
            return true;
        }
        if (recurring) {
            await this.sync_recurring_dates(file, fm, recurring);
        }
        return false;
    }

    private save(): void
    {
        this.app.saveLocalStorage(done_key, Object.fromEntries(this.last_done));
    }

    /** One single write (line + done + when), so sync never sees a half state. */
    private async complete_recurring(file: TFile, recurring: RecurringLine): Promise<void>
    {
        const tasks_api = (this.app.plugins.plugins["obsidian-tasks-plugin"] as TasksPlugin | undefined)?.apiV1;
        if (!tasks_api) {
            new Notice("Project Manager: Tasks plugin not available");
            return;
        }
        const toggled = tasks_api.executeToggleTaskDoneCommand(recurring.text, file.path);
        let ok = false;
        await this.app.vault.process(file, (content) => {
            const lines = content.split("\n");
            if (lines[recurring.index] !== recurring.text) {
                return content; // changed meanwhile
            }
            lines.splice(recurring.index, 1, toggled);
            ok = true;
            return lines.join("\n")
                .replace(/^(---\n[\s\S]*?^)done:[ \t]*true[ \t]*$/m, "$1done: false")
                .replace(/^(---\n[\s\S]*?^)when:[ \t]*today[ \t]*$/m, "$1when: later");
        });
        if (!ok) {
            new Notice(`Project Manager: "${file.basename}" changed meanwhile, untick and tick again`);
        }
    }

    private async sync_recurring_dates(
        file: TFile,
        fm: Record<string, unknown>,
        recurring: RecurringLine,
    ): Promise<void>
    {
        const scheduled = date_after(recurring.text, "⏳");
        const due = date_after(recurring.text, "📅");
        const start = date_after(recurring.text, "🛫");
        if (as_date(fm.scheduled) === scheduled && as_date(fm.due) === due && as_date(fm.start) === start) {
            return;
        }
        await this.notes.update(file, (f) => {
            f.scheduled = scheduled;
            f.due = due;
            f.start = start;
        });
    }
}
