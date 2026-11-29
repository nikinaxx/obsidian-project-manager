// Nik Tasks: automation for task notes (type: task).
//  1-3. "done" ticked (false -> true): sets "completed"; unticked: empties it
//       recurring notes (one open Tasks line with 🔁 in the body):
//         * ticking "done" completes that line via the Tasks plugin instead,
//           and the note itself stays open (done: false)
//         * "scheduled"/"due"/"start" are kept in sync with the open line's ⏳ / 📅 / 🛫
//  4.   buttons in bases: → sets a property, ↑/↓ swap rows (keeping their numbers), when menu
//  5.   command "New task": window with name, project, when, dates, tags, person
//  6.   settings tab: paths, categories, lists and property names (saved in data.json)
//  7.   order rules:
//         order-today   only tasks in Today (when: today, open or done today, started,
//                       not waiting/assigned). Coming in -> right after the last task done
//                       today; leaving -> cleared; done today -> stays.
//                       Start of day: tasks whose scheduled/due arrived -> when: today.
//         order-project checklist of the whole project (done tasks keep their number).
//                       New task: when today -> right after the last done one, else bottom.
//                       Moved to another project -> bottom. Otherwise only ↑/↓ change it.
//
// Everything is registered through the plugin, so disabling it removes it all.
// To apply a change to this file: disable and enable the plugin.
// Settings apply immediately (they are read each time they are used).

const { Plugin, PluginSettingTab, Notice, Menu, Modal, Setting, getAllTags } = require("obsidian");

// Defaults for the settings tab. Changing the order property names here or in the
// settings does NOT change the bases: Tasks today.base / Project tasks.base must match.
const DEFAULTS = {
	taskTemplate: "_Meta/Templates/Insert/Task.md",
	projectsFolder: "Projects",
	projectCategory: "[[Projects]]",
	activeStatuses: ["on", "ongoing"],
	tasksSubfolder: "Tasks",
	peopleCategory: "[[People]]",
	tags: ["quick", "discuss", "waiting", "assigned"],
	whenValues: ["today", "this-week", "later"],
	defaultWhen: "later",
	orderToday: "order-today",
	orderProject: "order-project",
};

// Kept in code on purpose (the bases and the recurring logic depend on them)
const LINK_PREFIX = "obsidian://adv-uri?";
const LAST_PROJECT = "quick-add-last-project";   // local storage: last chosen project
const LAST_WHEN = "new-task-last-when";          // local storage: last chosen when
const LAST_DAY = "nik-tasks-last-day";           // local storage: last day the start-of-day job ran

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
const hasCategory = (fm, category) =>
	[].concat(fm?.category ?? []).some(c => String(c).includes(category));

// New task window. Calls create(values, open) on Create / Create & open.
class NewTaskModal extends Modal {
	constructor(app, settings, projects, people, create) {
		super(app);
		this.settings = settings;
		this.projects = projects;
		this.people = people;
		this.create = create;
	}

	onOpen() {
		const { contentEl, projects, settings: s } = this;
		this.setTitle("New task");
		this.modalEl.addClass("nik-tasks-new-task");     // styles.css: lines only between groups
		const lastProject = projects.findIndex(p => p.folder === this.app.loadLocalStorage(LAST_PROJECT));
		const lastWhen = this.app.loadLocalStorage(LAST_WHEN);
		const v = {
			name: "",
			project: Math.max(0, lastProject),
			when: s.whenValues.includes(lastWhen) ? lastWhen : s.defaultWhen,
			start: "", scheduled: "", due: "",
			tags: new Set(),
			person: "",
		};

		new Setting(contentEl).setName("Task").addText(t => {
			t.onChange(x => { v.name = x; });
			t.inputEl.style.width = "100%";
			setTimeout(() => t.inputEl.focus(), 0);
		});
		new Setting(contentEl).setName("Project").addDropdown(d => {
			projects.forEach((p, i) => d.addOption(String(i), p.label));
			d.setValue(String(v.project)).onChange(x => { v.project = Number(x); });
		});
		new Setting(contentEl).setName("When").addDropdown(d => {
			s.whenValues.forEach(w => d.addOption(w, w));
			d.setValue(v.when).onChange(x => { v.when = x; });
		});
		for (const key of ["start", "scheduled", "due"]) {
			const row = new Setting(contentEl).setName(key[0].toUpperCase() + key.slice(1)).addText(t => {
				t.inputEl.type = "date";
				t.onChange(x => { v[key] = x; });
			});
			if (key === "start") row.setClass("nik-tasks-group");
		}
		const tagRow = new Setting(contentEl).setName("Tags").setClass("nik-tasks-group");
		for (const tag of s.tags) {
			const b = tagRow.controlEl.createEl("button", { text: tag });
			b.onclick = () => {
				v.tags.has(tag) ? v.tags.delete(tag) : v.tags.add(tag);
				b.toggleClass("mod-cta", v.tags.has(tag));
			};
		}
		new Setting(contentEl).setName("Person").addDropdown(d => {
			d.addOption("", "–");
			this.people.forEach(p => d.addOption(p, p));
			d.onChange(x => { v.person = x; });
		});

		const submit = async open => {
			if (this.busy) return;
			this.busy = true;
			const ok = await this.create(v, open);   // false = error, the window stays open
			this.busy = false;
			if (ok) this.close();
		};
		new Setting(contentEl)
			.setClass("nik-tasks-group")
			.addButton(b => b.setButtonText("Create").onClick(() => submit(false)))
			.addButton(b => b.setButtonText("Create & open").setCta().onClick(() => submit(true)));
		this.scope.register([], "Enter", () => { submit(false); return false; });
		this.scope.register(["Mod"], "Enter", () => { submit(true); return false; });
	}

