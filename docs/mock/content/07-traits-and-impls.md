---
slug: traits-and-impls
title: Traits and impls
part: language-basics
status: verified
summary: Behaviour comes from an impl, and an impl lives with the trait or with the type.
---

iyi has no open classes. You cannot reopen `String`, and you cannot `include` a module into a class. A type gets behaviour from a trait, through an `impl`, and the rule about where an `impl` may live is what keeps a program's meaning in one place.

## A trait and two impls

```iyi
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

```console
$ iyi run traits.iyi
3.14
4.0
```

`abstract def` is a requirement. Leave one out of an `impl` and the compiler refuses the `impl`, naming the method that is missing.

## Generic impls

An `impl` can cover every instance of a generic type. `forall` introduces the type parameter, and it is required:

```iyi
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

Without `forall`, whether `T` named a new parameter or a type already in scope would depend on what the file imports, and a library could change the meaning of your `impl` by exporting a type called `T`.

## Where an impl may live

An `impl` lives in the module that defines the trait or in the module that defines the type. Anywhere else, it is refused:

```console
$ iyi build orphan.iyi
Showing last frame. Use --error-trace for full trace.

In orphan.iyi:5:6

 5 | impl Drawable for Circle
          ^
Error: can't implement Lib::Shape::Drawable for Lib::Shape::Circle in Orphan: an impl must live in the module that defines the trait (Lib::Shape) or the module that defines the type (Lib::Shape). ...
```

This is R-3, the orphan rule. Because every `impl` for a type sits in one of two known places, the compiler can tell whether a type implements a trait without reading the whole program, which is what lets a module be compiled alone.

> [!TIP]
> One method can buy many. The standard library's `Enumerable` is a trait with one requirement, `each`, and around seventy methods built on it, so a collection type that writes `each` gets `map`, `sorted`, `first` and the rest. {check}
