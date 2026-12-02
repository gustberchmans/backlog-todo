# backlog-todo

A Claude Code mod that adds a `/todo` command. It opens a pane beside the chat with the current project's to-dos: a progress bar, the open/done counts, and every open item grouped by heading.

It looks for a to-do list in this order:

1. A `backlog.md` (or `BACKLOG.md`, `Backlog.md`, `TODO.md`, `todo.md`) in the working directory or the git root.
   - **Checkbox style:** every `- [ ]` item is open and every `- [x]` item is done, grouped under the nearest `###` heading. Groups under a `## NEXT UP` section come first.
   - **Heading style** (no checkboxes): each `##` section is one item, or each of its `###` sub-headings is. A heading containing `DONE` counts as done.
   - **Sub-tasks:** top-level `- ` bullets under a heading are that heading's tasks, e.g. `- **M1-4 Work screen UI** · L · P1 · todo`. A bullet is done when one of its `·`/`|` fields is `done`, it has ✅/✓, or it is ~~struck through~~. Its title is the leading **bold** part, else the text before the first `·` or ` — `.
   - Sections titled "out of scope", "parking" or "icebox" are skipped.
2. Otherwise, the open GitHub issues of the repository, through the `gh` CLI. They are grouped by a project board's `Priority` field, or by a `p0`–`p3` label.

The pane refreshes every 5 minutes, and each time you run `/todo`.

## Install

At the prompt of a terminal session:

```
/plugin install backlog-todo --marketplace gustberchmans/backlog-todo
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install backlog-todo --marketplace gustberchmans/backlog-todo
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `gustberchmans/backlog-todo`, then Add plugin.

The GitHub issues fallback needs [`gh`](https://cli.github.com/) installed and signed in.