	onClose() { this.contentEl.empty(); }
}

// 6. Settings tab. Empty fields fall back to the default.
class NikTasksSettingTab extends PluginSettingTab {
	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display() {
		const { containerEl } = this;
		const s = this.plugin.settings;
		const save = () => this.plugin.saveData(s);
		containerEl.empty();

		const text = (key, name, desc) => new Setting(containerEl).setName(name).setDesc(desc)
			.addText(t => t.setPlaceholder(DEFAULTS[key]).setValue(s[key]).onChange(async x => {
				s[key] = x.trim() || DEFAULTS[key];
				await save();
			}));
		const list = (key, name, desc) => new Setting(containerEl).setName(name).setDesc(desc)
			.addText(t => t.setPlaceholder(DEFAULTS[key].join(", ")).setValue(s[key].join(", ")).onChange(async x => {
				const values = x.split(",").map(y => y.trim()).filter(Boolean);
				s[key] = values.length ? values : [...DEFAULTS[key]];
				await save();
			}));

		new Setting(containerEl).setName("New task").setHeading();
		text("taskTemplate", "Task template", "Path of the template new task notes are created from (via Templater).");
		list("tags", "Tags", "Tag buttons in the New task window, comma-separated.");
		list("whenValues", "When values", "Values in the New task window and the when menu in bases, comma-separated.");
		text("defaultWhen", "Default when", "Used until a value has been chosen once.");

		new Setting(containerEl).setName("Projects and people").setHeading();
		text("projectsFolder", "Projects folder", "Top folder; the next folder level is the workspace (Private, Strips…).");
		text("projectCategory", "Project category", "A note is a project if its category contains this.");
		list("activeStatuses", "Active statuses", "Projects with these statuses appear in the New task window, comma-separated.");
		text("tasksSubfolder", "Tasks subfolder", "Task notes go into this folder next to the project note.");
		text("peopleCategory", "People category", "A note is a person if its category contains this.");

		new Setting(containerEl).setName("Order properties").setHeading();
		new Setting(containerEl).setDesc("If you rename these, change the bases too (Tasks today.base, Project tasks.base) and rename the property in the task notes.");
		text("orderToday", "Today order", "Written by ↑/↓ in Today and set for new tasks.");
		text("orderProject", "Project order", "Written by ↑/↓ in project views and set for new tasks.");
	}
}

