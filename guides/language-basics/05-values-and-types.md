---
title: Values and types
order: 5
summary: Literals, local inference, nil, and the collections every program uses.
spec: []
verified: 0.22.0
---

Inside a function, iyi infers types the way Crystal does: assign a value, and the variable has that value's type. You write types where a reader needs them, at an exported signature, and anywhere else you want to be explicit.

## Literals

Save this as `types.iyi` to run it with `iyi run types.iyi`:

```iyi run
i = 42                   # Int32
big = 4_000_000_000_i64  # Int64, with a suffix
f = 3.14                 # Float64
b = true                 # Bool
c = 'a'                  # Char
s = "text"               # String

puts typeof(i)
puts typeof(big)
puts 7 // 2
puts 7 / 2
```

```output
Int32
Int64
3
3.5
```

`//` divides integers and stays an integer; `/` gives a `Float64`.

## A variable with an explicit type keeps its type

You can reassign a variable, and an inferred variable can hold a value of a different type. An explicit annotation constrains the type:

```iyi run
year = 2026
year = year + 1
count : Int32 = 10
```

```output
```

## Nil is a value

A value that may be missing has a union type with `Nil`, written with a question mark. The compiler will not let you call a `String` method on a `String?` until you have ruled `nil` out.

```iyi run
name : String? = nil
puts name.nil?    # true
name = "iyi"
puts name.size    # 3
```

```output
true
3
```

## Tuples, arrays and hashes

```iyi run
point = {3, 4}
puts point[0] + point[1]          # 7
puts typeof(point)                # Tuple(Int32, Int32)

words = ["iyi", "is", "good"]
puts words.map { |w| w.upcase }   # ["IYI", "IS", "GOOD"]

ages = {"Ayşe" => 31, "Mehmet" => 28}
puts ages["Ayşe"]                 # 31
puts ages["Nobody"]?.nil?         # true
puts (1..5).sum                   # 15
```

```output
7
Tuple(Int32, Int32)
["IYI", "IS", "GOOD"]
31
true
15
```

`ages["Nobody"]?` returns `nil` for a missing key where `ages["Nobody"]` would stop the program. Reach for the `?` form whenever a key might not be there.

> [!NOTE]
> The prelude is small on purpose. A method enters it when a program in the iyi repository needs one, so you will sometimes find a Crystal method missing. The compiler says so by name, and `iyi doc` lists what a type has.
