import { TFile } from "obsidian";
import { Queue } from "./queue";
import type { ProjectManagerSettings } from "./settings";
import { TaskNotes, as_date, is_number, is_task } from "./tasks";

/**
 * The two order properties.
 *
 * order-today   Every task in Today, 1…n; tasks outside Today have none. A task that comes
 *               into Today goes right after the last task done today; ↑/↓ moves a task ±1.
 * order-project Every task of a project, 1…n from top to bottom. New and moved tasks go
 *               to the bottom; ↑/↓ moves a task ±1 in the whole project.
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

    /** The number after the highest one among the members. */
    bottom(members: TFile[], key: string): number
    {
        const values = members.map((f) => this.notes.frontmatter(f)?.[key]).filter(is_number);
        return 1 + Math.max(0, ...values);
    }

    /** A task that came into or left Today: Today is numbered 1…n again. */
    async reconcile(file: TFile): Promise<void>
    {
        if (this.batching) {
            return;
        }
        const inside = this.notes.is_in_today(file);
        const numbered = is_number(this.notes.frontmatter(file)?.[this.settings.order_today]);
        if (inside ? !numbered : this.has_order_today(file)) {
            await this.number_today();
        }
    }

    /**
     * Clears the number of tasks outside Today and numbers Today 1…n. Numbered tasks keep
     * their order (ties by name); newcomers go right after the last task done today, by name.
     * Returns Today from top to bottom.
     */
    async number_today(): Promise<TFile[]>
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
        const list = [...numbered.slice(0, after_done), ...newcomers, ...numbered.slice(after_done)];
        await this.write_numbers(list, key);
        return list;
    }

    /** ↑/↓ in Today: the task changes places with the one numbered ±1, visible or not. */
    async move_in_today(file: TFile, step: number): Promise<void>
    {
        await this.move(await this.number_today(), file, step, this.settings.order_today);
    }

    /**
     * Numbers the tasks of a project folder 1…n. Numbered tasks keep their order; unnumbered
     * done tasks go above them (oldest completed first), unnumbered open ones below (oldest
     * created first), then by name. Returns the tasks from top to bottom.
     */
    async number_project(folder: string): Promise<TFile[]>
    {
        const key = this.settings.order_project;
        const fm = (f: TFile) => this.notes.frontmatter(f);
        const by_name = (a: TFile, b: TFile): number => a.basename.localeCompare(b.basename);
        const by_date = (property: string) => (a: TFile, b: TFile): number =>
            (as_date(fm(a)?.[property]) ?? "").localeCompare(as_date(fm(b)?.[property]) ?? "") || by_name(a, b);
        const members = this.notes.all().filter((f) => f.parent?.path === folder);
        const numbered = members
            .filter((f) => is_number(fm(f)?.[key]))
            .sort((a, b) => fm(a)?.[key] - fm(b)?.[key] || by_name(a, b));
        const unnumbered = members.filter((f) => !is_number(fm(f)?.[key]));
        const done = unnumbered.filter((f) => fm(f)?.done === true).sort(by_date("completed"));
        const open = unnumbered.filter((f) => fm(f)?.done !== true).sort(by_date("created"));
        const list = [...done, ...numbered, ...open];
        await this.write_numbers(list, key);
        return list;
    }

    /** number_project() for every folder that holds tasks. */
    async number_all_projects(): Promise<void>
    {
        const folders = new Set(this.notes.all().map((f) => f.parent?.path).filter((p) => p !== undefined));
        for (const folder of folders) {
            await this.number_project(folder);
        }
    }

    /** ↑/↓ in a project: the task changes places with the one numbered ±1, visible or not. */
    async move_in_project(file: TFile, step: number): Promise<void>
    {
        if (!file.parent) {
            return;
        }
        await this.move(await this.number_project(file.parent.path), file, step, this.settings.order_project);
    }

    /** A task without a project number goes to the bottom of its project. */
    async reconcile_project(file: TFile): Promise<void>
    {
        const key = this.settings.order_project;
        if (this.batching || !file.parent || is_number(this.notes.frontmatter(file)?.[key])) {
            return;
        }
        const members = this.notes.in_folder(file.parent.path).filter((f) => f !== file);
        await this.notes.set(file, key, this.bottom(members, key));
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

    private async move(list: TFile[], file: TFile, step: number, key: string): Promise<void>
    {
        const i = list.indexOf(file);
        const j = i + step;
        if (i < 0 || j < 0 || j >= list.length) {
            return;
        }
        [list[i], list[j]] = [list[j], list[i]];
        await this.write_numbers(list, key);
    }

    private async write_numbers(list: TFile[], key: string): Promise<void>
    {
        for (const [i, file] of list.entries()) {
            if (this.notes.frontmatter(file)?.[key] !== i + 1) {
                await this.notes.set(file, key, i + 1);
            }
        }
    }

    private has_order_today(file: TFile): boolean
    {
        const value = this.notes.frontmatter(file)?.[this.settings.order_today];
        return value !== null && value !== undefined && value !== "";
    }
}
