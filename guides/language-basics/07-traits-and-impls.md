---
title: Traits and impls
order: 7
summary: Behaviour comes from an impl, and an impl lives with the trait or with the type.
spec: []
verified: 0.22.0
---

A type gets trait behavior from an `impl`, and the rule about where an `impl` may live is what keeps a program's meaning in one place. An ordinary module can be included in a class, but a trait must be implemented rather than included.

The specification rules out reopening a type across modules. In 0.22.0, however, a module that reopens `::String` can compile, so the compiler does not enforce a blanket ban on reopening classes.

## A trait and two impls

Save this as `traits.iyi` to run it with `iyi run traits.iyi`:

```iyi run
trait Shape
  abstract def area : Float64
end

struct Circle
  def initialize(@radius : Float64)
  end
end

struct Square
  def initialize(@side : Float64)
  end
end

impl Shape for Circle
  def area : Float64
    3.14159 * @radius * @radius
  end
end

impl Shape for Square
  def area : Float64
    @side * @side
  end
end

puts Circle.new(1.0).area.round(2)
puts Square.new(2.0).area
```

```output
3.14
4.0
```

`abstract def` is a requirement. Leave one out of an `impl` and the compiler refuses the `impl`, naming the method that is missing.

## Generic impls

An `impl` can cover every instance of a generic type. `forall` introduces the type parameter, and it is required:

```iyi run
pub trait Show
  abstract def show : String
end

pub struct Box(T)
  getter value : T

  def initialize(@value : T)
  end
end

impl Show for Box(T) forall T
  def show : String
    "Box(#{value})"
  end
end

puts Box.new(41).show    # Box(41)
puts Box.new("hi").show  # Box(hi)
```

```output
Box(41)
Box(hi)
```

Without `forall`, whether `T` named a new parameter or a type already in scope would depend on what the file imports, and a library could change the meaning of your `impl` by exporting a type called `T`.

## Where an impl may live

An `impl` lives in the module that defines the trait or in the module that defines the type. Anywhere else, it is refused. For example, put the trait and type in `lib/shape.iyi`:

```iyi fragment
module lib/shape

pub trait Drawable
  abstract def draw : String
end

pub struct Circle
end
```

Then put the `impl` in `orphan.iyi`:

```iyi fragment
module orphan

import lib/shape::{Drawable, Circle}

impl Drawable for Circle
  def draw : String
    "circle"
  end
end
```

The diagnostic starts with the following excerpt:

```console
$ iyi build orphan.iyi
Showing last frame. Use --error-trace for full trace.

In orphan.iyi:5:6

 5 | impl Drawable for Circle
          ^
Error: can't implement Lib::Shape::Drawable for Lib::Shape::Circle in Orphan: an impl must live in the module that defines the trait (Lib::Shape) or the module that defines the type (Lib::Shape).
```

This is R-3, the orphan rule. Because every `impl` for a type sits in one of two known places, the compiler can tell whether a type implements a trait without reading the whole program, which is what lets a module be compiled alone.

> [!TIP]
> One method can buy many. Import `Enumerable` from `std/enumerable` and implement its `Elem` associated type and `each` method. It provides around seventy method names, including `map`, `sorted` and `first`; some methods, including `sorted`, require a suitable element type.
