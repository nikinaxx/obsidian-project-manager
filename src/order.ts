import { TFile } from "obsidian";
import { Queue } from "./queue";
import type { ProjectManagerSettings } from "./settings";
import { TaskNotes, is_number, is_task } from "./tasks";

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
    /** Every job that reads and writes order or completion runs through this, never in parallel. */
    readonly queue = new Queue();

    constructor(
        private readonly notes: TaskNotes,
        private readonly settings: ProjectManagerSettings,
    )
    {}

    /**
     * Makes room for `count` entries right after the last done member (the highest
     * number among done members; none done = the top). Members from that spot down
     * move by `count`, but only if the spot is taken. Returns the first free number.
     */
    async make_room_after_done(members: TFile[], key: string, count = 1): Promise<number>
    {
        const numbered = members
            .map((file) => ({
                file,
                value: this.notes.frontmatter(file)?.[key],
                done: this.notes.frontmatter(file)?.done === true,
            }))
            .filter((m): m is { file: TFile; value: number; done: boolean; } => is_number(m.value));
        const position = 1 + Math.max(0, ...numbered.filter((m) => m.done).map((m) => m.value));
        const below = numbered.filter((m) => m.value >= position);
        if (below.some((m) => m.value < position + count)) {
            for (const m of below) {
                await this.shift(m.file, key, count);
            }
        }
        return position;
    }

    /** The number after the highest one among the members. */
    bottom(members: TFile[], key: string): number
    {
        const values = members.map((f) => this.notes.frontmatter(f)?.[key]).filter(is_number);
        return 1 + Math.max(0, ...values);
    }

    /** Gives a task that came into Today its number, or clears it for a task that left. */
    async reconcile(file: TFile): Promise<void>
    {
        if (this.batching) {
            return;
        }
        const key = this.settings.order_today;
        const inside = this.notes.is_in_today(file);
        if (inside && !is_number(this.notes.frontmatter(file)?.[key])) {
            const others = this.notes.in_today().filter((f) => f !== file);
            await this.notes.set(file, key, await this.make_room_after_done(others, key));
        } else if (!inside && this.has_order_today(file)) {
            await this.notes.set(file, key, null);
        }
    }

    /**
     * reconcile() for all task notes at once (newcomers in name order), then Today is
     * numbered 1…n in its current order, which also resolves duplicates.
     */
    async reconcile_all(): Promise<void>
    {
        const key = this.settings.order_today;
        const files = this.notes.all();
        for (const file of files.filter((f) => !this.notes.is_in_today(f) && this.has_order_today(f))) {
            await this.notes.set(file, key, null);
        }
        const value = (f: TFile): unknown => this.notes.frontmatter(f)?.[key];
        const by_name = (a: TFile, b: TFile): number => a.basename.localeCompare(b.basename);
        const inside = files.filter((f) => this.notes.is_in_today(f));
        const numbered = inside
            .filter((f) => is_number(value(f)))
            .sort((a, b) => (value(a) as number) - (value(b) as number) || by_name(a, b));
        const newcomers = inside.filter((f) => !is_number(value(f))).sort(by_name);
        let after_done = 0;
        for (const [i, file] of numbered.entries()) {
            if (this.notes.frontmatter(file)?.done === true) {
                after_done = i + 1;
            }
        }
        const today_list = [...numbered.slice(0, after_done), ...newcomers, ...numbered.slice(after_done)];
        for (const [i, file] of today_list.entries()) {
            if (value(file) !== i + 1) {
                await this.notes.set(file, key, i + 1);
            }
        }
    }

    /**
     * Swaps rows i and j of a table. The rows keep the numbers they had, so rows hidden
     * by the view's filters are never touched. Rows without a number (or with duplicates)
     * get new numbers after the highest one in their list (see list_members).
     */
    async swap(rows: TFile[], i: number, j: number, key: string): Promise<void>
    {
        const numbers = [...new Set(rows.map((f) => this.notes.frontmatter(f)?.[key]).filter(is_number))].sort((a, b) =>
            a - b
        );
        let next = this.bottom(this.list_members(rows, key), key);
        while (numbers.length < rows.length) {
            numbers.push(next++);
        }
        const order = [...rows];
        [order[i], order[j]] = [order[j], order[i]];
        for (const [k, file] of order.entries()) {
            if (this.notes.frontmatter(file)?.[key] !== numbers[k]) {
                await this.notes.set(file, key, numbers[k]);
            }
        }
    }

    /**
     * A task moved to another folder (another project) goes to the bottom of that
     * project. A renamed folder (the old one no longer exists) keeps its order.
     */
    async on_moved(file: TFile, old_path: string): Promise<void>
    {
        const old_folder = old_path.slice(0, old_path.lastIndexOf("/"));
        if (!is_task(this.notes.frontmatter(file)) || !file.parent || file.parent.path === old_folder) {
            return;
        }
        if (!this.notes.exists(old_folder)) {
            return;
        }
        const key = this.settings.order_project;
        const members = this.notes.in_folder(file.parent.path).filter((f) => f !== file);
        await this.notes.set(file, key, this.bottom(members, key));
    }

    /**
     * The tasks that share one order with the rows, hidden ones included: Today for the
     * Today order, otherwise the project folders of the rows. Lists never affect each other.
     */
    private list_members(rows: TFile[], key: string): TFile[]
    {
        if (key === this.settings.order_today) {
            return [...new Set([...rows, ...this.notes.in_today()])];
        }
        const folders = new Set(rows.map((f) => f.parent?.path).filter((p) => p !== undefined));
        return [...new Set([...rows, ...[...folders].flatMap((folder) => this.notes.in_folder(folder))])];
    }

    private has_order_today(file: TFile): boolean
    {
        const value = this.notes.frontmatter(file)?.[this.settings.order_today];
        return value !== null && value !== undefined && value !== "";
    }

    /** Reads the current value from the file itself, not from the cache. */
    private shift(file: TFile, key: string, by: number): Promise<void>
    {
        return this.notes.update(file, (fm) => {
            if (is_number(fm[key])) {
                fm[key] += by;
            }
        });
    }
}