module.exports = class NikTasks extends Plugin {
	async onload() {
		const app = this.app;
		this.settings = Object.assign(structuredClone(DEFAULTS), await this.loadData());
		const s = this.settings;          // edited in place by the settings tab
		this.addSettingTab(new NikTasksSettingTab(app, this));
		const lastDone = new Map();       // path -> last seen "done" value (in memory only)

		// Shared helpers
		const fmOf = f => app.metadataCache.getFileCache(f)?.frontmatter;
		const taskFiles = () => app.vault.getMarkdownFiles().filter(f => isTask(fmOf(f)));
		const setProp = (f, key, value) => app.fileManager.processFrontMatter(f, fm => { fm[key] = value; });
		const isNum = n => typeof n === "number" && Number.isFinite(n);
		const sleep = ms => new Promise(r => window.setTimeout(r, ms));

		// In Today = the rows of Tasks today.base. Keep both in sync:
		//   when: today, open or done today, started, not tagged waiting/assigned
		const isInToday = f => {
			const cache = app.metadataCache.getFileCache(f);
			const fm = cache?.frontmatter;
			if (!isTask(fm) || fm.when !== "today") return false;
			if (fm.done === true && asDate(fm.completed) !== today()) return false;
			const start = asDate(fm.start);
			if (start && start > today()) return false;
			const tags = (getAllTags(cache) ?? []).map(t => t.toLowerCase());
			return !tags.includes("#waiting") && !tags.includes("#assigned");
		};
		const todayMembers = () => taskFiles().filter(isInToday);
		const projectMembers = folder => taskFiles().filter(f => f.path.startsWith(folder + "/"));

		// Make room for `count` new entries right after the last done member (the highest
		// number among done members; none done -> the top). Members from that spot down
		// move by `count`, but only if the spot is taken. Returns the first new number.
		const makeRoomAfterDone = async (members, key, count = 1) => {
			const numbered = members.map(f => ({ f, fm: fmOf(f) })).filter(x => isNum(x.fm?.[key]));
			const pos = 1 + Math.max(0, ...numbered.filter(x => x.fm.done === true).map(x => x.fm[key]));
			const below = numbered.filter(x => x.fm[key] >= pos);
			if (below.some(x => x.fm[key] < pos + count)) {
				for (const x of below) {
					await app.fileManager.processFrontMatter(x.f, fm => { if (isNum(fm[key])) fm[key] += count; });
				}
			}
			return pos;
		};
		const bottom = (members, key) => 1 + Math.max(0, ...members.map(f => fmOf(f)?.[key]).filter(isNum));

		// order-today follows "in Today": newcomers get a number right after the last
		// task done today, tasks that left get it cleared.
		let batching = false;             // start-of-day job running: single-file updates wait
		const hasOrderToday = f => {
			const n = fmOf(f)?.[s.orderToday];
			return n !== null && n !== undefined && n !== "";
		};
		const reconcileOne = async f => {
			if (batching) return;
			const inside = isInToday(f);
			if (inside && !isNum(fmOf(f)?.[s.orderToday])) {
				const pos = await makeRoomAfterDone(todayMembers().filter(x => x !== f), s.orderToday);
				await setProp(f, s.orderToday, pos);
			} else if (!inside && hasOrderToday(f)) {
				await setProp(f, s.orderToday, null);
			}
		};
		const reconcileAll = async () => {
			const files = taskFiles();
			for (const f of files.filter(f => !isInToday(f) && hasOrderToday(f))) await setProp(f, s.orderToday, null);
			const inside = files.filter(isInToday);
			const newcomers = inside.filter(f => !isNum(fmOf(f)?.[s.orderToday]))
				.sort((a, b) => a.basename.localeCompare(b.basename));
			if (!newcomers.length) return;
			const pos = await makeRoomAfterDone(inside.filter(f => !newcomers.includes(f)), s.orderToday, newcomers.length);
			for (let k = 0; k < newcomers.length; k++) await setProp(newcomers[k], s.orderToday, pos + k);
		};

		// Start of day: on startup and every 5 minutes (only acts when the date changed)
		//  - open tasks whose scheduled/due date arrived since the last processed day -> when: today
		//    (only dates after that day, so a task you kicked out is not pulled back)
		//  - then order-today is reconciled for all tasks (done yesterday -> cleared)
		let dayJobRunning = false;
		const dayJob = async force => {
			const t = today();
			const last = app.loadLocalStorage(LAST_DAY);
			if ((last === t && !force) || dayJobRunning) return;
			dayJobRunning = batching = true;
			try {
				if (last !== t) {
					const from = last ?? window.moment().subtract(1, "day").format("YYYY-MM-DD");
					const arrived = taskFiles().filter(f => {
						const fm = fmOf(f);
						if (fm.done === true || fm.when === "today") return false;
						return [asDate(fm.scheduled), asDate(fm.due)].some(d => d && d > from && d <= t);
					});
					for (const f of arrived) await setProp(f, "when", "today");
					const end = Date.now() + 5000;      // wait until the cache shows the change
					while (arrived.some(f => fmOf(f)?.when !== "today") && Date.now() < end) await sleep(100);
					app.saveLocalStorage(LAST_DAY, t);
				}
				await reconcileAll();
			} finally {
				dayJobRunning = batching = false;
			}
		};
		this.registerInterval(window.setInterval(() => dayJob(false), 5 * 60 * 1000));

		// 1. Snapshot: remember the current done state of every task note,
		//    then run the start-of-day job once the metadata cache has loaded
		app.workspace.onLayoutReady(() => {
			for (const file of app.vault.getMarkdownFiles()) {
				const fm = fmOf(file);
				if (isTask(fm)) lastDone.set(file.path, fm.done === true);
			}
			window.setTimeout(() => dayJob(true), 3000);
		});

		// 2. Keep the snapshot correct when a task note is renamed or moved.
		//    Moved to another project folder -> bottom of that project's order.
		//    (Folder renamed: the old folder is gone, the order stays as it is.)
		this.registerEvent(app.vault.on("rename", async (file, oldPath) => {
			if (lastDone.has(oldPath)) {
				lastDone.set(file.path, lastDone.get(oldPath));
				lastDone.delete(oldPath);
			}
			const oldFolder = oldPath.slice(0, oldPath.lastIndexOf("/"));
			if (!isTask(fmOf(file)) || file.parent?.path === oldFolder) return;
			if (!app.vault.getAbstractFileByPath(oldFolder)) return;
			const members = projectMembers(file.parent.path).filter(f => f !== file);
			await setProp(file, s.orderProject, bottom(members, s.orderProject));
		}));

		// 3. React to changes
		this.registerEvent(app.metadataCache.on("changed", async (file, data, cache) => {
			const fm = cache?.frontmatter;
			if (!isTask(fm)) return;

			const done = fm.done === true;
			const wasDone = lastDone.get(file.path);   // undefined = not seen yet
			lastDone.set(file.path, done);
			const recurring = findRecurringLine(data, cache);

			// 3a. Recurring note ticked: complete the 🔁 line via Tasks, keep note open,
			//     and send it back to later (the start-of-day job brings it back on its date).
			//     One single write so sync never sees a half state.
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
						.replace(/^(---\n[\s\S]*?^)done:[ \t]*true[ \t]*$/m, "$1done: false")
						.replace(/^(---\n[\s\S]*?^)when:[ \t]*today[ \t]*$/m, "$1when: later");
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

			// 3e. order-today: number when it came into Today, clear when it left
			await reconcileOne(file);
		}));

		// 4. Buttons in bases: formula links like obsidian://adv-uri?vault=Notes&filepath=…
		//      &frontmatterkey=when&data=later  -> set that property
		//      &move=up | &move=down [&key=<property>]
		//                                       -> swap with the row above/below in that
		//                                          table; the visible rows keep the numbers
		//                                          they had (hidden rows are never touched)
		//                                          (default key: the Today order setting)
		//      &menu=when                       -> menu with the when values (settings)
		//    Handled here directly (instant). Other links are left alone.
		const menus = () => ({ when: s.whenValues });
		const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
		const pathOf = a => new URLSearchParams(a.getAttribute("href").split("?")[1]).get("filepath");

		const moveRow = async (a, file, d, key) => {
			const view = a.closest(".bases-view");
			if (!view) { new Notice("Nik Tasks: base table not found"); return; }
			const paths = [...new Set([...view.querySelectorAll('a[href*="&move=up"]')].map(pathOf))];
			const i = paths.indexOf(file.path), j = i + d;
			if (i < 0 || j < 0 || j >= paths.length) return;          // already at the top/bottom
			const files = paths.map(p => app.vault.getAbstractFileByPath(p));
			if (files.some(f => !f)) return;
			// The numbers the visible rows have now, ascending. Rows without a number (or
			// duplicates) get new numbers after the highest anywhere, so no hidden row is hit.
			const nums = [...new Set(files.map(f => fmOf(f)?.[key]).filter(isNum))].sort((x, y) => x - y);
			let next = 1 + Math.max(0, ...taskFiles().map(f => fmOf(f)?.[key]).filter(isNum));
			while (nums.length < files.length) nums.push(next++);
			[files[i], files[j]] = [files[j], files[i]];
			for (let k = 0; k < files.length; k++) {
				if (fmOf(files[k])?.[key] !== nums[k]) await setProp(files[k], key, nums[k]);
			}
		};

		// Menu with the allowed values; the current one is ticked
		const showMenu = (e, file, key, values) => {
			const current = fmOf(file)?.[key];
			const menu = new Menu();
			for (const value of values) {
				menu.addItem(item => item
					.setTitle(value)
					.setChecked(value === current)
					.onClick(() => setProp(file, key, value)));
			}
			menu.showAtMouseEvent(e);
		};

		this.registerDomEvent(window, "click", async e => {
			const a = e.target.closest?.("a");
			const href = a?.getAttribute("href") ?? "";
			if (!href.startsWith(LINK_PREFIX)) return;
			const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
			const file = app.vault.getAbstractFileByPath(params.get("filepath") ?? "");
			if (!file) return;                                   // unknown file: let Advanced URI try
			const key = params.get("frontmatterkey");
			const move = params.get("move");
			const menu = params.get("menu");
			const menuValues = Object.hasOwn(menus(), menu ?? "") ? menus()[menu] : null;
			if (key && params.has("data")) {
				stop(e);
				await setProp(file, key, params.get("data"));
			} else if (move === "up" || move === "down") {
				stop(e);
				await moveRow(a, file, move === "up" ? -1 : 1, params.get("key") ?? s.orderToday);
			} else if (menuValues) {
				stop(e);
				showMenu(e, file, menu, menuValues);
			}
		}, { capture: true });

		// 5. New task: command "New task" opens the window (hotkey in Obsidian settings).
		//    Project and when are remembered. order-project: when today -> right after
		//    the project's last done task, else the bottom. order-today is set by 3e.
		const activeProjects = () => app.vault.getMarkdownFiles()
			.filter(f => f.path.startsWith(s.projectsFolder + "/"))
			.filter(f => {
				const fm = fmOf(f);
				if (!fm) return false;
				const status = fm.status === true ? "on" : String(fm.status ?? "").toLowerCase();
				return hasCategory(fm, s.projectCategory) && s.activeStatuses.includes(status);
			})
			.map(f => ({
				label: `${f.path.slice(s.projectsFolder.length + 1).split("/")[0]} › ${f.parent.name}`,
				folder: `${f.parent.path}/${s.tasksSubfolder}`,
				project: `[[${f.basename}]]`,
			}))
			.sort((a, b) => a.label.localeCompare(b.label));

		const people = () => app.vault.getMarkdownFiles()
			.filter(f => !f.path.startsWith("_Meta/"))       // skip the Person template
			.filter(f => hasCategory(fmOf(f), s.peopleCategory))
			.map(f => f.basename)
			.sort((a, b) => a.localeCompare(b));

		let projects = [];
		const createTask = async (v, open) => {
			const name = v.name.replace(/[\\/:*?"<>|#^\[\]]/g, "").replace(/\s+/g, " ").trim();
			if (!name) { new Notice("New task: name is empty"); return false; }
			if (name.toLowerCase() === "task") { new Notice('A task can\'t be named "Task"'); return false; }
			const choice = projects[v.project];
			if (!choice) { new Notice("New task: no project selected"); return false; }
			if (app.vault.getAbstractFileByPath(`${choice.folder}/${name}.md`)) {
				new Notice(`Task already exists: ${choice.folder}/${name}`);
				return false;
			}
			const templater = app.plugins.plugins["templater-obsidian"]?.templater;
			const template = app.vault.getAbstractFileByPath(s.taskTemplate);
			if (!templater || !template) { new Notice("New task: Templater or Task template not found"); return false; }

			app.saveLocalStorage(LAST_PROJECT, choice.folder);
			app.saveLocalStorage(LAST_WHEN, v.when);
			if (!app.vault.getAbstractFileByPath(choice.folder)) await app.vault.createFolder(choice.folder);
			const members = projectMembers(choice.folder);
			const orderProject = v.when === "today"
				? await makeRoomAfterDone(members, s.orderProject)
				: bottom(members, s.orderProject);
			const file = await templater.create_new_note_from_template(
				template, app.vault.getAbstractFileByPath(choice.folder), name, false);
			await app.fileManager.processFrontMatter(file, fm => {
				fm.project = choice.project;
				fm.when = v.when;
				if (v.start) fm.start = v.start;
				if (v.scheduled) fm.scheduled = v.scheduled;
				if (v.due) fm.due = v.due;
				fm[s.orderProject] = orderProject;
				if (v.tags.size) fm.tags = [...v.tags];
			});
			if (v.person) await app.vault.process(file, c => c.replace(/\s*$/, `\n[[${v.person}]]\n`));

			if (open) {
				await app.workspace.getLeaf(false).openFile(file);
			} else {
				const notice = new Notice(`Created task: ${name} → ${choice.folder} (click to open)`, 6000);
				notice.noticeEl.style.cursor = "pointer";
				notice.noticeEl.addEventListener("click", () => app.workspace.getLeaf(false).openFile(file));
			}
			return true;
		};

		this.addCommand({
			id: "new-task",
			name: "New task",
			callback: () => {
				projects = activeProjects();
				new NewTaskModal(app, s, projects, people(), createTask).open();
			},
		});
	}
};
