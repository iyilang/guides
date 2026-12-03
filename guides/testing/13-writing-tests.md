---
title: Writing tests
order: 13
summary: Test files are programs, and named cases make failures easier to find.
spec: []
verified: 0.22.0
---

A test in iyi is a program. It lives in a file whose name ends in `_test.iyi`, beside the code it tests, and it passes by exiting 0. `assert` stops a failing named case; the test runner reports that failure and continues with the other cases. Everything else in this chapter is a way to make that one idea more useful.

## Something to test

Make a project directory and give it a small module:

```console
$ mkdir wordcount
$ cd wordcount
$ iyi init wordcount
wrote iyi.mod
wrote wordcount.iyi

iyi run wordcount.iyi    # builds and runs it
```

Replace the generated `wordcount.iyi` with:

```iyi fragment
module wordcount

# The words in a line: runs of anything but a space.
pub def words(text : String) : Array(String)
  text.split(' ').reject { |word| word.empty? }
end

pub def count(text : String) : Int32
  words(text).size
end
```

## A test file

Put the test in `wordcount_test.iyi` beside `wordcount.iyi`. It is a module like any other, and imports what it tests the same way a program would:

```iyi fragment
module wordcount_test

import wordcount::{words, count}

test "counts words separated by spaces" do
  assert count("a good language") == 3
end

test "extra spaces are not words" do
  assert count("  iyi   is  good ") == 3
end

test "an empty line has no words" do
  assert words("").empty?
end
```

`test "name" do ... end` makes a named case. A file without any named cases still works, as a plain list of `assert` lines; the names earn their keep when something fails.

```console
$ iyi test
1 passed, 0 failed
```

`iyi test` found one test file and built it as a program. The count is of files, not cases.

> [!NOTE]
> `iyi test` looks for `*_test.iyi` files under the current directory, but not inside `lib`, a dot directory, or another module's directory. It runs half as many at once as there are cores; `-p N` sets the number.

## Reading a failure

Break the first case, so that it expects four words, and run again. This excerpt abbreviates the file path and omits the stack trace:

```console
$ iyi test
./wordcount_test.iyi: fail
  iyi: panic: assertion failed
    at /.../wordcount_test.iyi:6
  ...
  FAIL - counts words separated by spaces
  ok - extra spaces are not words
  ok - an empty line has no words
  3 named tests: 2 passed, 1 failed
```

The report names the file, the line of the `assert`, and the case it was in, then lists every case with its verdict. Restore the expected count to three before continuing.

## Choosing what runs

| Flag | What it does |
|---|---|
| `--run TEXT` | Runs only the cases whose name contains `TEXT`. Code outside named cases still runs. |
| `--json` | Prints every file's and every case's verdict as JSON. |
| `-v` | Shows a passing test's output too. |
| `--release`, `-D FLAG` | Builds every test that way. |
| `--chaos` | Runs each test under up to 100 seeded schedules by default. See [Testing concurrent code](14-testing-concurrent-code.md). |

The `--cached` flag is not supported by iyi 0.22.0: `iyi test --cached` reports `unknown flag --cached`.

`--json` is the one to give a script or an agent. This is a recorded run; the `seconds` value varies:

```console
$ iyi test --json
{"tests":[{"file":"./wordcount_test.iyi","status":"pass","seconds":0.254,"cases":[{"name":"counts words separated by spaces","status":"pass"},{"name":"extra spaces are not words","status":"pass"},{"name":"an empty line has no words","status":"pass"}]}],"passed":1,"failed":0,"skipped":0}
```

## Skipping a case

A case you cannot fix yet takes a `skip:` with the reason, and the report says why it did not run. Add this case to `wordcount_test.iyi`:

```iyi fragment
test "a case waiting on a fix", skip: "the parser does not read this yet" do
  assert false
end
```

Use `-v` to show the passing file's case output:

```console
$ iyi test -v
./wordcount_test.iyi: pass
  ok - counts words separated by spaces
  ok - extra spaces are not words
  ok - an empty line has no words
  skip - a case waiting on a fix: the parser does not read this yet
  4 named tests: 3 passed, 0 failed, 1 skipped
1 passed, 0 failed
```

## When a test does not build

A test file that does not compile is a failure too, and the report shows the compiler's error under the file's name, as `does not build`. Because a test imports what it tests, a type error in `wordcount.iyi` shows up there as well. Replace `text.split(' ')` with `text.split` to see the error:

```console
$ iyi test
./wordcount_test.iyi: does not build
  ...
  Error: wrong number of arguments for 'String#split' (given 0, expected 1)

  Overloads are:
   - String#split(separator : Char)
```

The excerpt omits the source location. iyi's prelude `String#split` takes the separator as a `Char`, where Crystal's also has a form with no arguments. When a method you expected is missing, `iyi doc String` lists the ones that are there. Put the separator back to make the test build again.
