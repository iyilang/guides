---
title: Targets and linking
order: 16
summary: Release targets, linking, static Linux builds and WebAssembly.
verified: 0.22.0
spec: [III.4.8]
sources: [https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/INSTALL.md, https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/README.md, https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/.github/workflows/iyi.yml]
---

The compiler builds for the machine it runs on by default. `--target TRIPLE --cross-compile` emits an object and prints a link command for another target; linking it requires that target's toolchain.

The 0.22.0 release's `INSTALL.md` lists these nine targets:

| Family | Targets |
|---|---|
| Linux | `x86_64-linux-gnu`, `x86_64-linux-musl`, `aarch64-linux-gnu`, `arm-linux-gnueabihf` |
| macOS | `x86_64-darwin`, `aarch64-darwin` |
| Windows | `x86_64-w64-mingw32`, `x86_64-windows-msvc` |
| WebAssembly | `wasm32-wasi` |

On the macOS arm64 release, the example below emitted objects for eight of these targets. The `arm-linux-gnueabihf` build instead stopped in the prelude with `this target is not one iyi's prelude has platform bindings for`. The other cross-target objects were not linked or run here.

The release documentation describes CI running programs on x86-64 glibc and musl, aarch64 under emulation, wasm32-wasi under wasmtime, and macOS arm64. It also describes native Windows x86-64 builds and tests. Those are the release's CI descriptions, not local Linux or Windows results from this guide.

## What a program links

A plain build with iyi's own prelude links the platform's C library and nothing else from Crystal's published dependency list: no libgc, no libevent, no OpenSSL, no zlib. The garbage collector is iyi's own. Save this as `targets.iyi`. The output below was recorded on macOS arm64:

```iyi run
# Sizes the compiler fixes for the target it builds for.
puts "Int32: #{sizeof(Int32)} bytes"
puts "a pointer: #{sizeof(Pointer(UInt8))} bytes"
```

```output
Int32: 4 bytes
a pointer: 8 bytes
```

On a Mac, build it and check the linked libraries:

```console
$ iyi build -o hello targets.iyi
$ otool -L hello
hello:
	/usr/lib/libSystem.B.dylib (compatibility version 1.0.0, current version 1359.0.0)
```

This output was recorded on macOS arm64; the library version can differ on another system. `libSystem` is Apple's supported interface. The 0.22.0 installation guide describes copying the binary to another Mac.

## One file on Linux

`iyi build --static` passes `-static` to the C toolchain. The 0.22.0 installation guide says that a Linux binary built this way has no dynamic loader and can be copied to a bare Linux machine. The Linux link command was inspected for this guide, but the resulting executable was not linked or run on Linux.

On macOS there is no static C library: the default build links `libSystem` alone. An attempted `--static` build on the Mac stopped at `ld: library 'crt0.o' not found`. The release's installation guide says that `--static` changes nothing on Windows; that behavior was not run on Windows here.

## Release builds

`--release` selects `-O3` and `--single-module`. The 0.22.0 release does not document browser-specific debugging-information and function-name behavior.

## WebAssembly

A `wasm32-wasi` program links with a WASI toolchain's `cc`; the iyi CI uses wasi-sdk's clang. wasm32-wasi has no concurrency runtime. A WASI object was emitted for this guide, but it was not linked or run: this machine has wasmtime but no wasi-sdk compiler.

The 0.22.0 installation guide lists WASI, not a freestanding browser target. With `wasm32-unknown-unknown`, this release emitted a link command targeting `wasm32-wasi`; its archive did not contain the `share/iyi/src/iyi/wasm/iyi.mjs` loader. A standalone browser build and its task behavior are therefore unverified here.

> [!NOTE]
> The 0.22.0 README reports a release `hello` of 36 KB that starts in 1.6 ms on macOS arm64, against 1,553 KB and 3.2 ms for the same program with Crystal's library. These are the README's measurements, not results measured for this guide.
