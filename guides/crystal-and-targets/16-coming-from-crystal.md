---
title: Coming from Crystal
order: 16
summary: The syntax is Crystal's; what moved is where things may be written, and a build can still use Crystal's library.
spec: [R-1, R-2, R-3, III.6]
sources: [https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/README.md, https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/INSTALL.md]
---

iyi is its own language, and it is compatible with Crystal. The same compiler builds `.cr` files, and its own `.iyi` files keep Crystal's syntax, union types, blocks, macros and local inference. What changes is where things may be written.

## What moved

| In Crystal | In iyi | Why |
|---|---|---|
| `require "foo"` pulls a file into the program | `import app/foo` names a module, and its path is its file's path | R-1: a module is a unit with a name, not a place in a concatenation |
| a required file's names are simply there | `import app/foo::{bar}` brings them in, written by the consumer | R-2b: a library cannot take a name in your file |
| reopen any class, anywhere, `String` included | R-3 specifies closed types, but 0.22.0 accepts a module reopening `::String` | the specified boundary is not enforced in that case |
| `include` or `extend` a module into a class | `trait`, and `impl Trait for Type` in the trait's module or the type's | R-3's orphan rule; 0.22.0 also accepts ordinary module `include`, but refuses including a trait |
| everything public unless `private` | everything the module's own unless `pub`, and `pub` writes its types | R-2 |
| exceptions | errors as union members, `!` to propagate | [Errors are values](../language-basics/08-errors-are-values.md) |
| `macro method_missing` answers undeclared calls | refused; `included`, `extended`, `inherited`, `method_added` and `finished` work as before | [Macros and hooks](../language-basics/09-macros-and-hooks.md) |

## Crystal's library in an iyi program

A `.iyi` file gets iyi's own prelude. Build it with `--crystal` and it gets Crystal's standard library instead, and there `require` means what it means in Crystal. The rules of the language do not change with the library: for example, an exported method still needs its types.

This Kemal server is the example from the 0.22.0 release README. Save it as `site.iyi`. Without `--crystal`, it fails at `require`; the output below is an excerpt of the 0.22.0 compiler's diagnostic:

```iyi fails
module site

require "kemal"

get "/" do |env|
  "Hello from an iyi program"
end

Kemal.run
```

```output
Error: iyi has no `require`. A module is reached with `import kemal`, and it is a path to a file rather than a library name (SPEC.md R-1). There is no standard library to require: the prelude is what a program gets, and README.md says what is in it. `--crystal` gives a program Crystal's library instead, and there `require` means what it means in Crystal
```

Kemal is a shard, so install it with `shards` before building. For example, put this `shard.yml` beside `site.iyi`:

```yaml
name: site
version: 0.1.0

dependencies:
  kemal:
    github: kemalcr/kemal
    version: 1.12.0
```

```sh
shards install --skip-postinstall --skip-executables
iyi build --crystal -o site site.iyi
./site &
```

The dependencies installed for this guide, but the Kemal build and server were not verified here. The compiler's 0.22.0 README documents the build; the server needs a local listener.

> [!WARNING]
> On macOS, the 0.22.0 release archive contains 2,074 AppleDouble `._` entries, including 1,871 under Crystal's library directory. A `--crystal` build can stop at `crystal/dwarf/._abbrev.cr` with `unexpected NUL byte`. The same release works with those sidecars excluded. After downloading and checking the archive, extract a clean copy into a separate directory:
>
> ```sh
> mkdir -p "$HOME/iyi-0.22.0-clean"
> tar --exclude='*/._*' -xzf iyi-0.22.0-darwin-arm64.tar.gz -C "$HOME/iyi-0.22.0-clean"
> ```
>
> Use `"$HOME/iyi-0.22.0-clean/bin/iyi"` for the `--crystal` build. The archive and the clean extraction were checked on macOS arm64; the warning does not establish whether other archives have the same issue.

The two libraries do not mix. A `.iyimod` records which library it was built against, and importing across is refused by name, because `String` is a different type in each.

## Shards behind a boundary

`iyi bind` puts a project's dependencies under `lib/` behind a boundary, so that an iyi program `import`s them instead of compiling their source. With no project `shard.yml`, it selects the shards under `lib/`; with one, it selects its dependencies and their dependencies, leaving out development dependencies. It writes artifacts by root namespace, normally one `.iyimod` for each shard. A required shard's source is compiled into your program; a bound one's object code is linked. Build the consumer with `--crystal --use-iyimod mods` to read the default `mods/` directory.

## Moving a project over

`iyi migrate SRC --out DIR --annotate` writes an existing Crystal tree as iyi modules, with the namespace as the path. `--annotate` can write types inferred from calls it found in the original programs. Review names other modules need, add `pub`, and supply any missing types on exported signatures; the compiler checks those signatures. The migrator also reports nested modules it leaves unreachable from outside.
