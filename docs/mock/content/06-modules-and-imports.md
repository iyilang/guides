---
slug: modules-and-imports
title: Modules and imports
part: language-basics
status: verified
summary: A file is a module, pub decides what leaves it, and the importing file decides which names it wants.
---

Every iyi file is a module, and three rules decide how modules see each other. The rules are short, and the compiler quotes them when you break one, so it pays to know them by name.

| Rule | In one line |
|---|---|
| R-1 | A module is the unit of compilation. It compiles against its imports' declarations, never their bodies. |
| R-2 | A module exports only what it marks `pub`, and every exported signature writes its types in full. |
| R-2b | An import brings names into scope only when the importing file asks for them. |

This chapter builds a small `geometry/point` module and uses it three ways.

## A module with an inside and an outside

Put this in `geometry/point.iyi`:

```iyi
module geometry/point

import std/math::{Math}

pub struct Point
  getter x : Int32
  getter y : Int32

  def initialize(@x : Int32, @y : Int32)
  end
end

pub def distance(a : Point, b : Point) : Float64
  dx = (b.x - a.x).to_f
  dy = (b.y - a.y).to_f
  Math.sqrt(dx * dx + dy * dy)
end

def secret : String
  "kept inside the module"
end
```

`Point` and `distance` are marked `pub`, so they are the module's surface. `secret` is not, so it belongs to the module alone. Notice the first line after the header, too: even `Math` comes from an import. The prelude every file gets is small, and anything beyond it, such as `std/math`, `std/socket` or `std/format`, is a module you import like any other.

`iyi doc` prints exactly the surface:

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

`secret` is not there, and nothing outside the module can call it.

## Importing by name

The usual way to use a module is to name what you want in braces:

```iyi
module main

import geometry/point::{Point, distance}

home = Point.new(0, 0)
work = Point.new(3, 4)
puts distance(home, work)
puts Geometry::Point.distance(home, Point.new(6, 8))
```

```console
$ iyi run main.iyi
5.0
10.0
```

The last line shows the other way in. Once a file imports a module, everything the module exports is reachable through its qualified name, which is the path with each segment capitalised and joined by `::`. Use the braces for the names you call often, and the qualified name where it reads better to say where a thing comes from.

Two more forms are worth knowing:

- `import geometry/point::*` brings in every exported name. The file still asked; it asked for all of them.
- `pub import geometry/point` in a library re-exports the module, so that the library's consumers get it through one import.

## What the importing file did not ask for

Drop the braces and call `distance` bare:

```iyi
module noimport

import geometry/point

puts distance(Geometry::Point::Point.new(0, 0), Geometry::Point::Point.new(3, 4))
```

```console
$ iyi build noimport.iyi
Showing last frame. Use --error-trace for full trace.

In noimport.iyi:5:6

 5 | puts distance(Geometry::Point::Point.new(0, 0), Geometry::Point::Point.new(3, 4))
          ^-------
Error: undefined method 'distance' for Noimport:Module

`distance` is exported by `geometry/point`, and this file has not brought it into scope. Import it by name, `import geometry/point::{distance}`, or call it as `Geometry::Point.distance` (SPEC.md R-2b)
```

This is R-2b. In Crystal, `require` pulls a file's names into your program whether you wanted them or not, and a library can change the meaning of your code by adding a method. In iyi a library cannot put a name into a file that did not ask for it.

Reaching for `Geometry::Point.secret` fails the same way: the compiler says the module does not export it, and points at R-2.

## A complete signature on every export

R-2 has a second half. An exported function writes its parameter and return types in full:

```console
$ iyi check untyped.iyi
...
Error: `double` is exported and does not say what `n` is

R-2 asks an exported signature for full types, so that a module reading it from a `.iyimod` infers nothing. Nothing here can be recovered from the body, because the body is what stays behind.
```

The reason is R-1. A module that imports yours reads your declarations from the compiled artifact, and the bodies are not in it. A type the compiler would have inferred from a body has nowhere to come from, so it has to be on the page. Functions that are not exported keep full local inference.

## Where a module's file lives

A module's path is its file's path, resolved first from the directory of the file being built, then from each directory on `IYI_PATH`. When the compiler cannot find one it says where it looked:

```console
Error: can't find module 'db'. A module's path is its file's path, so this one is `db.iyi`, resolved from the directory of the file being built and then from `IYI_PATH`
```

Packages you add with `iyi get` resolve the same way, under the short name you give them. [Dependencies with iyi get](#/guides/dependencies) covers that.

> [!NOTE]
> Module initialisation, the order in which each module's top-level code runs, is specified in `SPEC.md` III.5, where three of its four rules are built so far. {check}
