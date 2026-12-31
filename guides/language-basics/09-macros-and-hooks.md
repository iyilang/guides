---
title: Macros and hooks
order: 9
summary: A macro writes code while the program compiles, and a hook is a macro the compiler calls when a type is included, extended, inherited or given a method.
spec: []
verified: 0.22.0
---

A macro runs while your program compiles. It takes source code as its arguments and writes source code back, and the compiler type-checks what it wrote as if you had typed it. Inside a macro, `{{ }}` writes a value into the output and `{% %}` runs a statement such as `if` or `for`.

A hook is a macro with a reserved name. You never call it: the compiler does, at the moment the thing it is named after happens. iyi has the same hooks Crystal has, except `method_missing`.

## A first macro

Save this as `fields.iyi` and run `iyi run fields.iyi`:

```iyi run
struct Point
  macro fields(*names)
    {% for name in names %}
      getter {{ name.id }} : Int32 = 0
    {% end %}
  end

  fields x, y
end

puts Point.new.x + Point.new.y
```

```output
0
```

`fields x, y` became two `getter` lines, each of which is itself a macro. A macro argument is a piece of source, not a value: `name` is the node the caller wrote, and `.id` writes it back without quotes or a leading colon.

## Sharing a macro between modules

A macro leaves its module the way a def does: mark it `pub` and import it by name. Put this in `lib/traced.iyi`:

```iyi
module lib/traced

pub macro traced(name, value)
  def {{ name.id }} : String
    puts "called {{ name.id }}"
    {{ value }}
  end
end
```

Then import it:

```iyi run
import lib/traced::{traced}

traced greeting, "hi"

puts greeting
```

```output
called greeting
hi
```

## The hooks

| Hook | Runs when | `@type` inside it |
|---|---|---|
| `macro included` | a type writes `include` for this module | the including type |
| `macro extended` | a type writes `extend` for this module | the extending type |
| `macro inherited` | a class or struct subclasses this one | the new subclass |
| `macro method_added(method)` | an instance method is defined in this type, after the hook | the type |
| `macro finished` | the compiler has read every declaration | the type it is written in |

A hook goes in the module or type that others include, extend or subclass. Hooks take no `pub`, because nobody calls them by name.

## included and extended

`included` adds things to the type that includes a module, and `extended` to the type that extends it.

```iyi run
# One module for each hook.
module Describes
  macro included
    def describe : String
      "a {{ @type }}"
    end
  end
end

module Registry
  macro extended
    def self.kind : String
      "{{ @type }} is a registry"
    end
  end
end

struct Card
  include Describes
end

class Names
  extend Registry
end

puts Card.new.describe
puts Names.kind
```

```output
a Card
Names is a registry
```

A hook can also refuse the type. This is how a module says what it needs from whoever includes it:

```iyi fails
# Persisted needs an id from whoever includes it.
module Persisted
  macro included
    {% unless @type.has_method?("id") %}
      {% raise "#{@type} needs an `id` method before it includes Persisted" %}
    {% end %}
  end
end

struct User
  include Persisted
end
```

```output
Error: User needs an `id` method before it includes Persisted
```

The hook runs where the `include` line is, so it sees only what was declared above it.

## inherited

`inherited` runs for every subclass, including subclasses of subclasses. It is the usual way to keep a registry:

```iyi run
class Shape
  KINDS = [] of String

  macro inherited
    Shape::KINDS << {{ @type.stringify }}

    def kind : String
      {{ @type.stringify.downcase }}
    end
  end
end

class Circle < Shape
end

class Ring < Circle
end

puts Shape::KINDS
puts Ring.new.kind
```

```output
["Circle", "Ring"]
ring
```

## method_added

`method_added` is handed each method as it is defined. It sees the methods written below it in the same type: not the ones above it, not `def self.` methods, and not the methods of a subclass.

```iyi run
class Job
  STEPS = [] of String

  macro method_added(method)
    {% if method.name.starts_with?("step_") %}
      STEPS << {{ method.name.stringify }}
    {% end %}
  end

  def step_fetch
  end

  def helper
  end

  def step_store
  end
end

puts Job::STEPS
```

```output
["step_fetch", "step_store"]
```

## finished

`finished` waits until every declaration in the program has been read, so it can answer questions about all of them, such as which classes subclass a type:

```iyi run
class Command
  macro finished
    def self.all : Array(String)
      {{ @type.all_subclasses.map(&.stringify) }} of String
    end
  end
end

class Build < Command
end

class Run < Command
end

puts Command.all
```

```output
["Build", "Run"]
```

`inherited` cannot do this: it runs as each subclass appears, before the later ones exist.

## A hook that installs a hook

A macro written inside a macro needs its tags kept from the outer one, or the outer one expands them too early. Wrap the inner macro in `{% verbatim do %}`:

```iyi run
# Including Audited installs a second hook.
module Audited
  macro included
    {% verbatim do %}
      macro method_added(method)
        {% puts "#{@type} added #{method.name}" %}
      end
    {% end %}
  end
end

struct Account
  include Audited

  def close
  end
end

puts "built"
```

```output
Account added close
built
```

The first line is from the compiler: `{% puts %}` prints while the program compiles. The program itself prints only `built`.

## derive

A derive is a macro attached to one declaration. It is handed the type's name and fields:

```iyi run
macro labelled(declaration)
  def label : String
    "{{ declaration[:name].id }}({% for field, index in declaration[:fields] %}{% if index > 0 %}, {% end %}{{ field[:name].id }}{% end %})"
  end
end

struct Point
  getter x : Int32
  getter y : Int32
  derive labelled

  def initialize(@x : Int32, @y : Int32)
  end
end

puts Point.new(1, 2).label
```

```output
Point(@x, @y)
```

A derive may read only that declaration and what its field types implement, which is what lets a module's derived code be compiled once. So a derive cannot define a hook, and cannot ask about the whole program. Other macros and hooks can.

## What is different from Crystal

- There is no `method_missing`. A type's methods are what its module declares plus its impls; use `responds_to?` to ask at compile time.
- A trait is implemented, not included, so `macro included` written in a trait never runs.
- Modules are not marked `pub`. From another module, `include` a mixin by its full path, such as `include Lib::Model::Stamped`.

> [!WARNING]
> In 0.22.0, `macro finished` in a module built from a `.iyimod` artifact (`--use-iyimod`) does not run. The other hooks travel with the artifact.
