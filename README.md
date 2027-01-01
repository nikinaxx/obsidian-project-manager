# Project Manager

An Obsidian plugin for managing projects and tasks as one person: one note per task,
a Today list with its own order, project checklists, and buttons inside Bases tables.

It covers the parts of a task system that Obsidian and Bases can't do on their own.
Views, filters and notes stay in your vault as ordinary Bases and Markdown.

## Features

- **New task window** (command *New task*): name, project, when, start, scheduled,
  due, tags and person. Project and when are remembered. Enter creates the task,
  Ctrl/Cmd+Enter creates and opens it.
- **New meeting window** (command *New meeting*): topic, project, date and attendees.
  Creates `<project>/Meetings/<date> <topic>.md` with `project`, `date` and `attendees`.
  Enter creates and opens the note, Ctrl/Cmd+Enter only creates it.
- **New project window** (command *New project*): name and workspace (from the settings).
  Creates `<projects>/<workspace>/<name>/<name>.md` with `workspace`.
  Enter creates and opens the note, Ctrl/Cmd+Enter only creates it.
- **Open commands** (setting *Open files*): one command `Open <name>` per path,
  opens the file in the active tab.
- **Today order** (`order-today`): every task in Today, 1…n; tasks outside Today have
  none. A task that comes into Today goes right after the last task done today; ↑/↓
  moves a task ±1 in Today, from any view.
- **Project order** (`order-project`): every task of a project, 1…n from top to bottom.
  New tasks go to the bottom; ↑/↓ moves a task ±1 in the whole project, from any view.
- **Start of day**: open tasks whose scheduled or due date arrived are moved to today.
- **Completion**: ticking `done` sets `completed`; recurring tasks (a 🔁 line from the
  Tasks plugin) complete that line instead and keep the note open.
- **Buttons in Bases**: ↑/↓ to reorder, a `when` menu, and
  links that set a property. They are formula links that the plugin handles in place.
- **Settings**: template paths, workspaces, folders, categories, tags, when values and
  the names of the order properties.
- **One automation device**: completion, order and start of day run only on the device
  where *Run automation on this device* is on. Turn it on on one device only.

## Requirements

- Obsidian 1.9 or newer (Bases)
- [Templater](https://github.com/SilentVoid13/Templater) for creating task, meeting and project notes from a template
- [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) for recurring tasks (optional)

## Development

Node comes from the Nix flake, loaded by [direnv](https://direnv.net):

```bash
cp .envrc.example .envrc   # set OBSIDIAN_PLUGIN_DIR to your vault's plugin folder
direnv allow               # loads Node from flake.nix and the variable
npm install
npm run dev                # rebuild on every change and copy into the vault
npm run build              # type-check, lint, test and build once
npm test                   # run the tests (Node's built-in test runner)
npm run format             # format the code (dprint)
npm run lint               # check naming and formatting (ESLint, dprint)
```

The build assembles the plugin in `build/` (`main.js`, `manifest.json`, `styles.css`)
and copies it to `OBSIDIAN_PLUGIN_DIR` when that is set.

### Tests

The tests in `test/*.test.ts` run the real code from `src/` against a vault in memory.
Test doubles (mocks, stubs, fakes) live in `test/double/`: `obsidian.ts` stands in for
the `obsidian` package, `app.ts` is the fake vault. `npm test` bundles each test with
esbuild into `build/test/` and runs it with `node --test`.

Without Nix: use Node 24, and set `OBSIDIAN_PLUGIN_DIR` in your environment.

### Code style

Modelled on a C style (clang-format and clang-tidy, Google based):

- **Formatting** (`dprint.json`): 4 spaces, the opening brace of functions and methods on
  the next line, of `if`, loops and classes on the same line, braces always, no single-line
  bodies, line width 120, imports not sorted.
- **Naming** (`eslint.config.mjs`): `snake_case` for variables, functions, methods,
  properties and constants; `PascalCase` for classes, interfaces and types; `UPPER_CASE` for
  enum members. Names Obsidian decides (overridden methods marked `override`, its API,
  object keys passed to it) keep their own case.

After a build, disable and enable the plugin in Obsidian to load the new version.

## License

[MIT](LICENSE)
