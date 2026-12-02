---
slug: dependencies
title: Dependencies with iyi get
part: packages
status: partial
summary: A dependency is one line in iyi.mod, resolved from git tags and pinned in iyi.sum.
---

An iyi package is a git repository with an `iyi.mod` at its root, and a version is a git tag. There is no central registry yet: `iyi get` fetches straight from the repository, picks versions by minimal version selection, and records a hash of everything it fetched.

## Adding one

In a project made with `iyi init`, add the SQLite driver under the short name `sqlite`:

```console
$ iyi get github.com/iyilang/sqlite --as sqlite
added github.com/iyilang/sqlite v0.6.0
2 modules selected (1 through another module's requirements); iyi.sum records the 2 fetched
what the change reaches:
  github.com/iyilang/db v0.6.0, new: std/env, std/mutex, std/random, std/time
  github.com/iyilang/sqlite v0.6.0, new: std/env, std/process, std/random, std/time; File; links sqlite3; C LibSQLite3.backup_finish, ...
```

Three things happened. `iyi.mod` gained a line:

```text
# `iyi get example.com/someone/lib` adds a dependency here.
module notes

require github.com/iyilang/sqlite v0.6.0 as sqlite
```

Code reaches the package by that short name, so the line after `iyi get` is the import, in the file that uses it: `import sqlite`.

`iyi.sum` recorded a SHA-256 hash for each fetched package and for each package's own `iyi.mod`, so that the next fetch of the same version has to match byte for byte.

And `iyi get` told you what the change reaches outside the language: which standard library modules that touch the system, which C libraries it links, which C functions it declares. You read that before you commit the change, the way you would read a diff.

## Choosing a version

| You write | What you get |
|---|---|
| `iyi get PATH` | The latest release tag. |
| `iyi get PATH@v1.2.0` | That tag. |
| `iyi get PATH@main` | A branch. |
| `iyi get PATH@a1b2c3d` | A commit. |
| `iyi get -u` | Every requirement moved to its latest release. `--check` lists which are behind without moving them. |

When two packages require different versions of a third, minimal version selection takes the oldest version that satisfies both, so a build does not change because somebody published something.

## Keeping iyi.mod honest

- `iyi mod tidy` adds requirements the source imports and removes the ones it no longer does. {check}
- `iyi mod reach` lists everything the whole build reaches outside the language, and a `require ... reaches std/file` line in `iyi.mod` makes that a limit the build enforces. {check}
- `replace example.com/someone/lib => ../lib` builds a dependency from a directory beside the project, for working on two packages at once. {check}

## Publishing your own

A package is published by pushing a tag. Before you tag, `iyi mod release v1.3.0` compares the exported surface with the last tag and refuses a version number that says less than what changed: removing an export is not a patch release. {check}

> [!TIP]
> [iyipacks](https://packs.iyi.dev/) is a community directory of the standard library's modules and the iyi packages published on GitHub. It is the place to look before writing something yourself.
