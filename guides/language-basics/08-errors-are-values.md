---
title: Errors are values
order: 8
summary: A function that can fail says so in its return type, and the compiler makes every caller answer.
spec: []
verified: 0.22.0
---

iyi has no exception hierarchy and no `Result` wrapper. A function that can fail returns a union, and one member of the union is an error. What makes a type an error is that it implements the `Error` trait.

## An error type

```iyi fragment
struct NotFound
  def initialize(@key : String)
  end

  def key : String
    @key
  end
end

impl Error for NotFound
  def message : String
    "no such key: #{key}"
  end
end

STORE = {"name" => "iyi", "year" => "2026"}

def fetch(key : String) : String | NotFound
  STORE[key]? || NotFound.new(key)
end
```

`fetch` returns a `String` or a `NotFound`, and its signature says so. A caller cannot treat the answer as a `String` until it has dealt with the other possibility.

## Four ways to answer

**Handle it with `case`.** Each branch narrows the value, and `it` is the value in that branch's type:

```iyi fragment
case fetch("missing")
in String   then puts it
in NotFound then puts it.message
end
```

**Propagate it with `!`.** A good value continues; an error returns from the current function on the spot. The function has to say it can return that error:

```iyi fragment
def year_plus_one : Int32 | NotFound
  text = fetch("year")!
  text.to_i + 1
end
```

**Fall back with `.or`**, which gives a default in place of the error: `fetch("missing").or("default")`.

**Insist with `.or_panic`**, which stops the program if the error is there: `fetch("name").or_panic`. Use it where an error would be a bug, not a condition.

All four, in one run. Save this as `errors.iyi` and run `iyi run errors.iyi`:

```iyi run
struct NotFound
  def initialize(@key : String)
  end

  def key : String
    @key
  end
end

impl Error for NotFound
  def message : String
    "no such key: #{key}"
  end
end

STORE = {"name" => "iyi", "year" => "2026"}

def fetch(key : String) : String | NotFound
  STORE[key]? || NotFound.new(key)
end

def year_plus_one : Int32 | NotFound
  text = fetch("year")!
  text.to_i + 1
end

puts year_plus_one.or_panic
case fetch("missing")
in String   then puts it
in NotFound then puts it.message
end
puts fetch("missing").or("default")
puts fetch("name").or_panic
```

```output
2027
no such key: missing
default
iyi
```

## The compiler keeps count

A `case` over a union has to cover every member. Leave the `NotFound` branch out and the program does not build. Put the `NotFound` and `fetch` definitions above into `errs.iyi`, followed by this case:

```iyi fragment
case fetch("name")
in String then puts it
end
```

```console
$ iyi build errs.iyi
Showing last frame. Use --error-trace for full trace.

In errs.iyi:22:1

 22 | case fetch("name")
      ^
Error: case is not exhaustive.

Missing types:
 - NotFound
```

The same holds for `!`. Write `fetch(key)!` inside a function whose return type has no error member, and the compiler refuses it and tells you to add the error to the return type or handle it there.

That is what makes the design hold up as a program grows. Add a new error to a function's return type and every caller that does not handle it stops compiling, at the line that has to change.
