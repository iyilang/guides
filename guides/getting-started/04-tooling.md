---
title: Tooling at a glance
order: 4
summary: The commands you reach for while writing: check, doc, fmt, vet, fix, and the language server.
spec: []
verified: 0.22.0
---

`iyi` is one command with a verb in front. You have met `run`, `build` and `init`. This chapter tours the rest you will use day to day; `iyi help` lists every one.

| Command | What it does |
|---|---|
| `iyi check` | Type-checks without building. Errors are the exit code. |
| `iyi doc` | Prints a module's exported surface, or a prelude type's. |
| `iyi fmt` | Formats files in place. `--check` makes a change the exit code. |
| `iyi vet` | Reports code that is never reached. Findings are the exit code. |
| `iyi fix` | Applies the compiler's available did-you-mean edits, stopping if an error has no edit. |
| `iyi test` | Runs every `*_test.iyi`. See [Writing tests](../testing/13-writing-tests.md). |
| `iyi lsp` | Serves the language to an editor over stdio. |
| `iyi mcp` | Serves the compiler's verbs to a coding agent as MCP tools. |

## Check before you build

`iyi check` stops after type-checking, so it answers "does this compile?" without building an executable. Here is an exported function that leaves its parameter's type out. The output is the error headline, an excerpt of the compiler output recorded with iyi 0.22.0:

```iyi fails
module untyped

pub def double(n)
  n * 2
end
```

```output
Error: `double` is exported and does not say what `n` is
```

Save it as `untyped.iyi` and the full diagnostic is:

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

`-f json` prints the errors to standard error as a JSON array of objects with file, line, column and message fields, which is what a script or an agent wants.

## Read a module's surface

`iyi doc` prints what a module exports, and nothing else. For example, save this module as `geometry/point.iyi`. Its `distance` function returns Manhattan distance:

```iyi fragment
module geometry/point

pub struct Point
  def initialize(@x : Int32, @y : Int32)
  end

  def x : Int32
    @x
  end

  def y : Int32
    @y
  end
end

pub def distance(a : Point, b : Point) : Float64
  ((a.x - b.x).abs + (a.y - b.y).abs).to_f64
end
```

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

`iyi fmt` formats in place. In CI, `--check` leaves the files alone and fails when it would have changed one. Save this as `ugly.iyi`:

```iyi run
module ugly

def double(n : Int32) : Int32
n*2
end
puts double(21)
```

```output
42
```

```console
$ iyi fmt --check ugly.iyi
formatting './ugly.iyi' produced changes
$ iyi fmt ugly.iyi
Format ./ugly.iyi
```

`iyi vet` reports functions that nothing can reach, with their size, and exits non-zero when it finds one. Save this as `dead.iyi`:

```iyi run
module dead

def called
  puts "called"
end

def never_called
  puts "unused"
end

called
```

```output
called
```

```console
$ iyi vet dead.iyi
dead.iyi:7:1	Dead#never_called	3 lines
```

## Your editor

`iyi lsp` speaks the Language Server Protocol over stdio. Point an editor at that command. The release's [editor instructions](https://github.com/iyilang/iyi/blob/v0.22.0/editors/README.md) give this configuration for Neovim 0.11 or later:

```lua
vim.filetype.add { extension = { iyi = "iyi" } }
vim.lsp.config("iyi", { cmd = { "iyi", "lsp" }, filetypes = { "iyi" } })
vim.lsp.enable("iyi")
```

The language server's stdio handshake was checked against 0.22.0; this Neovim configuration was not run in an editor for this page. Other clients need the command `iyi lsp` and an association for `.iyi` files. The repository's `editors/` directory carries a VS Code extension and a Helix configuration. Its 0.22.0 instructions say that a Zed extension has not yet been written.

> [!TIP]
> Diagnostics in the editor come from a compile of the module you are editing against its imports' declarations. That is the same rule used by `iyi check`.

Next, [Values and types](../language-basics/05-values-and-types.md) starts the language basics.
