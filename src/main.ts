import { Plugin, TFile } from "obsidian";
import { register_base_links } from "./baseLinks";
import { Completion } from "./completion";
import { StartOfDay } from "./dayJob";
import { NewMeeting } from "./newMeeting/createMeeting";
import { NewProject } from "./newProject/createProject";
import { NewTask } from "./newTask/createTask";
import { OrderKeeper } from "./order";
import { default_settings, ProjectManagerSettings, ProjectManagerSettingTab } from "./settings";
import { TaskNotes, is_task } from "./tasks";

const day_check_interval_ms = 5 * 60 * 1000;
/** Give the metadata cache time to load before the first start-of-day run. */
const startup_delay_ms = 3000;

export default class ProjectManagerPlugin extends Plugin {
    /** Edited in place by the settings tab; every part reads it when it needs it. */
    declare settings: ProjectManagerSettings;

    override async onload(): Promise<void>
    {
        this.settings = Object.assign(structuredClone(default_settings), await this.loadData());
        this.addSettingTab(new ProjectManagerSettingTab(this.app, this));

        const notes = new TaskNotes(this.app);
        const order = new OrderKeeper(notes, this.settings);
        const completion = new Completion(this.app, notes);
        const start_of_day = new StartOfDay(this.app, notes, order);
        const new_task = new NewTask(this.app, this.settings, notes, order);
        const new_meeting = new NewMeeting(this.app, this.settings);
        const new_project = new NewProject(this.app, this.settings);

        this.registerInterval(window.setInterval(() => void start_of_day.run(false), day_check_interval_ms));
        this.app.workspace.onLayoutReady(() => {
            completion.snapshot();
            window.setTimeout(() => void start_of_day.run(true), startup_delay_ms);
        });

        this.registerEvent(this.app.vault.on("rename", async (file, old_path) => {
            completion.on_rename(file.path, old_path);
            if (file instanceof TFile) {
                await order.on_moved(file, old_path);
            }
        }));

        this.registerEvent(this.app.metadataCache.on("changed", async (file, data, cache) => {
            if (!is_task(cache.frontmatter)) {
                return;
            }
            const wrote = await completion.on_change(file, data, cache);
            if (!wrote) {
                await order.reconcile(file);
            }
        }));

        register_base_links(this, notes, order);

        this.addCommand({
            id: "new-task",
            name: "New task",
            callback: () => new_task.open(),
        });
        this.addCommand({
            id: "new-meeting",
            name: "New meeting",
            callback: () => new_meeting.open(),
        });
        this.addCommand({
            id: "new-project",
            name: "New project",
            callback: () => new_project.open(),
        });
    }

    async save_settings(): Promise<void>
    {
        await this.saveData(this.settings);
    }
}
