---
title: Tasks and groups
order: 9
summary: Every task belongs to a group, no task outlives its group, and the compiler decides which tasks may share a core.
spec: [III.4.1, III.4.2, III.4.3, III.4.4, III.4.9, III.4.12, III.4.13, III.4.16, III.4.18]
verified: 0.22.0
sources: [https://github.com/iyilang/iyi/blob/v0.22.0/SPEC.md, https://github.com/iyilang/iyi/blob/v0.22.0/README.md, https://github.com/iyilang/iyi/blob/v0.22.0/src/iyi/concurrency.iyi]
---

Concurrency in iyi is structured. You start tasks inside a `group`, and the group's `end` waits for every task it started. No task outlives the block that started it, so when a group ends, its work is done, and an error or a panic inside it has somewhere to go.

Tasks run on Linux (x86-64 and aarch64), macOS on arm64 and Windows on x86-64. They do not run on wasm32 yet.

## A group of tasks

Save this as `tasks.iyi` and run `iyi run tasks.iyi`:

```iyi run
def slow_square(n : Int32) : Int32
  sleep 10   # milliseconds
  n * n
end

results = [] of Int32

group do |g|
  (1..4).each do |n|
    g.spawn do
      results << slow_square(n)
      0
    end
  end
end

puts results.sorted
```

```output
[1, 4, 9, 16]
```

`group do |g| ... end` opens the scope, and `g.spawn { }` starts a task in it. The four sleeps can overlap, and the line after `end` runs only once all four have finished. Each task's block returns a value, here `0`, which is the task's answer; this group does not use the answers, so the tasks push into `results` instead. Their completion order can vary; `sorted` makes the printed order independent of it.

## A group as a value

For a group whose block ends with direct `g.spawn` calls, `end!` makes the group an expression: a tuple of the non-discarded tasks' answers, in the order their `spawn` calls appear. If a task panicked, the group's value is `Panicked` instead, and the return type says so. Tasks spawned inside a loop or another nested block use the general group form; read those answers through their task handles.

Save this as `both.iyi` and run `iyi run both.iyi`:

```iyi run
def both : Tuple(String, String) | Panicked
  group do |g|
    a = g.spawn { "first" }
    b = g.spawn { "second" }
  end!
end

case both
in Tuple(String, String) then puts it
in Panicked              then puts "a task panicked"
end
```

```output
{"first", "second"}
```

A panic is an error value like any other here. It cannot escape the `end!` group unannounced, and the caller handles it with the same `case` it uses for everything else. On a normal join, a group without `!` re-raises a task's panic if nobody has read it through the task's handle.

## Where a task runs

There is one verb for starting a task, `spawn`, and four places a task can run. Written plain, the compiler decides:

| You write | Where it runs |
|---|---|
| `g.spawn { }` | In a unit of its own on the worker pool, where the compiler can prove that safe. Otherwise in the spawner's own unit. |
| `g.spawn(unit: :new) { }` | In a unit of its own, which may run on another core. The block may capture only values that are safe to share. |
| `g.spawn(unit: :same) { }` | In the spawner's unit, never at the same instant as the spawner or its other tasks, whatever it captures. |
| `g.spawn(in: u) { |value| ... }` | In the unit `u`, one task at a time, handed the value `u` owns. |

A unit's tasks can interleave where one parks, and a pool unit's tasks may resume on different workers. A unit is not necessarily one thread.

The rule underneath is the `Share` trait. A task that runs on another core may capture only `Share` values, which are values that are safe on two threads at once. The group above captures `results`, an array the tasks write to, and an `Array` is not `Share`. So the compiler keeps those tasks in the spawner's unit, and `iyi check` tells you it did, and why. The absolute path below is from a macOS run; yours depends on where you saved the file:

```console
$ iyi check tasks.iyi
/var/folders/cx/smp6389s35gds6b_bfywv_8h0000gn/T/iyi-guides-concurrency.7cFy41QY/tasks.iyi:10:7: note: spawn stays in its spawner's unit (SPEC.md III.4.18): line 11: the block captures `results : Array(Int32)`, which is not Share: Array(Int32)'s field @size is assigned in `append` (SPEC.md III.4.4)
```

That note identifies a data race the unit placement avoids, before the program ran. The program is still correct; it just does not use more than one core for that group.

## Work that computes

To spread arithmetic across cores, give each task only what it needs and let it answer, instead of writing into shared state. Save this as `par.iyi` and run `iyi run par.iyi`:

```iyi run
def fib(n : Int32) : Int64
  n < 2 ? n.to_i64 : fib(n - 1) + fib(n - 2)
end

def both : Tuple(Int64, Int64) | Panicked
  group do |g|
    a = g.spawn(unit: :new) { fib(30) }
    b = g.spawn(unit: :new) { fib(32) }
  end!
end

case both
in Tuple(Int64, Int64) then puts it
in Panicked            then puts "a task panicked"
end
```

```output
{832040, 2178309}
```

`iyi check par.iyi` has nothing to say this time: the blocks call `fib` with integer literals and capture no shared array, so both tasks may run on other cores at once.

> [!WARNING]
> The 0.22.0 README still shows `g.spawn(serial: true)`. The 0.22.0 compiler refuses `serial:` and asks for `g.spawn(unit: :same)` instead, with a message that says so.

## Failure and cancellation

When a task's block returns an error value, the group's default policy cancels its siblings. An `end!` group returns the first failure, rather than an error caused by a sibling's cancellation. A cancelled task can see `Cancelled` when it next waits, on a channel receive for example; a value already handed to a parked receiver is still returned. The next chapter shows cancellation in a `case`.

Next, [Channels](10-channels.md) shows how tasks pass values to each other instead of sharing them.
