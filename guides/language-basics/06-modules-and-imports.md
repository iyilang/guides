---
title: Modules and imports
order: 6
summary: A file is a module, pub decides what leaves it, and the importing file decides which names it wants.
spec: []
verified: 0.22.0
---

An imported iyi file declares a module whose name matches its path. An entry file can omit a module declaration. Three rules decide how modules see each other. The rules are short, and the compiler quotes them when you break one, so it pays to know them by name.

| Rule | In one line |
|---|---|
| R-1 | A module is the unit of compilation. It checks imports against their declarations; bodies needed for generics, macros and initializers can also travel in artifacts. |
| R-2 | A module exports only what it marks `pub`, and every exported signature writes its types in full. |
| R-2b | An import brings names into scope only when the importing file asks for them. |

This chapter builds a small `geometry/point` module and uses it three ways.

## A module with an inside and an outside

Put this in `geometry/point.iyi`:

```iyi fragment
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

`iyi doc` prints the surface:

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

The usual way to use a module is to name what you want in braces. Put this in `main.iyi` beside the `geometry` directory:

```iyi fragment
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

The last line shows the other way in. Once a file imports a module, everything the module exports is reachable through its qualified name, which is the path with each segment capitalized and joined by `::`. Use the braces for the names you call often, and the qualified name where it reads better to say where a thing comes from.

Two more forms are worth knowing:

- `import geometry/point::*` brings in every exported name. The file still asked; it asked for all of them.
- `pub import geometry/point` in a library re-exports the module, so that the library's consumers get it through one import.

## What the importing file did not ask for

Drop the braces and call `distance` bare. Save this as `noimport.iyi` alongside `geometry/point.iyi`:

```iyi fragment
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

Reaching for `Geometry::Point.secret` also fails: the compiler says the module does not export it, and points at R-2.

## A complete signature on every export

R-2 has a second half. An exported function writes its parameter and return types in full. Put this in `untyped.iyi`:

```iyi fragment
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

The reason is R-1. A module that imports yours reads your declarations from the compiled artifact. Ordinary function bodies stay behind; generic and macro bodies and initializers can also travel in the artifact. An exported signature must stand on its own, rather than relying on inference from the body. Functions that are not exported keep local inference.

## Where a module's file lives

A module's path is its file's path, resolved first from the directory of the file being built, then from each directory on `IYI_PATH`. When the compiler cannot find one it says where it looked. For example, put this in `notfound.iyi` without a `db.iyi` alongside it:

```iyi fragment
module notfound

import db
```

```console
$ iyi check notfound.iyi
Showing last frame. Use --error-trace for full trace.

In notfound.iyi:3:1

 3 | import db
     ^
Error: can't find module 'db'. A module's path is its file's path, so this one is `db.iyi`, resolved from the directory of the file being built and then from `IYI_PATH`
```

Packages you add with `iyi get` resolve the same way, under the short name you give them. [Dependencies with iyi get](../packages/11-dependencies.md) covers that.

> [!NOTE]
> Module initialization, the order in which each module's top-level code runs, is specified in `SPEC.md` III.5. The section marks rules 1, 2 and 4 as built; the rest is proposed.
