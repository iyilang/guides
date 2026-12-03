---
title: Dependencies with iyi get
order: 11
summary: A dependency is one line in iyi.mod, resolved from git tags and pinned in iyi.sum.
spec: [III.7]
verified: 0.22.0
sources: [https://github.com/iyilang/iyi/blob/v0.22.0/SPEC.md]
---

An iyi package has an `iyi.mod`, and a release version is a git tag. There is no central registry yet: `iyi get` fetches straight from the repository, picks versions by minimal version selection, and records hashes for the selected checkouts and the manifests read during resolution.

## Adding one

In a project made with `iyi init`, add the SQLite driver under the short name `sqlite`. This report was recorded on macOS with iyi 0.22.0; the final line is abbreviated:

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

`iyi.sum` recorded a SHA-256 tree hash for each selected checkout and a hash for each manifest the resolver read, so that the next fetch of the same version has to match.

And `iyi get` told you what the change reaches outside the language: which standard library modules that touch the system, which C libraries it links, which C functions it declares. You read that before you commit the change, the way you would read a diff.

## Choosing a version

| You write | What you get |
|---|---|
| `iyi get PATH` | The latest release tag. |
| `iyi get PATH@v1.2.0` | That tag. |
| `iyi get PATH@main` | The commit currently at that branch, recorded as a version. |
| `iyi get PATH@a1b2c3d` | That commit, recorded as a version. |
| `iyi get -u` | Requirements behind their latest release move up to it. `--check` lists which are behind without moving them. |

When two packages require different versions of a third, minimal version selection takes the oldest version that satisfies both, so a build does not change because somebody published something. When there is no release tag, `iyi get PATH` uses the highest prerelease, or the default branch if there are no version tags.

## Keeping iyi.mod honest

- `iyi mod tidy` adds requirements the source imports and removes the ones it no longer does, except a requirement that raises a version another module needs.
- `iyi mod reach` lists everything the whole build reaches outside the language, and a `require ... reaches std/file` line in `iyi.mod` makes that a limit the build enforces. Reach is a source report, not a sandbox.
- `replace example.com/someone/lib => ../lib` builds a dependency from a directory beside the project, for working on two packages at once.

## Publishing your own

A package is published by pushing its repository and a tag. Before you tag, `iyi mod release v1.3.0` compares the exported surface at HEAD with the last release tag it contains and refuses a version number that says less than what changed: removing an export is not a patch release.

> [!TIP]
> [iyipacks](https://packs.iyi.dev/) is a community directory of the standard library's modules and the iyi packages published on GitHub. It is the place to look before writing something yourself.
