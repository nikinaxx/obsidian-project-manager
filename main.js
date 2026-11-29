// Nik Tasks: automation for task notes (type: task).
//  1-3. "done" ticked (false -> true): sets "completed"; unticked: empties it
//       recurring notes (one open Tasks line with 🔁 in the body):
//         * ticking "done" completes that line via the Tasks plugin instead,
//           and the note itself stays open (done: false)
//         * "scheduled"/"due"/"start" are kept in sync with the open line's ⏳ / 📅 / 🛫
//  4.   buttons in bases: → sets a property, ↑/↓ reorder (order 1…N)
//  5.   quick add: a ```quick-add``` block shows project dropdown + input
//
// Everything is registered through the plugin, so disabling it removes it all.
// To apply a change to this file: disable and enable the plugin.

const { Plugin, Notice, Menu } = require("obsidian");

const TASK_TEMPLATE = "_Meta/Templates/Insert/Task.md";
const LAST_PROJECT = "quick-add-last-project";

// Menus for property columns in bases (&menu=<key>): allowed values per property
const MENUS = {
	when: ["today", "this-week", "later"],
};

const today = () => window.moment().format("YYYY-MM-DD");
const isTask = fm => fm?.type === "task";

// First open task line containing 🔁 -> { index, text } or null
const findRecurringLine = (content, cache) => {
	const lines = content.split("\n");
	for (const item of cache.listItems ?? []) {
		if (item.task !== " ") continue;
		const index = item.position.start.line;
		if (lines[index]?.includes("🔁")) return { index, text: lines[index] };
	}
	return null;
};
const dateAfter = (text, emoji) =>
	text.match(new RegExp(`${emoji}\\s*(\\d{4}-\\d{2}-\\d{2})`))?.[1] ?? null;
const asDate = v => (v ? String(v).slice(0, 10) : null);

