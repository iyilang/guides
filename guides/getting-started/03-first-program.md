---
title: Your first program
order: 3
summary: Two modules, an import that names what it uses, and the build that never reads the library's source.
spec: []
verified: 0.22.0
---

In this chapter you write a program in two modules, build it, and then delete one module's source and build again. That last step is the reason iyi exists, so it is worth doing by hand once.

## One file

Make an empty directory and put this in `main.iyi`:

```iyi run
module main

puts "Hello, world."
```

```output
Hello, world.
```

Run the file from its directory:

```console
$ iyi run main.iyi
Hello, world.
```

The `module` line names this file's module. An imported module must match its path without the extension: `app/greeter.iyi` declares `module app/greeter`. The compiler checks that match when the file is imported. In iyi 0.22.0 an entry file can use a different module name or omit the header altogether.

`iyi run` builds the program and runs it. `iyi build` builds it and leaves an executable behind, which is what you ship.

Before you run the next one, predict what it prints.

```iyi predict
module main

x = 2 + 3
puts "x is #{x * 2}"
```

```output
x is 10
```

## A second module

Programs grow by adding modules. Make a directory called `app` and put a greeter in `app/greeter.iyi`:

```iyi fragment
module app/greeter

pub def polite(name : String) : String
  "Hello, #{name}."
end
```

Two things in that file do work. `pub` exports `polite`: without it, nothing outside `app/greeter` can call it. And because `polite` is exported, its parameter and its result are written out in full. An exported signature is complete on its own line, so nobody has to read the body to know what the function takes and returns.

Now change `main.iyi` to use it:

```iyi fragment
module main

import app/greeter::{polite}

puts polite("world")
```

This program needs `app/greeter.iyi` beside it. Run it in the folder that holds `app/`:

```console
$ iyi run main.iyi
Hello, world.
```

The `import` line does two things. It names the module, by its path. And the braces name what this file wants in scope, unqualified. A library cannot add names to your file; only your file can ask for them.

## When you forget to ask

Take the braces off, so the line reads `import app/greeter`, and build again:

```console
$ iyi build main.iyi
Showing last frame. Use --error-trace for full trace.

In main.iyi:5:6

 5 | puts polite("world")
          ^-----
Error: undefined method 'polite' for Main:Module

`polite` is exported by `app/greeter`, and this file has not brought it into scope. Import it by name, `import app/greeter::{polite}`, or call it as `App::Greeter.polite` (SPEC.md R-2b)
```

The compiler names the rule you broke and the line that fixes it. You will see that pattern throughout iyi: an error that comes from one of the language's rules says which rule, and what to write. Either fix works. `App::Greeter.polite` is the qualified name: the module's path with each segment capitalised.

Put the braces back before you go on.

## Delete the library, and build anyway

Build once more, and this time ask the compiler to keep each imported module's artifact in a directory called `mods`:

```console
$ iyi build --emit-iyimod mods -o hello main.iyi
$ ls mods/app
greeter.iyimod
```

`greeter.iyimod` is the compiled module. It holds the declarations a consumer type-checks against and the machine code a consumer links. Now remove the library's source, and build from the artifacts:

```console
$ rm -r app
$ iyi build --use-iyimod mods -o hello main.iyi
$ ./hello
Hello, world.
```

The second build never saw the body of `polite`. It read `mods/app/greeter.iyimod`, checked `main.iyi` against the declaration inside it, and linked the machine code. That is the rule the whole language is built on: a module compiles against what its imports say, not against what they do.

You can read an artifact the way the compiler does:

```console
$ iyi mod dump mods/app/greeter.iyimod
module        app/greeter
...
compiler      0.22.0
...
imports       (none)
library       iyi's prelude
...
exports
  def polite(name : String) : String
reaches       (nothing unsafe)
...
```

> [!NOTE]
> This is why rebuilds can be short. When only an ordinary function body changes, its consumers still check against the same declarations. Artifact reuse lets the build avoid recompiling those consumers.

## Did the change reach anybody?

Restore `app/greeter.iyi`, keep a copy of its artifact as `before.iyimod`, and change only the body, so that it says `"Hello there, #{name}."`. Rebuild with `--emit-iyimod`, then compare the two artifacts:

```console
$ iyi mod diff before.iyimod mods/app/greeter.iyimod
module          app/greeter
interface       unchanged  what a consumer type-checks against
implementation  unchanged  the bodies a consumer compiles: macros, generics, the initialiser
source          changed    the file
dependencies    unchanged  what this module was compiled against

Consumers do not have to be rebuilt: what they compile against is the same.
```

Now change the signature instead, giving `polite` a second parameter, `formal : Bool = false`, and compare again:

```console
$ iyi mod diff before.iyimod mods/app/greeter.iyimod
module          app/greeter
interface       changed    what a consumer type-checks against
implementation  unchanged  the bodies a consumer compiles: macros, generics, the initialiser
source          changed    the file
dependencies    unchanged  what this module was compiled against

  gone   def polite(name : String) : String
  new    def polite(name : String, formal : Bool = false) : String

Consumers have to be rebuilt: what they compile against moved.
```

That one question, "did this change reach anybody?", is what the build answers on every edit, and what `iyi mod diff` answers for you.

## A challenge

Here is a program with its body left to you. Make `double` return twice its argument, so that the program prints the result. The check runs your version and compares what it prints with the expected output.

```iyi challenge solution=double-the-number
module main

def double(n : Int32) : Int32
  # Return twice the number.
  0
end

puts double(21)
```

```expect
42
```

## Making it a project

Two loose files are fine for an experiment. A program you will keep, share or give dependencies to wants an `iyi.mod`. In an empty directory, `iyi init` writes one and the root module in that directory:

```console
$ iyi init hello
wrote iyi.mod
wrote hello.iyi

iyi run hello.iyi    # builds and runs it
$ iyi run hello.iyi
hello from hello
```

`iyi.mod` names the project's module, the path other projects will import it by. Pass a full path such as `example.com/you/hello` when you mean to publish it. `iyi init` never writes over a file that is already there.

> [!WARNING]
> In a project made with `iyi init hello`, put the `app/greeter.iyi` above beside `hello.iyi` and call `polite` after `import app/greeter`. In 0.22.0 the missing-import diagnostic suggests `import hello/app/greeter::{polite}`, but that import fails with `can't find module 'hello/app/greeter'`. Use `import app/greeter::{polite}` instead.

Next, [Tooling at a glance](04-tooling.md) shows the other commands you will reach for while you write.
