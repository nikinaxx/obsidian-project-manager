import { App, Modal, Setting } from "obsidian";
import type { ProjectValues } from "../projects";

/** Local storage (per device): the last chosen workspace. */
export const last_workspace_key = "project-manager-last-workspace";

/** Returns false on an error: the window then stays open with the entered values. */
export type CreateProject = (values: ProjectValues, open: boolean) => Promise<boolean>;

/** Window with name and workspace. Enter = create and open, Mod+Enter = create. */
export class NewProjectModal extends Modal {
    private busy = false;

    constructor(app: App, private readonly workspaces: string[], private readonly create: CreateProject)
    {
        super(app);
    }

    override onOpen(): void
    {
        const content_el = this.contentEl;
        this.setTitle("New project");
        this.modalEl.addClass("project-manager-new-project"); // styles.css: same layout as New task

        const last_workspace = this.app.loadLocalStorage(last_workspace_key) as string | null;
        const values: ProjectValues = {
            name: "",
            workspace: last_workspace && this.workspaces.includes(last_workspace)
                ? last_workspace
                : this.workspaces[0] ?? "",
        };

        // Group 1: name, workspace
        new Setting(content_el).setName("Project").addText((input) => {
            input.onChange((v) => {
                values.name = v;
            });
            input.inputEl.style.width = "100%";
            window.setTimeout(() => input.inputEl.focus(), 0);
        });
        new Setting(content_el).setName("Workspace").addDropdown((dropdown) => {
            this.workspaces.forEach((w) => dropdown.addOption(w, w));
            dropdown.setValue(values.workspace).onChange((v) => {
                values.workspace = v;
            });
        });

        // Group 2: buttons
        new Setting(content_el)
            .setClass("project-manager-group")
            .addButton((button) => button.setButtonText("Create").onClick(() => this.submit(values, false)))
            .addButton((button) =>
                button.setButtonText("Create & open").setCta().onClick(() => this.submit(values, true))
            );
        this.scope.register([], "Enter", () => {
            void this.submit(values, true);
            return false;
        });
        this.scope.register(["Mod"], "Enter", () => {
            void this.submit(values, false);
            return false;
        });
    }

    override onClose(): void
    {
        this.contentEl.empty();
    }

    private async submit(values: ProjectValues, open: boolean): Promise<void>
    {
        if (this.busy) {
            return;
        }
        this.busy = true;
        const ok = await this.create(values, open);
        this.busy = false;
        if (ok) {
            this.close();
        }
    }
}
