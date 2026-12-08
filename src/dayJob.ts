import { App } from "obsidian";
import { OrderKeeper } from "./order";
import { TaskNotes, as_date, local_date, today } from "./tasks";

/** Local storage (per device): the last day the job ran. */
const last_day_key = "project-manager-last-day";
const cache_wait_ms = 5000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));

/**
 * Start of day, on startup and when the date has changed:
 *  - open tasks whose scheduled or due date arrived since the last processed day get
 *    when: today (only those dates, so a task you sent away is not pulled back)
 *  - then order-today is brought in line for all tasks (done yesterday: cleared)
 *  - then every project is numbered 1…n
 */
export class StartOfDay {
    private running = false;

    constructor(
        private readonly app: App,
        private readonly notes: TaskNotes,
        private readonly order: OrderKeeper,
    )
    {}

    /** force: reconcile the order even when the day has not changed (on startup). */
    async run(force: boolean): Promise<void>
    {
        const day = today();
        const last_day = this.app.loadLocalStorage(last_day_key) as string | null;
        if ((last_day === day && !force) || this.running) {
            return;
        }
        this.running = this.order.batching = true;
        try {
            if (last_day !== day) {
                await this.pull_in_arrived(last_day ?? local_date(-1), day);
                this.app.saveLocalStorage(last_day_key, day);
            }
            await this.order.reconcile_all();
            await this.order.number_all_projects();
        } finally {
            this.running = this.order.batching = false;
        }
    }

    /** Open tasks with a scheduled or due date in (from, to] -> when: today. */
    private async pull_in_arrived(from: string, to: string): Promise<void>
    {
        const arrived = this.notes.all().filter((file) => {
            const fm = this.notes.frontmatter(file);
            if (!fm || fm.done === true || fm.when === "today") {
                return false;
            }
            return [as_date(fm.scheduled), as_date(fm.due)].some((d) => d !== null && d > from && d <= to);
        });
        for (const file of arrived) {
            await this.notes.set(file, "when", "today");
        }

        // The order is computed from the cache: wait until it shows the change.
        const end = Date.now() + cache_wait_ms;
        while (arrived.some((f) => this.notes.frontmatter(f)?.when !== "today") && Date.now() < end) {
            await sleep(100);
        }
    }
}
