---
title: Testing concurrent code
order: 14
summary: Use seeded schedules to find tests that depend on task execution order.
spec: ["III.4.17"]
verified: 0.22.0
---

A test of concurrent code can pass for the wrong reason: its tasks happened to run in the order the test expected, on your machine, today. `iyi test --chaos` tries seeded schedules to expose that dependence. By default it tries up to 100 seeds, stopping at the first failure. Different seeds can produce the same task order.

## A test that passes by luck

In a directory for this example, save this as `order_test.iyi`:

```iyi fragment
module order_test

test "replies arrive in the order they were asked for" do
  replies = Channel(String).new(2)
  group do |g|
    g.spawn { replies.send("first"); 0 }
    g.spawn { replies.send("second"); 0 }
  end
  assert replies.receive == "first"
end
```

Nothing in the language says the first task sends first. In one normal run, the test passed:

```console
$ iyi test
1 passed, 0 failed
```

Under seeded schedules, it can fail and tell you how to see that failure again. This excerpt was recorded on macOS arm64 with `IYI_WORKERS` unset, so the chaos runner used one worker. The path is abbreviated and the stack trace omitted; your seed and run number will vary:

```console
$ iyi test --chaos
./order_test.iyi: fail (chaos seed 1941619723, run 3 of 100)
  iyi: panic: assertion failed
    at /.../order_test.iyi:9
  ...
  FAIL - replies arrive in the order they were asked for
  1 named tests: 0 passed, 1 failed
  reproduce: iyi test --chaos=1941619723 ./order_test.iyi
```

Use the `reproduce` line from your own run to try the failing schedule again. Here is the recorded seed replayed with one worker:

```console
$ IYI_WORKERS=1 iyi test --chaos=1941619723 ./order_test.iyi
./order_test.iyi: fail (chaos seed 1941619723, run 1 of 1)
  iyi: panic: assertion failed
    at /.../order_test.iyi:9
  ...
  FAIL - replies arrive in the order they were asked for
  1 named tests: 0 passed, 1 failed
  reproduce: iyi test --chaos=1941619723 ./order_test.iyi
```

With one worker, the seed controls the chaos scheduler's choices. It does not control when I/O, sleeps, or timeouts finish, or threads the test starts itself. If `IYI_WORKERS` is set above one, the workers are real threads and a seed no longer names a complete schedule.

## Fixing it

The fix is to stop depending on the order. Either collect both replies and compare their contents without depending on arrival order, or have each task answer a group whose body ends with named spawn assignments. `end!` gathers those answers into a tuple in the order the tasks were started, whatever order they finished in.

> [!TIP]
> `--chaos` builds each test once and runs it up to a hundred times by default, so it can cost more than a plain run. A failing run reports its seed so you can replay the scheduler's choices.
