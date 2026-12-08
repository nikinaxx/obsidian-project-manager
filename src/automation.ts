import { App } from "obsidian";

/**
 * Local storage (per device, not synced): whether this device runs the automation
 * (completion, order, start of day). Only one device may, or synced copies conflict.
 */
const automation_key = "project-manager-automation";

export const automation_on = (app: App): boolean => app.loadLocalStorage(automation_key) === "on";

export function set_automation(app: App, on: boolean): void
{
    app.saveLocalStorage(automation_key, on ? "on" : null);
}
