---
slug: testing-concurrent-code
title: Testing concurrent code
part: testing
status: verified
summary: A test that passes because its tasks happened to run in one order fails under iyi test --chaos.
---

A test of concurrent code can pass for the wrong reason: its tasks happened to run in the order the test expected, on your machine, today. `iyi test --chaos` takes that luck away. It runs each test under 100 seeded schedules, each of which runs the tasks in a different order.

## A test that passes by luck

```iyi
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

Nothing in the language says the first task sends first. Run normally, it passes anyway:

```console
$ iyi test
1 passed, 0 failed
```

Under seeded schedules, it fails, and tells you how to see that failure again:

```console
$ iyi test --chaos
./order_test.iyi: fail (chaos seed 840841209, run 3 of 100)
  iyi: panic: assertion failed
    at /.../order_test.iyi:9
  FAIL - replies arrive in the order they were asked for
  reproduce: iyi test --chaos=840841209 ./order_test.iyi
```

The seed is the schedule. Run the `reproduce` line and you get the same failing order every time, so you can debug it like any other failure:

```console
$ iyi test --chaos=840841209 ./order_test.iyi
./order_test.iyi: fail (chaos seed 840841209, run 1 of 1)
  ...
  FAIL - replies arrive in the order they were asked for
```

## Fixing it

The fix is to stop depending on the order. Either collect both replies and compare them as a set, or have each task answer the group with `end!`, whose tuple is in the order the tasks were started, whatever order they finished in. {check}

> [!TIP]
> `--chaos` builds each test once and runs it a hundred times, so it costs more than a plain run. What it buys is a failure that arrives with the seed that reproduces it. {check}
