---
slug: tooling
title: Tooling at a glance
part: getting-started
status: partial
summary: The commands you reach for while writing: check, doc, fmt, vet, fix, and the language server.
---

`iyi` is one command with a verb in front. You have met `run`, `build` and `init`. This chapter tours the rest you will use day to day; `iyi help` lists every one.

| Command | What it does |
|---|---|
| `iyi check` | Type-checks without building. Errors are the exit code. |
| `iyi doc` | Prints a module's exported surface, or a prelude type's. |
| `iyi fmt` | Formats files in place. `--check` makes a change the exit code. |
| `iyi vet` | Reports code that is never reached. Findings are the exit code. |
| `iyi fix` | Applies the compiler's did-you-mean edits until the file is clean. |
| `iyi test` | Runs every `*_test.iyi`. See [Writing tests](#/guides/writing-tests). |
| `iyi lsp` | Serves the language to an editor over stdio. |
| `iyi mcp` | Serves the compiler's verbs to a coding agent as MCP tools. |

## Check before you build

`iyi check` stops after type-checking, so it answers "does this compile?" faster than a build. Here is an exported function that leaves its parameter's type out:

```iyi
module untyped

pub def double(n)
  n * 2
end
```

```console
$ iyi check untyped.iyi
Showing last frame. Use --error-trace for full trace.

In untyped.iyi:3:9

 3 | pub def double(n)
             ^-----
Error: `double` is exported and does not say what `n` is

R-2 asks an exported signature for full types, so that a module reading it from a `.iyimod` infers nothing. Nothing here can be recovered from the body, because the body is what stays behind.

Annotate the parameter, or leave the def unexported.
```

`-f json` prints the same errors as data, one object per error with its file, line, column and message, which is what a script or an agent wants.

## Read a module's surface

`iyi doc` prints what a module exports, and nothing else:

```console
$ iyi doc geometry/point.iyi
module geometry/point

pub def distance(a : Point, b : Point) : Float64

pub struct Point
  def initialize(x : Int32, y : Int32)
  def x : Int32
  def y : Int32
end
```

Give it a prelude type's name instead of a file, `iyi doc Channel`, and it prints that type's methods with their comments. When an error says the prelude has no method you expected, this is where to look.

## Formatting and dead code

`iyi fmt` formats in place. In CI, `--check` leaves the files alone and fails when it would have changed one:

```console
$ iyi fmt --check ugly.iyi
formatting './ugly.iyi' produced changes
$ iyi fmt ugly.iyi
Format ./ugly.iyi
```

`iyi vet` reports functions that nothing calls, with their size, and exits non-zero when it finds one:

```console
$ iyi vet dead.iyi
dead.iyi:7:1	Dead#never_called	3 lines
```

## Your editor

`iyi lsp` speaks the Language Server Protocol over stdio, with nothing to configure. In Neovim 0.11 or later: {check}

```lua
vim.filetype.add { extension = { iyi = "iyi" } }
vim.lsp.config("iyi", { cmd = { "iyi", "lsp" }, filetypes = { "iyi" } })
vim.lsp.enable("iyi")
```

Any client works the same way: the command is `iyi lsp` and the file type is `.iyi`. The repository's `editors/` directory carries a VS Code extension and configurations for Helix and Zed. {check}

> [!TIP]
> Diagnostics in the editor come from a real compile of the module you are editing, alone, against its imports' declarations. That is the same rule that makes builds short, and it is why the editor and `iyi check` never disagree.
