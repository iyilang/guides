---
slug: tasks-and-groups
title: Tasks and groups
part: concurrency
status: verified
summary: Every task belongs to a group, no task outlives its group, and the compiler decides which tasks may share a core.
---

Concurrency in iyi is structured. You start tasks inside a `group`, and the group's `end` waits for every task it started. No task outlives the block that started it, so when a group ends, its work is done, and an error or a panic inside it has somewhere to go.

Tasks run on Linux (x86-64 and aarch64), macOS on arm64 and Windows on x86-64. They do not run on wasm32 yet. {check}

## A group of tasks

```iyi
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

```console
$ iyi run tasks.iyi
[1, 4, 9, 16]
```

`group do |g| ... end` opens the scope, and `g.spawn { }` starts a task in it. The four squares sleep at the same time, and the line after `end` runs only once all four have finished. Each task's block returns a value, here `0`, which is the task's answer; this group does not use the answers, so the tasks push into `results` instead.

## A group as a value

End a group with `end!` instead and the group becomes an expression: a tuple of what its tasks answered, in the order they were started. If a task panicked, the group's value is `Panicked` instead, and the return type says so:

```iyi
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

```console
$ iyi run both.iyi
{"first", "second"}
```

A panic is an error value like any other here. It cannot escape the group unannounced, and the caller handles it with the same `case` it uses for everything else.

## Where a task runs

There is one verb for starting a task, `spawn`, and four places a task can run. Written plain, the compiler decides:

| You write | Where it runs |
|---|---|
| `g.spawn { }` | On the pool of one worker per core, where the compiler can prove that safe. Otherwise on the spawner's own thread. |
| `g.spawn(unit: :new) { }` | In a unit of its own, which may run on another core. The block may capture only values that are safe to share. |
| `g.spawn(unit: :same) { }` | In the spawner's unit, never at the same instant as the spawner or its other tasks, whatever it captures. |
| `g.spawn(in: u) { }` | In the unit `u`, one task at a time, handed the value `u` owns. |

The rule underneath is the `Share` trait. A task that runs on another core may capture only `Share` values, which are values that are safe on two threads at once. The group above captures `results`, an array the tasks write to, and an `Array` is not `Share`. So the compiler keeps those tasks on the spawner's thread, and `iyi check` tells you it did, and why:

```console
$ iyi check tasks.iyi
/.../tasks.iyi:10:7: note: spawn stays in its spawner's unit (SPEC.md III.4.18): line 11: the block captures `results : Array(Int32)`, which is not Share: Array(Int32)'s field @size is assigned in `append` (SPEC.md III.4.4)
```

That note is the whole story of a data race, found before the program ran. The program is still correct; it just does not use more than one core for that group.

## Work that computes

To spread arithmetic across cores, give each task only what it needs and let it answer, instead of writing into shared state:

```iyi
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

```console
$ iyi check par.iyi
$ iyi run par.iyi
{832040, 2178309}
```

`iyi check` has nothing to say this time: the blocks capture integers, which are `Share`, so both tasks may run on other cores at once.

> [!WARNING]
> Older versions of iyi kept a task on its spawner's thread with `g.spawn(serial: true)`, and the README still shows it. 0.22.0 refuses `serial:` and asks for `g.spawn(unit: :same)` instead, with a message that says so.

## Failure and cancellation

When a task's block returns an error value, the group treats it as a failure: the first failure cancels the task's siblings, and the group reports the task it happened on. A task that is cancelled sees `Cancelled` the next time it waits, on a channel receive for example, and the next chapter shows that in a `case`. {check}

Next, [Channels](#/guides/channels) shows how tasks pass values to each other instead of sharing them.
