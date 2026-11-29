import type { TFile, TFolder } from "obsidian";

declare module "obsidian" {
    interface App {
        /** Not in the public API: the loaded community plugins, by id. */
        plugins: { plugins: Record<string, unknown>; };
    }
}

/** The part of Templater's API this plugin uses. */
export interface TemplaterPlugin {
    templater: {
        create_new_note_from_template(
            template: TFile,
            folder: TFolder,
            filename: string,
            openNewNote: boolean,
        ): Promise<TFile | undefined>;
    };
}

/** The part of the Tasks plugin's API this plugin uses. */
export interface TasksPlugin {
    apiV1?: {
        /** Returns the toggled line (for a recurring task: the next occurrence plus the done one). */
        executeToggleTaskDoneCommand(line: string, path: string): string;
    };
}
