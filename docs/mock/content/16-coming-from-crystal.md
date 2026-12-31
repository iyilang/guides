---
slug: coming-from-crystal
title: Coming from Crystal
part: crystal-and-targets
status: partial
summary: The syntax is Crystal's; what moved is where things may be written, and a build can still use Crystal's library.
---

iyi is its own language, and it is compatible with Crystal. The same compiler builds `.cr` files unchanged, and its own `.iyi` files keep Crystal's syntax, union types, blocks, macros and local inference. What changes is where things may be written.

## What moved

| In Crystal | In iyi | Why |
|---|---|---|
| `require "foo"` pulls a file into the program | `import app/foo` names a module, and its path is its file's path | R-1: a module is a unit with a name, not a place in a concatenation |
| a required file's names are simply there | `import app/foo::{bar}` brings them in, written by the consumer | R-2b: a library cannot take a name in your file |
| reopen any class, anywhere, `String` included | you may not reopen | R-3: what a type is, is settled where it is written |
| `include` or `extend` a module into a class | `trait`, and `impl Trait for Type` in the trait's module or the type's | R-3's orphan rule |
| everything public unless `private` | everything the module's own unless `pub`, and `pub` writes its types | R-2 |
| exceptions | errors as union members, `!` to propagate | [Errors are values](#/guides/errors-are-values) |

## Crystal's library in an iyi program

A `.iyi` file gets iyi's own prelude. Build it with `--crystal` and it gets Crystal's standard library instead, and there `require` means what it means in Crystal. The rules of the language do not change with the library. {check}

```iyi
module site

require "kemal"

get "/" do |env|
  "Hello from an iyi program"
end

Kemal.run
```

```console
$ iyi build --crystal -o site site.iyi
$ ./site &
```

> [!WARNING]
> On macOS, `iyi run --crystal` with the 0.22.0 release archive stops at its first file of Crystal's library: the darwin archive carries 2,074 AppleDouble `._` files beside the real sources, and the compiler reads one as source. Check `--crystal` on Linux, or on the next release, before relying on this chapter's example.

The two libraries do not mix. A `.iyimod` records which library it was built against, and importing across is refused by name, because `String` is a different type in each.

## Shards behind a boundary

`iyi bind` puts every shard under `lib/` behind a boundary, one `.iyimod` each, so that an iyi program `import`s it instead of compiling its source. A required shard's source is compiled into your program; a bound one's object code is linked. {check}

## Moving a project over

`iyi migrate SRC --out DIR --annotate` writes an existing Crystal tree as iyi modules, with the namespace as the path. Expect to add `pub` and to write types on exported signatures afterwards: the compiler will name each one. {check}
