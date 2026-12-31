---
slug: channels
title: Channels
part: concurrency
status: verified
summary: Tasks talk by sending values, a closed channel says there will be no more, and every receive is a union you answer.
---

A `Channel(T)` carries values of type `T` from one task to another. `Channel(T).new` is a rendezvous: a send completes when a receive takes it. `Channel(T).new(n)` buffers `n` sends first.

## Workers and a producer

```iyi
jobs = Channel(Int32).new(8)
results = Channel(Int32).new(8)

group do |g|
  # Two workers. Each takes jobs until the channel closes.
  2.times do
    g.spawn do
      loop do
        case jobs.receive
        in Int32         then results.send(it * 10)
        in ChannelClosed then break
        in Cancelled     then break
        end
      end
      0
    end
  end

  # One producer. Closing says there will be no more.
  g.spawn do
    (1..5).each { |n| jobs.send(n) }
    jobs.close
    0
  end

  # Collect five answers.
  total = 0
  5.times do
    case results.receive
    in Int32         then total += it
    in ChannelClosed then break
    in Cancelled     then break
    end
  end
  puts total
end
```

```console
$ iyi run channels.iyi
150
```

## A receive is a union

`jobs.receive` does not return an `Int32`. It returns `Int32 | ChannelClosed | Cancelled`, and the `case` has to answer all three, for the same reason the [Errors are values](#/guides/errors-are-values) chapter gave: a branch you forgot does not compile. A worker that only handled `Int32` would never notice that the producer had finished, or that its group had been cancelled.

## Closing

`close` wakes everyone parked on the channel. Receivers first get whatever was already delivered, then `ChannelClosed`. A sender parked on a closed channel fails, and its value is dropped.

## Across cores

A channel is `Share` when its element type is, so a task started with `unit: :new` may capture a `Channel(Int32)` and send on it from another core. Every operation takes the channel's own lock.

> [!TIP]
> When the order in which values arrive matters to your program, test it under [seeded schedules](#/guides/testing-concurrent-code). An order that holds on your machine is not an order the language promises.
