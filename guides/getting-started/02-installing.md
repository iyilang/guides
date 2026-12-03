---
title: Installing
order: 2
summary: One line on Linux and macOS, one on Windows, and what each one checks before it unpacks.
spec: []
---

iyi 0.22.0 ships for Linux on x86-64, for macOS on arm64, and for Windows on x86-64. Everywhere else, build it from source.

> [!NOTE]
> The install and sample below were run on macOS arm64. Linux, Windows and the source build are described by the [0.22.0 installation instructions](https://github.com/iyilang/iyi/blob/v0.22.0/INSTALL.md); they were not run for this page.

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

Here is the installer pinned to 0.22.0 and pointed at a scratch directory, on a Mac. The temporary path is specific to this run:

```console
$ IYI_PREFIX=/tmp/iyi-chapter-start.aj9P81/network-install IYI_VERSION=0.22.0 sh /tmp/iyi-chapter-start.aj9P81/install.sh
iyi 0.22.0 for darwin-arm64
verified: sha256 e5bf385f86ad4eddf4515f3f55c3715ba71b47c08b7428f1c236dcb991e383de
installed /tmp/iyi-chapter-start.aj9P81/network-install/bin/iyi
...
$ /tmp/iyi-chapter-start.aj9P81/network-install/bin/iyi --version
iyi 0.22.0 (built on Crystal 1.22.0-dev [259a875] (2026-11-22))
```

If the script tells you to add a directory to your `PATH`, do that, so that the rest of the guides can say `iyi` instead of the full path.

> [!TIP]
> iyi links programs through `cc`, and the archive does not bring a C toolchain. On Linux install `gcc` or `clang`; on macOS the Xcode command line tools are enough. The installer prints a note when it finds no compiler.

## Windows

> [!NOTE]
> These Windows steps come from the 0.22.0 release's installer and installation instructions. They have not been run on Windows for this page.

You need the Visual C++ build tools first: the MSVC toolset and the Windows SDK, which Visual Studio Build Tools installs as "Desktop development with C++". Then, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/install.ps1 | iex
& "$env:LOCALAPPDATA\Programs\iyi\bin\iyi.exe" run "$env:LOCALAPPDATA\Programs\iyi\share\iyi\samples\hello.iyi"
```

The PowerShell installer checks the same sums, honours the same two variables, installs into `%LOCALAPPDATA%\Programs\iyi`, and adds its `bin` to your user `PATH` without asking for administrator rights.

## Checking where an archive was built

The sums say a download arrived whole. The 0.22.0 release also records a build provenance attestation, a signed statement that the file came out of the iyi repository's release workflow. If you have the GitHub CLI, you can check a downloaded archive against it:

```sh
gh attestation verify iyi-0.22.0-darwin-arm64.tar.gz --repo iyilang/iyi
```

The installers check the sums and not the attestation, because the attestation needs `gh`.

## What you installed

The archive is relocatable and finds everything beside itself, so there is nothing to configure. On macOS the install directory holds:

- `bin/iyi`, the compiler, with LLVM linked inside it.
- `bin/iyi-daemon`, the optional build helper that retains the analysed prelude.
- `share/iyi/src/iyi`, which holds iyi's prelude, and `share/iyi/src/std`, the modules that `import std/...` resolves to.
- `share/iyi/samples`, sample programs, and `share/iyi/crystal`, Crystal's standard library for builds that ask for it with `--crystal`.

The macOS archive does not contain `bin/iyi-fetch`. The Linux archive's contents were not checked for this page.

> [!WARNING]
> The 0.22.0 macOS archive contains AppleDouble `._*.cr` files in Crystal's library. The ordinary prelude sample runs, but a `--crystal` build can fail with `unexpected NUL byte` when it reads one of those files. This was reproduced with the released archive; a copy without those metadata files ran the same program.

## From source

> [!NOTE]
> The source-build commands are from the 0.22.0 installation instructions and were not run for this page.

Building iyi needs LLVM and a Crystal compiler to bootstrap from. From a checkout of the repository:

```console
$ make
$ ./bin/iyi run samples/iyi/hello.iyi
```

`INSTALL.md` in the repository lists the LLVM versions the build accepts and the Windows steps.

With `iyi` on your path, go on to [Your first program](03-first-program.md).
