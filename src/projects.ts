import type { App } from "obsidian";
import type { ProjectManagerSettings } from "./settings";
import { clean_name, has_category } from "./tasks";

export interface ProjectChoice {
    /** "Workspace › Project" */
    label: string;
    /** Folder of the project note */
    folder: string;
    /** Link written to the project property */
    project: string;
}

/** Projects with an active status, labelled "Workspace › Project". */
export function active_projects(app: App, settings: ProjectManagerSettings): ProjectChoice[]
{
    const { projects_folder, project_category, active_statuses } = settings;
    return app.vault.getMarkdownFiles()
        .filter((f) => f.path.startsWith(projects_folder + "/") && f.parent)
        .filter((f) => {
            const fm = app.metadataCache.getFileCache(f)?.frontmatter;
            if (!fm) {
                return false;
            }
            const status = fm.status === true ? "on" : String(fm.status ?? "").toLowerCase();
            return has_category(fm, project_category) && active_statuses.includes(status);
        })
        .map((f) => ({
            label: `${f.path.slice(projects_folder.length + 1).split("/")[0]} › ${f.parent!.name}`,
            folder: f.parent!.path,
            project: `[[${f.basename}]]`,
        }))
        .sort((a, b) => a.label.localeCompare(b.label));
}

/** Notes in the people category (outside _Meta, so the Person template is skipped). */
export function people(app: App, settings: ProjectManagerSettings): string[]
{
    return app.vault.getMarkdownFiles()
        .filter((f) => !f.path.startsWith("_Meta/"))
        .filter((f) => has_category(app.metadataCache.getFileCache(f)?.frontmatter, settings.people_category))
        .map((f) => f.basename)
        .sort((a, b) => a.localeCompare(b));
}

export interface ProjectValues {
    name: string;
    workspace: string;
}

export type ProjectPlan =
    | { ok: true; folder: string; name: string; properties: { workspace: string[]; }; }
    | { ok: false; error: string; };

/** Where the project goes ("<projects>/<workspace>/<name>/<name>.md") and its workspace link. */
export function plan_project(app: App, settings: ProjectManagerSettings, values: ProjectValues): ProjectPlan
{
    const name = clean_name(values.name);
    if (!name) {
        return { ok: false, error: "New project: name is empty" };
    }
    if (!settings.workspaces.includes(values.workspace)) {
        return { ok: false, error: "New project: no workspace selected" };
    }
    const folder = `${settings.projects_folder}/${values.workspace}/${name}`;
    if (app.vault.getAbstractFileByPath(folder)) {
        return { ok: false, error: `Project already exists: ${folder}` };
    }
    const note = settings.workspace_note.replaceAll("{workspace}", values.workspace);
    return { ok: true, folder, name, properties: { workspace: [`[[${note}]]`] } };
}
