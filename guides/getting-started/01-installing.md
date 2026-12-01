---
title: Installing
order: 1
summary: One line on Linux and macOS, one on Windows, and what each one checks before it unpacks.
spec: []
---

The current release is iyi 0.22.0. It ships for Linux on x86-64, for macOS on arm64, and for Windows on x86-64. Everywhere else, build it from source.

> [!UNVERIFIED]
> The platform list above comes from the release notes. This page was checked on macOS arm64 only. Linux, Windows and building from source are not yet checked against 0.22.0.

## Linux and macOS

Linux needs glibc 2.31 or newer, which means Ubuntu 20.04, Debian 11, RHEL 9 or later. macOS needs 14.4 or later, on Apple silicon. Run the installer, then run the sample it installs:

```sh
curl -fsSL https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/install.sh | IYI_VERSION=0.22.0 sh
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
iyi 0.22.0 for darwin-arm64
verified: sha256 e5bf385f86ad4eddf4515f3f55c3715ba71b47c08b7428f1c236dcb991e383de
installed /Users/you/scratch/iyi/bin/iyi
$ ~/scratch/iyi/bin/iyi --version
iyi 0.22.0 (built on Crystal 1.22.0-dev [259a875] (2026-11-22))
```

If the script tells you to add a directory to your `PATH`, do that, so that the rest of the guides can say `iyi` instead of the full path.

> [!TIP]
> iyi links programs through `cc`, and the archive does not bring a C toolchain. On Linux install `gcc` or `clang`; on macOS the Xcode command line tools are enough. The installer prints a note when it finds no compiler.

## Windows

> [!UNVERIFIED]
> Not checked against iyi 0.22.0. The steps below come from the release notes and have not been run on Windows.

You need the Visual C++ build tools first: the MSVC toolset and the Windows SDK, which Visual Studio Build Tools installs as "Desktop development with C++". Then, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/install.ps1 | iex
& "$env:LOCALAPPDATA\Programs\iyi\bin\iyi.exe" run "$env:LOCALAPPDATA\Programs\iyi\share\iyi\samples\hello.iyi"
```

The PowerShell installer checks the same sums, honours the same two variables, installs into `%LOCALAPPDATA%\Programs\iyi`, and adds its `bin` to your user `PATH` without asking for administrator rights.

## Checking where an archive was built

The sums say a download arrived whole. Each release also records a build provenance attestation, a signed statement that the file came out of the iyi repository's release workflow. If you have the GitHub CLI, you can check a download against it:

```sh
gh attestation verify iyi-0.22.0-linux-x86_64.tar.gz --repo iyilang/iyi
```

> [!UNVERIFIED]
> Not checked against iyi 0.22.0. This needs the GitHub CLI and the release archive, and neither was run for this page.

The installers check the sums and not the attestation, because the attestation needs `gh`.

## What you installed

The archive is relocatable and finds everything beside itself, so there is nothing to configure. On macOS the install directory holds:

- `bin/iyi`, the compiler, with LLVM linked inside it.
- `bin/iyi-daemon`, the background helper the language server uses.
- `share/iyi/`, which holds iyi's prelude, the sample programs and the `std` modules that `import std/...` resolves to.
- `share/iyi/crystal`, Crystal's standard library, for builds that ask for it with `--crystal`.

> [!UNVERIFIED]
> The Linux archive is not yet checked. Its contents, and the `bin/iyi-fetch` helper that `iyi get` uses there, are not confirmed for this page.

## From source

> [!UNVERIFIED]
> Not checked against iyi 0.22.0. Building from source needs LLVM and a Crystal compiler; the commands below come from the repository's documentation and were not run.

Building iyi needs LLVM and a Crystal compiler to bootstrap from. From a checkout of the repository:

```console
$ make
$ ./bin/iyi run samples/iyi/hello.iyi
```

`INSTALL.md` in the repository lists the LLVM versions the build accepts and the Windows steps.

With `iyi` on your path, go on to [Your first program](../getting-started/02-first-program.md).
