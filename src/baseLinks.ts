import { Menu, TFile } from "obsidian";
import type ProjectManagerPlugin from "./main";
import { OrderKeeper } from "./order";
import { TaskNotes } from "./tasks";

/**
 * Buttons in Bases tables are formula links like
 *   obsidian://adv-uri?vault=Notes&filepath=<path>&…
 * The plugin handles them in place (instantly) instead of going through the system:
 *   &frontmatterkey=<key>&data=<value>    set a property
 *   &move=up|down[&key=<property>]        ±1 in Today (default) or in the whole project
 *   &menu=when                            menu with the when values from the settings
 * Other links, and links to unknown files, are left alone.
 */
const link_prefix = "obsidian://adv-uri?";

export function register_base_links(plugin: ProjectManagerPlugin, notes: TaskNotes, order: OrderKeeper): void
{
    const { app, settings } = plugin;

    plugin.registerDomEvent(window, "click", async (event: MouseEvent) => {
        const link = event.target instanceof Element ? event.target.closest("a") : null;
        const href = link?.getAttribute("href") ?? "";
        if (!link || !href.startsWith(link_prefix)) {
            return;
        }
        const params = link_params(href);
        const file = app.vault.getAbstractFileByPath(params.get("filepath") ?? "");
        if (!(file instanceof TFile)) {
            return;
        }

        const key = params.get("frontmatterkey");
        const move = params.get("move");
        const menus: Record<string, string[]> = { when: settings.when_values };
        const menu = params.get("menu") ?? "";

        if (key && params.has("data")) {
            stop(event);
            await notes.set(file, key, params.get("data"));
        } else if (move === "up" || move === "down") {
            stop(event);
            const step = move === "up" ? -1 : 1;
            if (params.get("key") === settings.order_project) {
                await order.queue.run(() => order.move_in_project(file, step));
            } else {
                await order.queue.run(() => order.move_in_today(file, step));
            }
        } else if (Object.hasOwn(menus, menu)) {
            stop(event);
            show_menu(event, file, menu, menus[menu]);
        }
    }, { capture: true });

    /** Menu with the allowed values; the current one is ticked. */
    function show_menu(event: MouseEvent, file: TFile, key: string, values: string[]): void
    {
        const current = notes.frontmatter(file)?.[key];
        const menu = new Menu();
        for (const value of values) {
            menu.addItem((item) =>
                item
                    .setTitle(value)
                    .setChecked(value === current)
                    .onClick(() => notes.set(file, key, value))
            );
        }
        menu.showAtMouseEvent(event);
    }
}

function link_params(href: string): URLSearchParams
{
    return new URLSearchParams(href.slice(href.indexOf("?") + 1));
}

/** Keeps the click from reaching Obsidian (which would open the link through the system). */
function stop(event: MouseEvent): void
{
    event.preventDefault();
    event.stopImmediatePropagation();
}
