# Oahu
A standalone Audible downloader and decrypter

[![GitHub All Releases](https://img.shields.io/github/downloads/DavidObando/Oahu/total)](https://github.com/DavidObando/Oahu/releases) [![GitHub](https://img.shields.io/github/license/DavidObando/Oahu)](https://github.com/DavidObando/Oahu/blob/main/LICENSE) [![](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)](http://dot.net/) [![](https://img.shields.io/badge/language-G%23-blue)](http://github.com/DavidObando/gsharp/) [![GitHub release (latest by date)](https://img.shields.io/github/v/release/DavidObando/Oahu)](https://github.com/DavidObando/Oahu/releases/latest)

<img src="src/Oahu.App/Resources/audio.png?raw=true" width="200" alt="Oahu">

Oahu is an Audible downloader app for Windows, macOS, and Linux. Forked from [audiamus/BookLibConnect](https://github.com/audiamus/BookLibConnect).

## Features
- **Free** and **Open Source** software. 
- Direct download from the Audible server.
- Sign-in via standard web browser to register a _device_, app will not see user’s credentials.
- Lists your book library and lets you select titles for download.
- Downloads your books and converts to plain .m4b files.
- Detailed progress monitoring.
- Optionally exports as .aax files.

## Clients

Oahu ships two independent front-ends — a graphical app and a terminal app — both built on the same core libraries.

### Desktop app (`Oahu`)

![](docs/oahu-gui.png?raw=true)

The desktop app (`Oahu.App`) is built with [Goo](https://github.com/obselate/goo), a GPU-rendered UI
library written in G#. Browse and filter your library, check titles to queue them, and watch each
download, decryption and export in the Downloads view. A setup wizard signs you in to Audible. The
app ships five themes ("Deck", "Unit-01", "Unit-02", "Mono", and "Daylight") that follow the system
by default, optional bilingual telemetry micro-tags, and honours the system's high-contrast and
reduced-motion settings.

### CLI + TUI (`oahu-cli`)

![](docs/oahu-cli-tui.png?raw=true)

A single binary that operates in three modes:

| Mode | Invocation | Description |
|------|-----------|-------------|
| **TUI** | `oahu-cli` or `oahu-cli tui` | Full-screen interactive terminal UI (Spectre.Console) — browse library, queue downloads, monitor jobs, inspect history. |
| **Command** | `oahu-cli <subcommand>` | Scriptable one-shot commands with JSON output, exit codes, and pipe-friendly behaviour. |
| **Server** | `oahu-cli serve` | Long-lived process exposing MCP (stdio) and/or loopback HTTP+SSE transports for AI hosts and local tooling. |

The TUI's library detail pane displays native cover images using Kitty graphics
when supported, or Sixel with an adaptive 256-color palette when the terminal
reports support and its cell dimensions can be measured. Other terminals retain
the truecolor quadrant-glyph renderer. To compare backends, launch with
`OAHU_IMAGE_PROTOCOL=auto`, `kitty`, `sixel`, or `quadrant` (default: `auto`);
explicit protocols still require terminal support. Inside tmux/screen, Oahu uses
quadrants. Native graphics are disabled in screen-reader mode; Mono/ASCII modes
retain their existing text-only behavior.

#### Available commands

```
oahu-cli auth login|logout|status   Manage Audible authentication
oahu-cli library list|sync          Browse and refresh your book library
oahu-cli download <ASIN…>          Download and decrypt books
oahu-cli convert <file…>           Convert .aax/.aaxc to .m4b
oahu-cli queue add|list|remove      Manage the download queue
oahu-cli history                    View download/conversion history
oahu-cli config get|set|list        View and update settings
oahu-cli doctor                     Diagnose environment issues
oahu-cli serve --mcp|--http         Start the MCP/HTTP integration server
oahu-cli completion                 Generate shell completions
```

#### MCP / HTTP server

![](docs/oahu-mcp.png?raw=true)

The `serve` command exposes the full CLI surface for programmatic use:

- **MCP-stdio** — for AI assistants (Claude Desktop, Continue, etc.)
- **Loopback HTTP REST + SSE** — for scripts, automation, and local tooling (defaults to `127.0.0.1:8765`)

```sh
# Stdio MCP (for AI hosts)
oahu-cli serve --mcp --unattended

# Loopback HTTP
oahu-cli serve --http

# Both transports at once
oahu-cli serve --mcp --http
```


## Download
Go to the [Releases](https://github.com/DavidObando/Oahu/releases) section of this repository to download installers for Windows (arm64, x64), DMG images for macOS (arm64, x64), or tarballs with the compiled binaries for Linux and macOS (arm64, x64).

### Install via Homebrew (macOS / Linux)

```bash
brew tap DavidObando/oahu https://github.com/DavidObando/Oahu
brew install oahu
```
### Install via WinGet (Windows)

```powershell
winget install DavidObando.Oahu
```

## Dependencies

| | Desktop app (`Oahu`) | CLI/TUI (`oahu-cli`) |
|---|---|---|
| macOS | 14 (Sonoma) or later, Apple silicon | Apple silicon and Intel |
| Windows | 64-bit (x64) | x64 and ARM64 |
| Linux | x64 with a Wayland session (no X11) | x64 and ARM64 |

The desktop app draws with Vulkan (MoltenVK on macOS), so it needs a GPU driver with Vulkan support.
On Intel Macs and Linux ARM64 the release packages contain `oahu-cli` only. The Windows ARM64 build
of the desktop app is produced but not tested.

### Building from source

The repository ships the Goo desktop app and a CLI/TUI client.

```bash
# Build the full solution
dotnet build Oahu.slnx

# Run the desktop app
dotnet run --project src/Oahu.App/Oahu.App.gsproj

# Render every desktop screen to PNG with sample data (developer aid; uses a temporary data folder)
OAHU_UI_SNAPSHOT_DIR=/tmp/oahu-snapshots dotnet run --project src/Oahu.App/Oahu.App.gsproj

# Run the CLI (launches TUI by default)
dotnet run --project src/Oahu.Cli/Oahu.Cli.gsproj

# Run a CLI subcommand
dotnet run --project src/Oahu.Cli/Oahu.Cli.gsproj -- library list --json

# Publish as Native AOT (both apps set PublishAot; pick the RID you are on)
dotnet publish src/Oahu.App/Oahu.App.gsproj -r osx-arm64 -c Release
dotnet publish src/Oahu.Cli/Oahu.Cli.gsproj -r osx-arm64 -c Release

# Smoke-test published binaries (CLI commands, MCP, HTTP, desktop --smoke-test)
python3 build/aot-smoke.py --cli <publish-dir>/oahu-cli --app <publish-dir>/Oahu
```

Both executables publish as [Native AOT](https://learn.microsoft.com/dotnet/core/deploying/native-aot/):
single native binaries with no .NET runtime to install. Native AOT needs the
platform's native toolchain (Xcode command-line tools on macOS, `clang` and
`zlib1g-dev` on Linux, the Visual Studio C++ build tools on Windows) and builds
for the host OS only; macOS can also target the other CPU architecture. Because
there is no reflection at runtime, JSON goes through source-generated contexts
(`CoreJsonContext`, `CliJsonContext`, `ServerJsonContext`, ...): register any new
serialized type there. `JsonCompatibilityTests` checks the output is byte-identical
to the old reflection-based files.

### Build scripts

Platform-specific build scripts are provided in the `build/` directory:

```bash
# macOS — creates .app bundle + DMG (with optional code signing and notarization);
# --runtime osx-x64 builds an oahu-cli-only tarball
./build/build-macos.sh

# Windows — publishes the desktop app and oahu-cli (with optional Inno Setup installer)
./build/build-windows.ps1

# Linux — publishes the desktop app (x64) and oahu-cli, and creates a tarball
./build/build-linux.sh
```

### Project Architecture

The solution is organized into 11 projects:

| Project | Depends on | Description |
|---|---|---|
| `Oahu.Foundation` | — | Utilities, logging, settings, diagnostics, shared types, IO |
| `Oahu.Decrypt` | — | AAX/AAXC decryption (MP4/MPEG-4 parsing, frame filters, crypto) |
| `Oahu.Data` | Foundation | SQLite book database (Microsoft.Data.Sqlite; schema scripts under `Migrations/`) |
| `Oahu.Core` | Decrypt, Foundation, Data | Core business logic (Audible API, auth, library, download/decrypt) |
| `Oahu.SystemManagement` | Foundation | Platform-specific hardware ID providers (Windows, macOS, Linux) |
| `Oahu.Presentation` | Foundation, Data, Core | Desktop view models and the backend port, free of UI framework code — fully testable |
| `Oahu.App` | Foundation, Data, Core, Presentation, SystemManagement | Desktop app (Goo): window, pages, Deck theme, snapshot mode |
| `Oahu.Cli.App` | Foundation, Data, Core, SystemManagement | CLI use-case layer (auth, library, queue, jobs, config) — headless, fully testable |
| `Oahu.Cli.Tui` | Cli.App | TUI design system over Spectre.Console (widgets, screens, themes, keymap) |
| `Oahu.Cli.Server` | Cli.App | MCP + loopback HTTP/SSE server for AI hosts and local tooling |
| `Oahu.Cli` | Cli.App, Cli.Tui, Cli.Server | CLI entry point, argument parsing (System.CommandLine), command handlers |

## Acknowledgments
- [audiamus](https://github.com/audiamus/BookLibConnect) for his original implementation of BookLibConnect. This repository is a fork of audiamus' work.
- [mkb79](https://github.com/mkb79/Audible) for his Python library which served as the reference implementation of the Audible API to me, straightforward and easy to follow. 
- [Mbucari](https://github.com/Mbucari/AAXClean) for his Audible decryption library in C#. While recent FFmpeg releases can also do it, it is much more convenient to have an in-process solution.
- [rmcrackan](https://github.com/rmcrackan/AudibleApi) for _the other_ C# implementation of an Audible client library, absolutely worth the occcasional side glance.


## Anti-Piracy Notice
Note that this software does not ‘crack’ the DRM or circumvent it in any other way. The application applies account and book specific keys, retrieved directly from the Audible server via the user’s personal account, to decrypt the audiobook in the same manner as the official audiobook playing software does. 
Please only use this application for gaining full access to your own audiobooks for archiving/conversion/convenience. De-DRMed audiobooks must not be uploaded to open servers, torrents, or other methods of mass distribution. No help will be given to people doing such things. Authors, retailers and publishers all need to make a living, so that they can continue to produce audiobooks for us to listen to and enjoy.

(*This blurb is borrowed from https://github.com/KrumpetPirate/AAXtoMP3 and https://apprenticealf.wordpress.com/*).
