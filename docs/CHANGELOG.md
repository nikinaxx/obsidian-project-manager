# Changelog

All notable changes to this plugin. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Setting *Open files*: one `Open <name>` command per path, opens in the active tab.

## [0.6.0] - 2026-12-08

### Added
- Setting *Run automation on this device* (per device, off by default). Completion,
  order and start of day run only where it is on.

### Changed
- Project order: every task of a project is numbered 1…n (on ↑/↓ and at start of day).
  New tasks go to the bottom; ↑/↓ moves a task ±1 in the whole project, from any view.
- Today order: always 1…n; ↑/↓ moves a task ±1 in Today, from any view.

### Fixed
- Conflicts with LiveSync when the plugin ran on several devices.
- Duplicate Today numbers: writes run one after another, and start of day numbers
  Today 1…n.
- A tick synced from another device gets the day the note was modified as `completed`.

## [0.5.1] - 2026-11-30

### Changed
- Today shows every task completed today, whatever its *when*, tags or start.

## [0.5.0] - 2026-11-30

### Added
- *New project* command: creates `<projects>/<workspace>/<name>/<name>.md` from the
  Project template with `workspace`.
- Settings: *Project template*, *Workspaces*, *Workspace note*.

## [0.4.0] - 2026-11-30

### Added
- *New meeting* command: creates `<project>/Meetings/<date> <topic>.md` from the
  Meeting template with `project`, `date` and `attendees`.
- Settings: *Meeting template*, *Meetings subfolder*.

### Changed
- The New task window forgets the last project once.

## [0.3.3] - 2026-11-29

### Added
- Tests for the order and Today logic (`npm test`, Node's built-in test runner);
  `npm run build` runs them.

## [0.3.2] - 2026-11-29

### Fixed
- ↑/↓: rows without a number get one after the highest in their own project
  (or in Today), not after the highest in the whole vault.

## [0.3.1] - 2026-11-29

### Changed
- Code style: dprint formatting and ESLint naming (`snake_case`); `npm run format`, `npm run lint`.
- Settings keys in `snake_case`; settings from earlier versions reset to defaults.
- TypeScript 6.0 (typescript-eslint does not support 7 yet).

## [0.3.0] - 2026-11-29

### Changed
- Renamed from *Nik Tasks* (`nik-tasks`) to *Project Manager* (`project-manager`).
  The plugin folder, the command (*Project Manager: New task*), CSS classes and
  local storage keys changed with it; the New task window forgets the last project
  and *when* once.
- Rewritten in TypeScript and split into modules under `src/`, built with esbuild.
- **Today order** (`order-today`): only tasks in Today have a number. A task that
  comes into Today (new task, *when* menu, date) goes right after the last task done
  today; a task that leaves gets its number cleared; done tasks keep their place
  for the day.
- **Project order** (`order-project`) is a checklist of the whole project: done
  tasks keep their number. New tasks for today go right after the last done one,
  others to the bottom. A task moved to another project goes to its bottom.
- ↑/↓ swap rows and keep the numbers the visible rows had, so rows hidden by a
  view's filters are never renumbered.
- Ticking a recurring task sends the note back to *later*.

### Added
- **Start of day**: on startup and when the date changes, open tasks whose
  scheduled or due date arrived since the last run are moved to today, and the
  Today order is brought in line.
- New task window: lines only between groups, labels and fields in two columns.
- Development setup: Nix flake with Node, direnv, `npm run dev` / `npm run build`
  copying the built plugin into the vault.
- README and MIT license.

## [0.2.0] - 2026-11-29

### Added
- **New task** command and window: name, project, when, start, scheduled, due,
  tags and person. Project and *when* are remembered. Two buttons: create, and
  create and open.
- Settings tab: template path, folders, categories, tags, *when* values and the
  names of the order properties.
- Project order (`order-project`) with its own ↑/↓ in project views.

### Changed
- `order` renamed to `order-today`.

### Removed
- The `quick-add` code block (replaced by the New task window).

## [0.1.0] - 2026-11-29

### Added
- Ticking `done` sets `completed`; unticking clears it.
- Recurring tasks: ticking a note with an open 🔁 line completes that line via the
  Tasks plugin and keeps the note open; its dates follow the open line.
- Buttons in Bases: links that set a property (→ later), ↑/↓ to reorder, and a
  *when* menu, handled in place instead of through Advanced URI.
- `quick-add` code block: project dropdown and input for new tasks.

[0.3.3]: https://github.com/nikinaxx/obsidian-project-manager/compare/0.3.2...0.3.3
[0.3.2]: https://github.com/nikinaxx/obsidian-project-manager/compare/0.3.1...0.3.2
[0.3.1]: https://github.com/nikinaxx/obsidian-project-manager/compare/0.3.0...0.3.1
[0.3.0]: https://github.com/nikinaxx/obsidian-project-manager/compare/0.2.0...0.3.0
[0.2.0]: https://github.com/nikinaxx/obsidian-project-manager/compare/0.1.0...0.2.0
[0.1.0]: https://github.com/nikinaxx/obsidian-project-manager/releases/tag/0.1.0
