# Moving Oahu's desktop UI from Avalonia to Goo

Oahu's desktop app (`src/Oahu.App`, the `Oahu` executable) moves from Avalonia 11 to
[Goo](https://github.com/obselate/goo), the Vulkan-rendered declarative UI library written in
G#. It takes the "Deck" design system from the sibling app Maui, which made the same move first
(see Maui's `docs/GOO_SPIKE.md` §4.3).

## Decisions

- **Goo only.** Supported desktop platforms: macOS 14+ on Apple silicon, Windows x64, and Linux
  on Wayland. Intel Macs and X11 are not targets (Goo ships neither).
- **Themes:** dark "Deck" and light "Daylight", both shipped. The OS high-contrast setting
  switches to pure black/white tokens with 2 px borders. Reduced motion turns transitions and
  the indeterminate sweep off. The theme preference defaults to "system" and is saved in Oahu's
  settings folder.
- **Look:** Maui's restrained command-deck chrome. Calm, readable lists. Every status is an icon
  plus a word, never colour alone. The wordmark is "OAHU".
- **Accent:** the palette matches Maui's. The accent comes from one place, `Accents` in
  `src/Oahu.App/Deck.gs` (one shade per theme and contrast level). The selected-row fill and the
  panel frame are derived from it, so changing the accent re-tints them too. With the default
  accent the derived values equal Maui's hand-tuned ones.
- **Packaging:** Goo ships native libraries for osx-arm64, win-x64, win-arm64 and linux-x64. The
  Intel Mac (osx-x64) and Linux ARM64 packages therefore carry `oahu-cli` only; the Homebrew
  formula installs `Oahu` only where the tarball has it. The win-arm64 desktop build is produced
  but untested.
- **G# SDK:** Goo needs a newer compiler than 0.5.26, so the solution moves to 0.5.812 (the
  version Maui uses). 0.6.x is avoided because it rejects `[]T` → `[]T?` (gsharp#6479).

## Parity checklist

Every Avalonia window, view, dialog and behaviour, and where it lives now.

| # | Avalonia feature | Goo app | Status |
|---|---|---|---|
| 1 | Main window: title, "Your Audible library and downloads" subtitle, 1200×800, min 800×600 | Header deck with OAHU wordmark and account readout (the subtitle shows when signed out); nav rail; 1320×840, min 960×640 | Done (bigger window) |
| 2 | Tabs: Library, Downloads, Settings, About | Nav rail: Library, Downloads, Settings, About (Cmd/Ctrl+1…4) | Done |
| 3 | Status bar (`StatusMessage`) | Job dock at the bottom: status plate + message, or download progress | Done |
| 4 | Wait overlay (indeterminate bar + status text while busy) | Modal "Busy" panel over a scrim, with a sweep bar (static under reduced motion) | Done |
| 5 | Sign in button (header) → setup wizard | "Sign in" primary button in the header | Done |
| 6 | Account avatar + flyout: name, alias • region, initial, "Stored credentials…", Sign out | Account button (initial) opens an account panel with the same fields and Sign out | Done |
| 7 | Sign out guards (busy, download running) + notification | Same guards; toast + dock message | Done |
| 8 | Setup wizard window (modal, 6 steps) | In-window modal panel with a 6-segment step bar | Done |
| 8a | Step 0: marketplace ComboBox, "Use pre-Amazon account" (DE/UK/US only) | ComboBox + Checkbox, same rule | Done |
| 8b | Step 1: direct login (email, password) or browser login (open, copy URL, paste response URL, submit) | Same; password field masked; clipboard via Goo | Done |
| 8c | Step 1: challenges (CAPTCHA image, MFA, CVF, approval), progress, error text | Same; CAPTCHA decoded by Goo `ImageSource` | Done |
| 8d | Step 2: account alias; Step 3: download folder + Browse; Step 4: export to AAX + folder | Same; native folder dialog | Done |
| 8e | Step 5: completion summary; Skip / Back / Next / Done | Same | Done |
| 9 | Startup: wizard when no profile, DB init, load profile, auto-update library, covers, verify downloads | Same sequence in `ShellViewModel.InitializeAsync` | Done |
| 10 | Library: filter box, Select All, Deselect All, Refresh, Open Downloads Folder, Queue Selection For Download, "N selected" | Same toolbar/footer, Refresh in the header (Cmd/Ctrl+R); the filter now actually filters (title, author, narrator); Select All acts on the visible rows | Done (changed) |
| 11 | Library grid: ✓, Title, Author, Narrator, Duration, Purchased, State; sortable, resizable; sort + selection remembered | Goo.Widgets `DataGrid` with selection column, same columns, sortable/resizable; state is icon + word; the book in the details panel is marked with an accent bar | Done |
| 12 | Detail panel: State, Title, Author, Duration, Unabridged, Language, Release Date, Narrator, Publisher, Series, Parts, Purchased, description, cover | Detail panel to the right of the grid, same fields plus ASIN, cover image (decoded off the UI thread) | Done (moved right) |
| 13 | Downloads: Run, Cancel, Remove Selected, "N item(s) queued", overall progress + text, per-item state + progress | Same; per-item level bars; overall progress also in the job dock | Done |
| 14 | Download pipeline (download → decrypt → optional AAX export), per-item progress 0–50 % / 50–100 % | Same logic, moved to the presentation layer; progress marshalled with `UiProgress` | Done |
| 15 | "Download complete" notification per book | Toast (bottom right, 4 s), mirrored in the dock | Done |
| 16 | Settings: auto-update library, multi-part download, keep encrypted files, download folder | Same | Done |
| 17 | Settings: export to AAX, export folder; encrypt configuration | Same | Done |
| 18 | (new) Theme setting | Appearance panel: Deck / Daylight / Follow the system, plus OS contrast/motion readouts | Done (new) |
| 19 | About tab: name, version, description, copyright, GPL v3 note, repository link | About page, same content | Done |
| 20 | macOS menu "About Oahu" | App name in the macOS menu comes from `Application.Configure`; About is a nav destination | Changed (see below) |
| 21 | Dark/light theme following the OS | Deck/Daylight following the OS by default; high contrast honoured | Done |
| 22 | `--smoke-test` flag | Kept, unchanged | Done |
| 23 | Executable name `Oahu`, app icon | Kept | Done |
| 24 | `InteractionCallbackMac` (logged and auto-accepted messages) | Not ported: it was never wired into the app | Dropped (unused) |

### Changed or dropped, and why

- **Filter (10):** Avalonia bound the filter box to a property nothing read, so it never filtered.
  It now filters by title, author and narrator. "Select all" selects the rows you can see.
- **Detail panel (12):** it sits to the right of the grid instead of below it behind a splitter.
  Long lists keep their full height.
- **About menu item (20):** Goo has no native menus on Wayland, and the in-app About page covers
  the content, so the macOS-only menu item is not recreated. The menu bar still shows "Oahu".
- **`InteractionCallbackMac` (24):** it only logged messages and was never constructed.

## Architecture

```
Oahu.App (Goo, the Oahu executable)
  Program.gs   --smoke-test, OAHU_UI_SNAPSHOT_DIR, then the window
  Shell.gs     one Cell: header deck, nav rail, pages, job dock, dialogs, snapshot mode
  Deck.gs      palettes (Deck, Daylight, high contrast) and the Goo theme
  Ui.gs        Deck kit: panels (chamfer), plates, buttons, level bars, readouts
  Icons.gs     vector glyphs
  Fonts/       Barlow Condensed + IBM Plex (SIL OFL 1.1)
Oahu.Presentation (UI-agnostic, no UI framework references)
  ShellViewModel      startup, sign-in/out, library refresh, download pipeline, theme
  LibraryViewModel    filter, sort, selection, detail
  DownloadsViewModel  queue, run/cancel, progress
  SettingsViewModel   download/export/config settings
  ProfileWizardViewModel  the setup wizard
  IOahuBackend        port over Oahu.Core (CoreBackend = real; tests and snapshots use fakes)
  IUserPrompts        folder picker, clipboard, links (supplied by the window)
  UiThread / UiProgress  marshal work to the UI thread (Goo's Post, or the captured context)
```

## Snapshot mode

`OAHU_UI_SNAPSHOT_DIR=/some/dir Oahu` renders every screen in Deck, Daylight and both
high-contrast variants to PNG through `Window.CaptureAsync` (the app window only), then quits. It
uses `FixtureBackend` and `FixtureLibrary` (public-domain titles, a made-up account, generated
covers and CAPTCHA), points Oahu's data folder at a new temporary directory
(`ApplEnv.OverrideLocalDirectoryRoot`, deleted on exit), and never touches the network, real
profiles or settings; folder pickers, the clipboard and links do nothing. Files are named
`<theme>[-hc]-<screen>.png`, 19 screens per variant: `library`, `library-selected`,
`library-nomatch`, `account`, `busy`, `toast`, `downloads`, `downloads-running`, `settings`,
`about`, `signed-out`, and the wizard's `wizard-marketplace`, `wizard-signin`, `wizard-browser`,
`wizard-challenge`, `wizard-alias`, `wizard-download`, `wizard-export`, `wizard-done`.
`OAHU_UI_SNAPSHOT_CONTRAST=1` captures only the high-contrast variants. Outside snapshot mode,
`OAHU_UI_THEME=deck|daylight` overrides the saved theme and `OAHU_GOO_A11Y=0` turns the
accessibility adapter off.

The README screenshot (`docs/oahu-gui.png`) is `deck-library-selected.png`.

## Notes for future work

- Goo is pre-1.0 and changes quickly; expect view code to move on most Goo upgrades.
- The accessibility adapter (AccessKit) loads, but no screen-reader pass has been done yet.
