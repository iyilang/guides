---
title: Channels
order: 10
summary: Tasks talk by sending values, a closed channel says there will be no more, and every receive is a union you answer.
spec: [III.4.2, III.4.4, III.4.6, III.4.13]
verified: 0.22.0
sources: [https://github.com/iyilang/iyi/blob/v0.22.0/SPEC.md, https://github.com/iyilang/iyi/blob/v0.22.0/src/iyi/concurrency.iyi]
---

A `Channel(T)` carries values of type `T` from one task to another. `Channel(T).new` is a rendezvous: a send completes when a receive takes it. `Channel(T).new(n)` buffers `n` sends first.

## Workers and a producer

Save this as `channels.iyi` and run `iyi run channels.iyi`:

```iyi run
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

```output
150
```

## A receive is a union

`jobs.receive` returns `Int32 | ChannelClosed | Cancelled`, and the `case` has to answer all three, for the same reason the [Errors are values](../language-basics/08-errors-are-values.md) chapter gave: a branch you forgot does not compile. A worker that only handled `Int32` would never notice that the producer had finished, or that its group had been cancelled.

## Closing

`close` wakes everyone parked on the channel. Receivers first get whatever was already delivered, then `ChannelClosed`. A sender parked on a closed channel returns `ChannelClosed` if its value was not delivered and its task was not cancelled; the undelivered value is dropped.

## Across cores

A channel is `Share` when its element type is, so a task started with `unit: :new` may capture a `Channel(Int32)` and send on it from another core. Sending, receiving and closing take the channel's own lock.

> [!TIP]
> When the order in which values arrive matters to your program, test it under [seeded schedules](../testing/14-testing-concurrent-code.md). An order that holds on your machine is not an order the language promises.
