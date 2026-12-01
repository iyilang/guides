---
slug: introduction
title: Introduction
part: getting-started
status: partial
summary: What iyi is, the one rule it is built on, and how these guides are laid out.
---

iyi is a compiled programming language with Crystal's syntax and one rule Crystal does not have: a module is the unit of compilation, and it is compiled against what its dependencies declare, never against their bodies. *iyi* is Turkish for "good".

These guides teach the language by writing programs in it. Each chapter is short, builds on the one before, and ends with a link to the next. If you have written Ruby or Crystal you will recognise most of what you see; the chapters spend their words on what is different.

## What the rule buys

Everything iyi does differently follows from that one rule. The README calls it R-1, and it puts it in one line: a module compiles against what its imports *say*, not against what they *do*.

- **A shorter edit loop.** When you change one function, the twenty-nine modules you did not touch arrive as declarations. The README measures a rebuild after one edit in a 7,207-line project at 0.13 s, against 1.17 s for Crystal and 0.16 s for `go build`. {check}
- **A smaller program.** A plain build links iyi's own prelude and the platform's C library, and nothing else.
- **An interface you can read without the source.** A compiled module is a `.iyimod` file that carries its declarations beside its machine code, so a tool, an editor or a coding agent can read what a module offers without the repository that produced it.

You will meet the rule properly in [Your first program](#/guides/first-program), where you delete a library's source and build against it anyway.

## How the guides are laid out

The guides are a book in six parts. Read the first part in order; after that, read whatever your program needs next.

1. **Getting started** installs the compiler, writes a program and tours the tools.
2. **Language basics** covers values, modules, traits and errors.
3. **Concurrency** covers tasks, groups and channels.
4. **Packages** covers `iyi.mod`, `iyi get` and using a library from GitHub.
5. **Testing** covers `iyi test`, named cases and seeded schedules.
6. **Crystal and other targets** covers building with Crystal's library, and the platforms a program can be built for.

## How the examples are written

iyi has no interactive shell. An interpreter was built during the language's design and then removed, so every example here is a file and a command that builds or runs it:

```console
$ iyi run hello.iyi
Hello, world.
```

Lines that start with `$` are what you type. Everything else is what the compiler or the program printed. Where an output is long, a line of `...` marks what was left out.

> [!NOTE]
> Every chapter says at the top whether its examples were run against iyi 0.22.0. Anything that has not been run yet carries a marker like this one {check}, and the guides will drop it once someone has.

## Where to go when the guides run out

The design of the language, with its measurements and the decisions that were thrown away, lives in `SPEC.md` in the iyi repository. `iyi doc` prints the exported surface of any module or prelude type from the command line, and [iyipacks](https://packs.iyi.dev/) lists the standard library modules and the packages people have published.
