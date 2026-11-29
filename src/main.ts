import { Plugin, TFile } from "obsidian";
import { registerBaseLinks } from "./baseLinks";
import { Completion } from "./completion";
import { StartOfDay } from "./dayJob";
import { NewTask } from "./newTask/createTask";
import { OrderKeeper } from "./order";
import { DEFAULT_SETTINGS, ProjectManagerSettings, ProjectManagerSettingTab } from "./settings";
import { TaskNotes, isTask } from "./tasks";

const DAY_CHECK_INTERVAL_MS = 5 * 60 * 1000;
/** Give the metadata cache time to load before the first start-of-day run. */
const STARTUP_DELAY_MS = 3000;

export default class ProjectManagerPlugin extends Plugin {
	/** Edited in place by the settings tab; every part reads it when it needs it. */
	declare settings: ProjectManagerSettings;

	async onload(): Promise<void> {
		this.settings = Object.assign(structuredClone(DEFAULT_SETTINGS), await this.loadData());
		this.addSettingTab(new ProjectManagerSettingTab(this.app, this));

		const notes = new TaskNotes(this.app);
		const order = new OrderKeeper(notes, this.settings);
		const completion = new Completion(this.app, notes);
		const startOfDay = new StartOfDay(this.app, notes, order);
		const newTask = new NewTask(this.app, this.settings, notes, order);

		this.registerInterval(window.setInterval(() => void startOfDay.run(false), DAY_CHECK_INTERVAL_MS));
		this.app.workspace.onLayoutReady(() => {
			completion.snapshot();
			window.setTimeout(() => void startOfDay.run(true), STARTUP_DELAY_MS);
		});

		this.registerEvent(this.app.vault.on("rename", async (file, oldPath) => {
			completion.onRename(file.path, oldPath);
			if (file instanceof TFile) await order.onMoved(file, oldPath);
		}));

		this.registerEvent(this.app.metadataCache.on("changed", async (file, data, cache) => {
			if (!isTask(cache.frontmatter)) return;
			const wrote = await completion.onChange(file, data, cache);
			if (!wrote) await order.reconcile(file);
		}));

		registerBaseLinks(this, notes, order);

		this.addCommand({
			id: "new-task",
			name: "New task",
			callback: () => newTask.open(),
		});
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
