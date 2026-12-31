---
slug: targets-and-linking
title: Targets and linking
part: crystal-and-targets
status: partial
summary: Ten targets, a binary that needs only the platform's C library, and one file to copy on Linux.
---

An iyi program compiles for ten targets. The compiler you installed builds for the machine it runs on by default; `--target TRIPLE` and `--cross-compile` build for another.

| Family | Targets |
|---|---|
| Linux | `x86_64-linux-gnu`, `x86_64-linux-musl`, `aarch64-linux-gnu`, `arm-linux-gnueabihf` |
| macOS | `x86_64-darwin`, `aarch64-darwin` |
| Windows | `x86_64-w64-mingw32`, `x86_64-windows-msvc` |
| WebAssembly | `wasm32-wasi`, `wasm32-unknown-unknown` |

CI runs programs on x86-64 glibc and musl, aarch64 under emulation, wasm32-wasi under wasmtime, freestanding wasm in Node and headless Chrome, macOS on arm64 and Windows on x86-64. {check}

## What a program links

A plain build with iyi's own prelude links the platform's C library and nothing else: no libgc, no libevent, no OpenSSL, no zlib. The garbage collector is iyi's own. On a Mac, check it yourself:

```console
$ iyi build -o hello main.iyi
$ otool -L hello
hello:
	/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1359.0.0)
```

`libSystem` is the only interface Apple supports, so that is the floor there, and the binary copies to another Mac as it is.

## One file on Linux

`iyi build --static` passes `-static` to the C toolchain, and the result needs no dynamic loader at all: copy it to a bare Linux machine and run it. On macOS there is no static C library, and on Windows `--static` changes nothing. {check}

## Release builds

`--release` optimises, and takes longer about it. For a browser build it leaves out debugging information but keeps function names, so stack traces stay readable. {check}

## WebAssembly

A `wasm32-wasi` program links with a WASI toolchain's `cc`; the iyi CI uses wasi-sdk's clang. A `wasm32-unknown-unknown` build links with `wasm-ld` from your `PATH`, with no libc and no WASI, and the archive installs an ES module loader for it at `share/iyi/src/iyi/wasm/iyi.mjs`. Tasks need JSPI there to wait, and wasm32-wasi has no concurrency runtime. {check}

> [!NOTE]
> The README reports a release `hello` of 36 KB that starts in 1.6 ms on macOS arm64, against 1,553 KB and 3.2 ms for the same program with Crystal's library. {check}