module.exports = class NikTasks extends Plugin {
	onload() {
		const app = this.app;
		const lastDone = new Map();       // path -> last seen "done" value (in memory only)

		// 1. Snapshot: remember the current done state of every task note
		app.workspace.onLayoutReady(() => {
			for (const file of app.vault.getMarkdownFiles()) {
				const fm = app.metadataCache.getFileCache(file)?.frontmatter;
				if (isTask(fm)) lastDone.set(file.path, fm.done === true);
			}
		});

		// 2. Keep the snapshot correct when a task note is renamed or moved
		this.registerEvent(app.vault.on("rename", (file, oldPath) => {
			if (lastDone.has(oldPath)) {
				lastDone.set(file.path, lastDone.get(oldPath));
				lastDone.delete(oldPath);
			}
		}));

		// 3. React to changes
		this.registerEvent(app.metadataCache.on("changed", async (file, data, cache) => {
			const fm = cache?.frontmatter;
			if (!isTask(fm)) return;

			const done = fm.done === true;
			const wasDone = lastDone.get(file.path);   // undefined = not seen yet
			lastDone.set(file.path, done);
			const recurring = findRecurringLine(data, cache);

			// 3a. Recurring note ticked: complete the 🔁 line via Tasks, keep note open.
			//     One single write (line + done: false) so sync never sees a half state.
			if (done && wasDone === false && recurring) {
				const tasksApi = app.plugins.plugins["obsidian-tasks-plugin"]?.apiV1;
				if (!tasksApi) {
					new Notice("Nik Tasks: Tasks plugin not available");
					return;
				}
				const toggled = tasksApi.executeToggleTaskDoneCommand(recurring.text, file.path);
				let ok = false;
				await app.vault.process(file, content => {
					const lines = content.split("\n");
					if (lines[recurring.index] !== recurring.text) return content;   // changed meanwhile
					lines.splice(recurring.index, 1, toggled);
					ok = true;
					return lines.join("\n")
						.replace(/^(---\n[\s\S]*?^)done:[ \t]*true[ \t]*$/m, "$1done: false");
				});
				if (!ok) new Notice(`Nik Tasks: "${file.basename}" changed meanwhile, untick and tick again`);
				return;
			}

			// 3b. Normal note ticked: set completed date
			if (done && wasDone === false && !fm.completed) {
				await app.fileManager.processFrontMatter(file, f => { f.completed = today(); });
				return;
			}

			// 3c. Unticked: empty the date, keep the line in place
			if (!done && fm.completed) {
				await app.fileManager.processFrontMatter(file, f => { f.completed = null; });
				return;
			}

			// 3d. Recurring note: mirror the open line's dates into the properties
			if (recurring) {
				const scheduled = dateAfter(recurring.text, "⏳");
				const due = dateAfter(recurring.text, "📅");
				const start = dateAfter(recurring.text, "🛫");
				if (asDate(fm.scheduled) !== scheduled || asDate(fm.due) !== due || asDate(fm.start) !== start) {
					await app.fileManager.processFrontMatter(file, f => {
						f.scheduled = scheduled;
						f.due = due;
						f.start = start;
					});
				}
			}
		}));

		// 4. Buttons in bases: formula links like obsidian://adv-uri?vault=Notes&filepath=…
		//      &frontmatterkey=when&data=later  -> set that property
		//      &move=up | &move=down [&key=<property>]
		//                                       -> swap with the row above/below in that
		//                                          table, then renumber that property
		//                                          (default: order) 1…N
		//      &menu=when                       -> menu with the allowed values (MENUS)
		//    Handled here directly (instant). Other links are left alone.
		const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
		const pathOf = a => new URLSearchParams(a.getAttribute("href").split("?")[1]).get("filepath");

		const moveRow = async (a, file, d, key) => {
			const view = a.closest(".bases-view");
			if (!view) { new Notice("Nik Tasks: base table not found"); return; }
			const paths = [...new Set([...view.querySelectorAll('a[href*="&move=up"]')].map(pathOf))];
			const i = paths.indexOf(file.path), j = i + d;
			if (i < 0 || j < 0 || j >= paths.length) return;          // already at the top/bottom
			[paths[i], paths[j]] = [paths[j], paths[i]];
			for (let k = 0; k < paths.length; k++) {
				const f = app.vault.getAbstractFileByPath(paths[k]);
				if (!f || app.metadataCache.getFileCache(f)?.frontmatter?.[key] === k + 1) continue;
				await app.fileManager.processFrontMatter(f, fm => { fm[key] = k + 1; });
			}
		};

		// Menu with the allowed values; the current one is ticked
		const showMenu = (e, file, key) => {
			const current = app.metadataCache.getFileCache(file)?.frontmatter?.[key];
			const menu = new Menu();
			for (const value of MENUS[key]) {
				menu.addItem(item => item
					.setTitle(value)
					.setChecked(value === current)
					.onClick(() => app.fileManager.processFrontMatter(file, fm => { fm[key] = value; })));
			}
			menu.showAtMouseEvent(e);
		};

		this.registerDomEvent(window, "click", async e => {
			const a = e.target.closest?.("a");
			const href = a?.getAttribute("href") ?? "";
			if (!href.startsWith("obsidian://adv-uri?")) return;
			const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
			const file = app.vault.getAbstractFileByPath(params.get("filepath") ?? "");
			if (!file) return;                                   // unknown file: let Advanced URI try
			const key = params.get("frontmatterkey");
			const move = params.get("move");
			const menu = params.get("menu");
			if (key && params.has("data")) {
				stop(e);
				await app.fileManager.processFrontMatter(file, fm => { fm[key] = params.get("data"); });
			} else if (move === "up" || move === "down") {
				stop(e);
				await moveRow(a, file, move === "up" ? -1 : 1, params.get("key") ?? "order");
			} else if (Object.hasOwn(MENUS, menu ?? "")) {
				stop(e);
				showMenu(e, file, menu);
			}
		}, { capture: true });

		// 5. Quick add: a ```quick-add``` block in a note shows a project dropdown
		//    (remembers the last choice) and an input. Enter creates a task note from
		//    the Task template with when: today and order = highest open order + 1.
		const activeProjects = () => app.vault.getMarkdownFiles()
			.filter(f => f.path.startsWith("Projects/"))
			.filter(f => {
				const fm = app.metadataCache.getFileCache(f)?.frontmatter;
				if (!fm) return false;
				const isProject = [].concat(fm.category ?? []).some(c => String(c).includes("[[Projects]]"));
				const status = fm.status === true ? "on" : String(fm.status ?? "").toLowerCase();
				return isProject && ["on", "ongoing"].includes(status);
			})
			.map(f => ({
				label: `${f.path.split("/")[1]} › ${f.parent.name}`,
				folder: `${f.parent.path}/Tasks`,
				project: `[[${f.basename}]]`,
			}))
			.sort((a, b) => a.label.localeCompare(b.label));

		const nextOrder = () => 1 + Math.max(0, ...app.vault.getMarkdownFiles()
			.map(f => app.metadataCache.getFileCache(f)?.frontmatter)
			.filter(fm => isTask(fm) && (fm.done !== true || asDate(fm.completed) === today()))
			.map(fm => Number(fm.order) || 0));

		const createTodayTask = async (rawName, choice) => {
			const name = rawName.replace(/[\\/:*?"<>|#^\[\]]/g, "").replace(/\s+/g, " ").trim();
			if (!name) return false;
			if (name.toLowerCase() === "task") { new Notice('A task can\'t be named "Task"'); return false; }
			if (!app.vault.getAbstractFileByPath(choice.folder)) await app.vault.createFolder(choice.folder);
			if (app.vault.getAbstractFileByPath(`${choice.folder}/${name}.md`)) {
				new Notice(`Task already exists: ${choice.folder}/${name}`);
				return false;
			}
			const templater = app.plugins.plugins["templater-obsidian"]?.templater;
			const template = app.vault.getAbstractFileByPath(TASK_TEMPLATE);
			if (!templater || !template) { new Notice("Quick add: Templater or Task template not found"); return false; }
			const order = nextOrder();
			const file = await templater.create_new_note_from_template(
				template, app.vault.getAbstractFileByPath(choice.folder), name, false);
			await app.fileManager.processFrontMatter(file, fm => {
				fm.project = choice.project;
				fm.when = "today";
				fm.order = order;
			});
			return true;
		};

		this.registerMarkdownCodeBlockProcessor("quick-add", (source, el) => {
			const projects = activeProjects();
			const row = el.createDiv();
			row.style.cssText = "display:flex;gap:.5em;";

			const select = row.createEl("select", { cls: "dropdown" });
			projects.forEach((p, i) => select.createEl("option", { text: p.label, value: String(i) }));
			const last = projects.findIndex(p => p.folder === app.loadLocalStorage(LAST_PROJECT));
			if (last >= 0) select.value = String(last);
			select.onchange = () => app.saveLocalStorage(LAST_PROJECT, projects[Number(select.value)].folder);

			const input = row.createEl("input", { type: "text", placeholder: "New task for today… ⏎" });
			input.style.flex = "1";
			input.onkeydown = async e => {
				if (e.key !== "Enter" || e.isComposing) return;
				e.preventDefault();
				const choice = projects[Number(select.value)];
				if (!choice) { new Notice("Quick add: no project selected"); return; }
				app.saveLocalStorage(LAST_PROJECT, choice.folder);
				const text = input.value;
				input.value = "";                            // clear at once, ready for the next one
				if (!(await createTodayTask(text, choice))) input.value = text;   // give the text back on error
			};
		});
	}
};
