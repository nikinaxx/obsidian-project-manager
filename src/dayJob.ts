import { App } from "obsidian";
import { OrderKeeper } from "./order";
import { TaskNotes, asDate, localDate, today } from "./tasks";

/** Local storage (per device): the last day the job ran. */
const LAST_DAY_KEY = "project-manager-last-day";
const CACHE_WAIT_MS = 5000;

const sleep = (ms: number): Promise<void> => new Promise(resolve => window.setTimeout(resolve, ms));

/**
 * Start of day, on startup and when the date has changed:
 *  - open tasks whose scheduled or due date arrived since the last processed day get
 *    when: today (only those dates, so a task you sent away is not pulled back)
 *  - then order-today is brought in line for all tasks (done yesterday: cleared)
 */
export class StartOfDay {
	private running = false;

	constructor(
		private readonly app: App,
		private readonly notes: TaskNotes,
		private readonly order: OrderKeeper,
	) {}

	/** force: reconcile the order even when the day has not changed (on startup). */
	async run(force: boolean): Promise<void> {
		const day = today();
		const lastDay = this.app.loadLocalStorage(LAST_DAY_KEY) as string | null;
		if ((lastDay === day && !force) || this.running) return;
		this.running = this.order.batching = true;
		try {
			if (lastDay !== day) {
				await this.pullInArrived(lastDay ?? localDate(-1), day);
				this.app.saveLocalStorage(LAST_DAY_KEY, day);
			}
			await this.order.reconcileAll();
		} finally {
			this.running = this.order.batching = false;
		}
	}

	/** Open tasks with a scheduled or due date in (from, to] -> when: today. */
	private async pullInArrived(from: string, to: string): Promise<void> {
		const arrived = this.notes.all().filter(file => {
			const fm = this.notes.frontmatter(file);
			if (!fm || fm.done === true || fm.when === "today") return false;
			return [asDate(fm.scheduled), asDate(fm.due)].some(d => d !== null && d > from && d <= to);
		});
		for (const file of arrived) await this.notes.set(file, "when", "today");

		// The order is computed from the cache: wait until it shows the change.
		const end = Date.now() + CACHE_WAIT_MS;
		while (arrived.some(f => this.notes.frontmatter(f)?.when !== "today") && Date.now() < end) await sleep(100);
	}
}
