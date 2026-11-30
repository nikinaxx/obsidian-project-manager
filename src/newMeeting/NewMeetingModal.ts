import { App, Modal, Setting } from "obsidian";
import type { ProjectChoice } from "../projects";
import { today } from "../tasks";
import type { MeetingValues } from "./meeting";

/** Local storage (per device): the last chosen project folder. */
export const last_meeting_project_key = "project-manager-last-meeting-project";

/** Returns false on an error: the window then stays open with the entered values. */
export type CreateMeeting = (values: MeetingValues, open: boolean) => Promise<boolean>;

/** Window with topic, project, date and attendees. Enter = create and open, Mod+Enter = create. */
export class NewMeetingModal extends Modal {
    private busy = false;

    constructor(
        app: App,
        private readonly projects: ProjectChoice[],
        private readonly people: string[],
        private readonly create: CreateMeeting,
    )
    {
        super(app);
    }

    override onOpen(): void
    {
        const content_el = this.contentEl;
        this.setTitle("New meeting");
        this.modalEl.addClass("project-manager-new-meeting"); // styles.css: same layout as New task

        const last_project = this.projects.findIndex((p) =>
            p.folder === this.app.loadLocalStorage(last_meeting_project_key)
        );
        const values: MeetingValues = {
            topic: "",
            project: Math.max(0, last_project),
            date: today(),
            attendees: [],
        };

        // Group 1: topic, project, date
        new Setting(content_el).setName("Topic").addText((input) => {
            input.onChange((v) => {
                values.topic = v;
            });
            input.inputEl.style.width = "100%";
            window.setTimeout(() => input.inputEl.focus(), 0);
        });
        new Setting(content_el).setName("Project").addDropdown((dropdown) => {
            this.projects.forEach((p, i) => dropdown.addOption(String(i), p.label));
            dropdown.setValue(String(values.project)).onChange((v) => {
                values.project = Number(v);
            });
        });
        new Setting(content_el).setName("Date").addText((input) => {
            input.inputEl.type = "date";
            input.setValue(values.date).onChange((v) => {
                values.date = v;
            });
        });

        // Group 2: attendees, chosen ones as buttons (click to remove)
        const attendee_row = new Setting(content_el)
            .setName("Attendees")
            .setClass("project-manager-group")
            .setClass("project-manager-attendees");
        const chosen_el = attendee_row.controlEl.createDiv({ cls: "project-manager-chosen" });
        const render = (): void => {
            chosen_el.empty();
            for (const person of values.attendees) {
                const button = chosen_el.createEl("button", { text: person });
                button.onclick = () => {
                    values.attendees = values.attendees.filter((a) => a !== person);
                    render();
                };
            }
        };
        attendee_row.addDropdown((dropdown) => {
            dropdown.addOption("", "Add…");
            this.people.forEach((p) => dropdown.addOption(p, p));
            dropdown.onChange((v) => {
                if (v && !values.attendees.includes(v)) {
                    values.attendees.push(v);
                    render();
                }
                dropdown.setValue("");
            });
        });

        // Group 3: buttons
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

    private async submit(values: MeetingValues, open: boolean): Promise<void>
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
