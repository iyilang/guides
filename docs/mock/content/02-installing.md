---
slug: installing
title: Installing
part: getting-started
status: partial
summary: One line on Linux and macOS, one on Windows, and what each one checks before it unpacks.
---

The current release is iyi 0.22.0. It ships for Linux on x86-64, for macOS on arm64, and for Windows on x86-64. Everywhere else, build it from source.

## Linux and macOS

Linux needs glibc 2.31 or newer, which means Ubuntu 20.04, Debian 11, RHEL 9 or later. macOS needs 14.4 or later, on Apple silicon. Run the installer, then run the sample it installs:

```sh
curl -fsSL https://raw.githubusercontent.com/iyilang/iyi/master/install.sh | sh
~/.local/bin/iyi run ~/.local/share/iyi/samples/hello.iyi
```

The script picks the archive for your machine and checks it against the release's `SHA256SUMS` before it unpacks anything. If the sums do not match, or cannot be fetched, it stops. Two variables change what it does:

| Variable | What it does |
|---|---|
| `IYI_PREFIX` | Where to unpack. The default is `~/.local`, and the archive works from anywhere. |
| `IYI_VERSION` | Which release to install, for example `IYI_VERSION=0.22.0`. |

Here is the installer pinned to 0.22.0 and pointed at a scratch directory, on a Mac:

```console
$ IYI_PREFIX=$HOME/scratch/iyi IYI_VERSION=0.22.0 sh install.sh
...
verified: sha256 e5bf385f86ad4eddf4515f3f55c3715ba71b47c08b7428f1c236dcb991e383de
installed /Users/you/scratch/iyi/bin/iyi
$ ~/scratch/iyi/bin/iyi --version
iyi 0.22.0 (built on Crystal 1.22.0-dev [259a875] (2026-11-22))
```

If the script tells you to add a directory to your `PATH`, do that, so that the rest of the guides can say `iyi` instead of the full path.

> [!TIP]
> iyi links programs through `cc`, and the archive does not bring a C toolchain. On Linux install `gcc` or `clang`; on macOS the Xcode command line tools are enough. The installer prints a note when it finds no compiler.

## Windows

You need the Visual C++ build tools first: the MSVC toolset and the Windows SDK, which Visual Studio Build Tools installs as "Desktop development with C++". Then, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/iyilang/iyi/master/install.ps1 | iex
& "$env:LOCALAPPDATA\Programs\iyi\bin\iyi.exe" run "$env:LOCALAPPDATA\Programs\iyi\share\iyi\samples\hello.iyi"
```

The PowerShell installer checks the same sums, honours the same two variables, installs into `%LOCALAPPDATA%\Programs\iyi`, and adds its `bin` to your user `PATH` without asking for administrator rights. {check}

## Checking where an archive was built

The sums say a download arrived whole. Each release also records a build provenance attestation, a signed statement that the file came out of the iyi repository's release workflow. If you have the GitHub CLI, you can check a download against it:

```sh
gh attestation verify iyi-0.22.0-linux-x86_64.tar.gz --repo iyilang/iyi
```

The installers check the sums and not the attestation, because the attestation needs `gh`. {check}

## What you installed

The archive is relocatable and finds everything beside itself, so there is nothing to configure. It carries:

- `bin/iyi`, the compiler, with LLVM linked inside it.
- iyi's own prelude, the small library every `.iyi` file gets.
- `src/std`, the modules that `import std/...` resolves to.
- Crystal's standard library, for builds that ask for it with `--crystal`.
- `bin/iyi-fetch`, the HTTPS helper that `iyi get` uses.

## From source

Building iyi needs LLVM and a Crystal compiler to bootstrap from. From a checkout of the repository:

```console
$ make
$ ./bin/iyi run samples/iyi/hello.iyi
```

`INSTALL.md` in the repository lists the LLVM versions the build accepts and the Windows steps. {check}

With `iyi` on your path, go on to [Your first program](#/guides/first-program).
