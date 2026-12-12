package Oahu.App

import Goo
import Goo.Widgets
import Oahu.BooksDatabase
import Oahu.Presentation
import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Threading
import System.Threading.Tasks

/// The whole Goo front-end. One Cell owns the shell (header deck, nav rail,
/// job dock, overlays) and the pages. The view models in Oahu.Presentation
/// stay the single source of truth; every change notification from any of
/// them schedules one coalesced rebuild on the UI thread.
partial class Shell : Cell, IUserPrompts {
    private let vm ShellViewModel
    private let library LibraryViewModel
    private let downloads DownloadsViewModel
    private let settings SettingsViewModel
    private let fonts []FontSource
    private let snapshotDir string?
    private var window Window? = nil
    private var rebuildQueued int32 = 0

    // Appearance
    private var choice ThemeChoice = ThemeChoice.Deck
    private var themeOverridden bool = false
    private var followSystem bool = true
    private var p Palette = Palettes.Deck(false)
    private var forceContrast bool = Environment.GetEnvironmentVariable("OAHU_UI_SNAPSHOT_CONTRAST") == "1"

    // Navigation and overlays
    private var page string = "library"
    private var accountOpen bool = false
    private let accountAnchor ElementHandle = ElementHandle()
    private let filterHandle ElementHandle = ElementHandle()
    private let watchedItems HashSet[DownloadItem] = HashSet[DownloadItem]()
    private let scheduledNotices HashSet[int64] = HashSet[int64]()

    // Close policy
    private var closeApproved bool = false
    private var closing bool = false

    init(vm ShellViewModel, fonts []FontSource, snapshotDir string?) {
        this.vm = vm
        this.fonts = fonts
        this.snapshotDir = snapshotDir
        library = vm.Library
        downloads = vm.Downloads
        settings = vm.Settings
        vm.Prompts = this
        let models = []CommunityToolkit.Mvvm.ComponentModel.ObservableObject{vm, library, downloads, settings}
        for model in models {
            model.PropertyChanged += (s object?, e System.ComponentModel.PropertyChangedEventArgs) -> QueueRebuild()
        }
        downloads.PropertyChanged += (s object?, e System.ComponentModel.PropertyChangedEventArgs) -> {
            if e.PropertyName == "Items" {
                WatchDownloadItems()
            }
        }
        library.PropertyChanged += (s object?, e System.ComponentModel.PropertyChangedEventArgs) -> {
            if e.PropertyName == "CurrentBook" {
                RequestCover(library.CurrentBook)
            }
        }
    }

    prop SnapshotMode bool -> snapshotDir != nil

    /// Coalesce any number of view-model notifications (from any thread) into one rebuild.
    private func QueueRebuild() {
        guard let w = window else {
            return
        }
        if Interlocked.Exchange(ref rebuildQueued, 1) == 0 {
            let _ = w.Post(() -> {
                Interlocked.Exchange(ref rebuildQueued, 0)
                Rebuild()
            })
        }
    }

    /// Per-item progress lives on the queue items, so watch them too.
    private func WatchDownloadItems() {
        for item in downloads.Items {
            if watchedItems.Add(item) {
                item.PropertyChanged += (s object?, e System.ComponentModel.PropertyChangedEventArgs) -> QueueRebuild()
            }
        }
    }

    prop ReducedMotion bool -> window?.Preferences.ReducedMotion ?? false

    // ---- lifecycle ------------------------------------------------------------

    protected override func Mounted() {
        window = Host
        let w = Host
        vm.Ui.Post = (action Action) -> {
            let _ = w.Post(action)
        }
        // OAHU_UI_THEME=deck|daylight|unit01|unit02|mono overrides the saved choice (handy for reviews).
        if let parsed = Palettes.ParseTheme(Environment.GetEnvironmentVariable("OAHU_UI_THEME")) {
            followSystem = false
            choice = parsed
            themeOverridden = true
        } else {
            RestoreTheme()
        }
        Ui.BilingualTags = vm.BilingualTagsPreference
        if SnapshotMode || ReducedMotion {
            Ui.TransitionMs = 0.0
        }
        ApplyTheme()
        w.PreferencesChanged += (prefs PlatformPreferences) -> {
            Ui.TransitionMs = if SnapshotMode || (prefs.ReducedMotion ?? false) { 0.0 } else { 120.0 }
            ApplyTheme()
            Rebuild()
        }
        w.KeyPressed += (key Key, mods KeyModifiers) -> OnKey(key, mods)
        if let dir = snapshotDir {
            Run((ct CancellationToken) -> SnapshotAsync(dir))
        } else {
            Run((ct CancellationToken) -> StartAsync())
        }
    }

    private async func StartAsync() {
        try {
            await vm.InitializeAsync()
        } catch (e Exception) {
            Console.Error.WriteLine("Startup failed: " + e.ToString())
        }
    }

    private func RestoreTheme() {
        let saved = vm.ThemePreference
        if let parsed = Palettes.ParseTheme(saved) {
            followSystem = false
            choice = parsed
        } else {
            followSystem = true
        }
    }

    private func ApplyTheme() {
        guard let w = window else {
            return
        }
        let prefs = w.Preferences
        if followSystem {
            choice = if prefs.Theme == SystemTheme.Light { ThemeChoice.Daylight } else { ThemeChoice.Deck }
        }
        Ui.BilingualTags = vm.BilingualTagsPreference
        let hc = forceContrast || (prefs.HighContrast ?? false)
        p = Palettes.For(choice, hc)
        w.Theme = Palettes.BuildTheme(p, fonts)
        w.FrameTheme = if p.Dark { SystemTheme.Dark } else { SystemTheme.Light }
    }

    private func SetTheme(next ThemeChoice, follow bool) {
        followSystem = follow
        choice = next
        ApplyTheme()
        if !SnapshotMode {
            vm.ThemePreference = if follow { "system" } else { ThemeName(next) }
        }
    }

    private func ThemeName(t ThemeChoice) string -> Palettes.ThemeId(t)

    /// Close policy: a running download is cancelled (and waited for) first.
    func OnWindowClosing() bool {
        if closeApproved {
            return true
        }
        if !closing {
            closing = true
            Run((ct CancellationToken) -> CloseGracefullyAsync())
        }
        return false
    }

    private async func CloseGracefullyAsync() {
        try {
            if !SnapshotMode {
                await vm.ShutdownAsync()
            }
        } catch (e Exception) {
            Console.Error.WriteLine("Shutdown failed: " + e.ToString())
        }
        closeApproved = true
        window?.RequestClose()
    }

    private func OnKey(key Key, mods KeyModifiers) {
        let command = mods.HasPrimary
        if vm.Wizard != nil {
            return
        }
        if key == Key.Escape && accountOpen {
            accountOpen = false
        } else if key == Key.Escape && page == "library" && library.FilterText.Length > 0 {
            library.FilterText = ""
        } else if key == Key.Escape && downloads.IsRunning && !(window?.Focus.EditsText ?? false) {
            downloads.Cancel()
        } else if command && key == Key.F {
            let switched = page != "library"
            Go("library")
            if !switched && filterHandle.IsMounted {
                let _ = filterHandle.Focus()
            } else if let w = window {
                let _ = w.Post(() -> {
                    let _ = filterHandle.Focus()
                })
            }
        } else if command && key == Key.R {
            library.Refresh()
        } else if command && key == Key.Number1 {
            Go("library")
        } else if command && key == Key.Number2 {
            Go("downloads")
        } else if command && key == Key.Number3 {
            Go("settings")
        } else if command && key == Key.Number4 {
            Go("about")
        } else {
            return
        }
        Rebuild()
    }

    private func Go(next string) {
        page = next
        accountOpen = false
    }

    // ---- IUserPrompts ---------------------------------------------------------

    func PickFolderAsync(title string, current string?) Task[string?] {
        if SnapshotMode {
            return Task.FromResult[string?](nil)
        }
        return PickFolderCoreAsync(title, current)
    }

    private async func PickFolderCoreAsync(title string, current string?) Task[string?] {
        guard let w = window else {
            return nil
        }
        let initial = if let c = current { if Directory.Exists(c) { c } else { "" } } else { "" }
        let result = await w.ShowFileDialogAsync(FileDialogKind.Folder, FileDialogOptions(title, initial, false))
        if result.IsSuccess && result.Paths.Count > 0 {
            return result.Paths[0]
        }
        return nil
    }

    func CopyText(text string) {
        if SnapshotMode {
            return
        }
        if let w = window {
            let _ = w.Clipboard.WriteText(text)
        }
    }

    // ---- build ---------------------------------------------------------------

    protected override func Build() Blob {
        ScheduleNoticeDismissal()
        let content = switch page {
            case "downloads": DownloadsPage()
            case "settings": SettingsPage()
            case "about": AboutPage()
            default: LibraryPage()
        }
        let root = Column{
            Width: Length.Percent(100.0),
            Height: Length.Percent(100.0),
            BackgroundColor: p.Bg,
            Color: p.Ink,
            HeaderDeck(),
            Row{
                Flex: 1.0,
                MinHeight: 0.0,
                NavRail(),
                Column{
                    Flex: 1.0,
                    MinWidth: 0.0,
                    MinHeight: 0.0,
                    content,
                },
            },
            JobDock(),
            Toasts(),
            AccountPopover(),
        }
        if let wizard = vm.Wizard {
            root.Add(WizardOverlay(wizard))
        } else if vm.IsBusy {
            root.Add(BusyOverlay())
        }
        return root
    }

    // ---- status helpers ------------------------------------------------------------

    private func Plate(tone StatusTone) PlateState {
        return switch tone {
            case StatusTone.Nominal: PlateState.Nominal
            case StatusTone.Busy: PlateState.Busy
            case StatusTone.Caution: PlateState.Caution
            case StatusTone.Alert: PlateState.Alert
            case StatusTone.Info: PlateState.Info
            default: PlateState.Standby
        }
    }

    private func ToneWord(tone StatusTone) string {
        return switch tone {
            case StatusTone.Nominal: "Ready"
            case StatusTone.Busy: "Busy"
            case StatusTone.Caution: "Caution"
            case StatusTone.Alert: "Alert"
            case StatusTone.Info: "Note"
            default: "Standby"
        }
    }

    // ---- header deck ----------------------------------------------------------

    private func HeaderDeck() Blob {
        let signedIn = vm.IsSignedIn
        let accountBlock = Column{
            Gap: 1.0,
            MinWidth: 0.0,
            FlexShrink: 1.0,
        }
        if signedIn {
            accountBlock.Add(Ui.Line(vm.ProfileDisplayName, p.Ink, 16.0, 600.0))
            accountBlock.Add(Ui.Mono(Ui.MiddleEllipsis(vm.ProfileSubtitle.Replace(" • ", " · "), 80), p.Muted, 12.0))
        } else {
            accountBlock.Add(Ui.Line("Not signed in", p.Ink, 16.0, 600.0))
            accountBlock.Add(Ui.Line("Your Audible library and downloads", p.Muted, 12.0))
        }
        let right = Row{
            Gap: 8.0,
            AlignItems: AlignItems.Center,
            FlexShrink: 0.0,
        }
        if signedIn {
            right.Add(Ui.Btn(p, "Refresh", () -> library.Refresh(), BtnKind.Ghost, !library.CanRefresh || vm.IsBusy, Icons.Refresh))
        }
        let darkChoice = if choice == ThemeChoice.Daylight { ThemeChoice.Deck } else { choice }
        let darkId = ThemeName(darkChoice)
        right.Add(Ui.VDivider(p, 28.0))
        right.Add(Ui.Segmented(p, []string{darkId, "daylight"}, []string{Palettes.ThemeLabel(darkChoice), "Daylight"}, ThemeName(choice), (id string) -> {
            SetTheme(Palettes.ParseTheme(id) ?? ThemeChoice.Deck, false)
        }))
        right.Add(Ui.VDivider(p, 28.0))
        if signedIn {
            right.Add(Button{
                Handle: accountAnchor,
                OnClick: () -> {
                    accountOpen = !accountOpen
                },
                Width: 36.0,
                Height: 36.0,
                AlignItems: AlignItems.Center,
                JustifyContent: JustifyContent.Center,
                BackgroundColor: if accountOpen { p.Accent } else { p.Surface2 },
                BorderWidth: if p.HighContrast { 2.0 } else { 1.0 },
                BorderColor: p.Accent,
                HoverStyle: Style{BackgroundColor: p.Hover},
                FocusStyle: Style{OutlineWidth: 2.0, OutlineOffset: 2.0, OutlineColor: p.Accent},
                Cursor: Cursor.Pointer,
                AccessibilityName: "Account: " + vm.ProfileDisplayName,
                Ui.Display(vm.ProfileInitial, if accountOpen { p.OnAccent } else { p.Accent }, 20.0),
            })
        } else {
            right.Add(Ui.Btn(p, "Sign in", Ui.Async(() -> vm.SignInAsync()), BtnKind.Primary, vm.IsBusy || downloads.IsRunning, Icons.SignIn))
        }
        return Row{
            Height: 60.0,
            FlexShrink: 0.0,
            AlignItems: AlignItems.Center,
            BackgroundColor: p.Surface,
            BorderWidth: Edges{Bottom: if p.HighContrast { 2.0 } else { 1.0 }},
            BorderColor: Edges[Color]{Bottom: p.LineStrong},
            Padding: Edges{Right: 16.0},
            Gap: 16.0,
            Ui.Scanlines(p),
            Ui.UnitBadge(p, "01", "Oahu", "AUDIO", 96.0),
            Column{
                Gap: 3.0,
                FlexShrink: 0.0,
                Ui.Caps("Account", p.Muted, 12.0),
                if signedIn { Ui.Plate(p, PlateState.Nominal, "Signed in") } else { Ui.Plate(p, PlateState.Standby, "Signed out") },
            },
            Ui.VDivider(p, 32.0),
            accountBlock,
            Ui.Spacer(),
            right,
        }
    }

    private func AccountPopover() Blob {
        if !vm.IsSignedIn {
            return Container{Display: Display.None}
        }
        return Popover{
            Key: "account",
            Open: accountOpen,
            Anchor: accountAnchor,
            Placement: PortalPlacement.BottomEnd,
            DismissOnOutsideClick: true,
            AccessibilityName: "Account",
            OnOpenChange: (next bool) -> {
                accountOpen = next
            },
            Style: Style{BackgroundColor: p.Surface, BorderColor: p.LineStrong, BorderWidth: if p.HighContrast { 2.0 } else { 1.0 }, Padding: 0.0},
            Content: Column{
                Width: 300.0,
                Row{
                    Padding: 16.0,
                    Gap: 12.0,
                    AlignItems: AlignItems.Center,
                    Container{
                        Width: 44.0,
                        Height: 44.0,
                        FlexShrink: 0.0,
                        AlignItems: AlignItems.Center,
                        JustifyContent: JustifyContent.Center,
                        BackgroundColor: p.Accent,
                        Ui.Display(vm.ProfileInitial, p.OnAccent, 26.0),
                    },
                    Column{
                        Gap: 2.0,
                        MinWidth: 0.0,
                        FlexShrink: 1.0,
                        Ui.Line(vm.ProfileDisplayName, p.Ink, 15.0, 600.0),
                        Ui.Mono(vm.ProfileSubtitle.Replace(" • ", " · "), p.Muted, 12.0),
                    },
                },
                Ui.Divider(p),
                Column{
                    Padding: 16.0,
                    Gap: 12.0,
                    Ui.Body("Stored credentials for this account are kept on this device. Signing out removes them.", p.Muted, 13.0),
                    Row{
                        Gap: 8.0,
                        Ui.Spacer(),
                        Ui.Btn(p, "Sign out", Ui.Async(() -> {
                            accountOpen = false
                            return vm.SignOutAsync()
                        }), BtnKind.Danger, vm.IsBusy, Icons.SignOut),
                    },
                },
            },
        }
    }

    // ---- nav rail ---------------------------------------------------------------

    private func NavRail() Blob {
        let rail = Column{
            Width: 96.0,
            FlexShrink: 0.0,
            BackgroundColor: p.Bg,
            BorderWidth: Edges{Right: 1.0},
            BorderColor: Edges[Color]{Right: p.Line},
            Padding: Edges{Top: 8.0},
            Gap: 2.0,
            AccessibilityName: "Sections",
        }
        rail.Add(NavItem("library", "01", "Library", Icons.Library, if library.Books.Count > 0 { library.Books.Count.ToString() } else { nil }))
        rail.Add(NavItem("downloads", "02", "Downloads", Icons.Download, if downloads.QueuedCount > 0 { downloads.QueuedCount.ToString() } else { nil }))
        rail.Add(Ui.Spacer())
        rail.Add(NavItem("settings", "03", "Settings", Icons.Settings, nil))
        rail.Add(NavItem("about", "04", "About", Icons.About, nil))
        rail.Add(Container{Height: 8.0})
        return rail
    }

    private func NavItem(id string, index string, label string, icon VectorPath, badge string?) Blob {
        let active = page == id
        let fg = if active { p.Accent } else { p.Muted }
        let item = Button{
            Key: id,
            OnClick: () -> Go(id),
            Height: 66.0,
            Width: Length.Percent(100.0),
            AlignItems: AlignItems.Center,
            JustifyContent: JustifyContent.Center,
            Gap: 5.0,
            FlexDirection: FlexDirection.Column,
            BackgroundColor: if active { p.Surface2 } else { Color.Transparent },
            BorderStartWidth: 3.0,
            BorderStartColor: if active { p.Accent } else { Color.Transparent },
            HoverStyle: Style{BackgroundColor: p.Surface2},
            FocusStyle: Style{OutlineWidth: 2.0, OutlineOffset: -2.0, OutlineColor: p.Accent},
            Cursor: Cursor.Pointer,
            AccessibilityName: if let b = badge { "${label}, ${b}" } else { label },
            Text{
                Position: PositionType.Absolute,
                Top: 5.0,
                Left: 8.0,
                Content: index,
                FontFamily: Fonts.Mono,
                FontSize: 9.5,
                Color: if active { p.Accent } else { p.Disabled },
                TextWrap: TextWrap.NoWrap,
            },
            Ui.Icon(icon, 22.0, fg),
            Ui.Caps(label, if active { p.Ink } else { p.Muted }, 12.0, if active { 600.0 } else { 500.0 }),
        }
        if let b = badge {
            item.Add(Container{
                Position: PositionType.Absolute,
                Top: 6.0,
                Left: 56.0,
                MinWidth: 18.0,
                Height: 16.0,
                Padding: Edges(0.0, 4.0),
                AlignItems: AlignItems.Center,
                JustifyContent: JustifyContent.Center,
                BackgroundColor: p.Surface2,
                BorderWidth: 1.0,
                BorderColor: p.LineStrong,
                Text{Content: b, FontFamily: Fonts.Mono, FontSize: 11.0, Color: p.Ink, TextWrap: TextWrap.NoWrap},
            })
        }
        return item
    }

    // ---- job dock -----------------------------------------------------------------

    private func JobDock() Blob {
        let dock = Row{
            Height: 52.0,
            FlexShrink: 0.0,
            AlignItems: AlignItems.Center,
            Gap: 14.0,
            Padding: Edges(0.0, 16.0),
            BackgroundColor: p.Surface,
            BorderWidth: Edges{Top: if p.HighContrast { 2.0 } else { 1.0 }},
            BorderColor: Edges[Color]{Top: p.LineStrong},
            Accessibility: Accessibility{Role: AccessibilityRole.Status, Name: if downloads.IsRunning { downloads.OverallStatusText } else { vm.StatusMessage }},
        }
        if downloads.IsRunning {
            let fraction = downloads.OverallProgress
            dock.Add(Ui.Plate(p, PlateState.Busy, "Busy"))
            dock.Add(Text{Content: if downloads.CancelRequested { "Cancelling" } else { "Downloading" }, FontSize: 14.0, FontWeight: 600.0, Color: p.Ink, TextWrap: TextWrap.NoWrap, FlexShrink: 0.0})
            dock.Add(Container{
                Width: 220.0,
                FlexShrink: 0.0,
                FlexDirection: FlexDirection.Row,
                Ui.LevelBar(p, fraction, 20, 12.0),
            })
            dock.Add(Text{
                Content: "${int32(fraction * 100.0),3}%",
                FontFamily: Fonts.Mono,
                FontSize: 13.0,
                Color: p.Ink,
                Width: 44.0,
                FlexShrink: 0.0,
                TextWrap: TextWrap.NoWrap,
            })
            dock.Add(Text{Content: downloads.OverallStatusText, FontFamily: Fonts.Mono, FontSize: 12.0, Color: p.Muted, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis, Flex: 1.0, MinWidth: 0.0})
            dock.Add(Ui.Btn(p, if downloads.CancelRequested { "Cancelling…" } else { "Cancel" }, () -> downloads.Cancel(), BtnKind.Secondary, downloads.CancelRequested, Icons.Close))
        } else {
            let tone = vm.StatusTone
            dock.Add(Ui.Plate(p, Plate(tone), ToneWord(tone)))
            dock.Add(Text{
                Content: vm.StatusMessage,
                FontSize: 14.0,
                Color: p.Ink,
                Flex: 1.0,
                MinWidth: 0.0,
                TextWrap: TextWrap.NoWrap,
                TextTrimming: TextTrimming.Ellipsis,
            })
        }
        dock.Add(Ui.VDivider(p, 28.0))
        dock.Add(Text{
            Content: "${library.Books.Count} books · ${downloads.QueuedCount} queued",
            FontFamily: Fonts.Mono,
            FontSize: 12.0,
            Color: p.Muted,
            TextWrap: TextWrap.NoWrap,
            FlexShrink: 0.0,
        })
        return dock
    }

    // ---- toasts ---------------------------------------------------------------------

    /// Each toast closes itself after four seconds (not in snapshot mode).
    private func ScheduleNoticeDismissal() {
        if SnapshotMode {
            return
        }
        for n in vm.Notices {
            if scheduledNotices.Add(n.Id) {
                let id = n.Id
                let _ = Task.Delay(4000).ContinueWith((t Task) -> {
                    vm.Ui.Run(() -> vm.DismissNotice(id))
                })
            }
        }
    }

    private func Toasts() Blob {
        if vm.Notices.Count == 0 {
            return Container{Display: Display.None}
        }
        let stack = Column{
            Position: PositionType.Absolute,
            Right: 20.0,
            Top: 72.0,
            Width: 360.0,
            Gap: 8.0,
        }
        for n in vm.Notices {
            let id = n.Id
            let fg = Ui.PlateColor(p, Plate(n.Tone))
            stack.Add(Row{
                Key: "notice-${id}",
                Gap: 10.0,
                Padding: 12.0,
                AlignItems: AlignItems.Start,
                BackgroundColor: p.Surface,
                BorderWidth: if p.HighContrast { 2.0 } else { 1.0 },
                BorderColor: p.LineStrong,
                BorderStartWidth: 3.0,
                BorderStartColor: fg,
                Accessibility: Accessibility{Role: AccessibilityRole.Status, Name: n.Title + ": " + n.Message},
                Ui.Icon(Ui.PlateIcon(Plate(n.Tone)), 18.0, fg),
                Column{
                    Gap: 3.0,
                    Flex: 1.0,
                    MinWidth: 0.0,
                    Ui.Caps(n.Title, fg, 13.0, 600.0),
                    Ui.Body(n.Message, p.Ink, 13.0),
                },
                Button{
                    OnClick: () -> vm.DismissNotice(id),
                    Width: 24.0,
                    Height: 24.0,
                    FlexShrink: 0.0,
                    AlignItems: AlignItems.Center,
                    JustifyContent: JustifyContent.Center,
                    HoverStyle: Style{BackgroundColor: p.Hover},
                    AccessibilityName: "Dismiss",
                    Cursor: Cursor.Pointer,
                    Ui.Icon(Icons.Close, 14.0, p.Muted),
                },
            })
        }
        return stack
    }

    // ---- busy overlay ---------------------------------------------------------------

    private func Scrim(content Blob) Blob -> Container{
        Position: PositionType.Absolute,
        Top: 0.0,
        Left: 0.0,
        Right: 0.0,
        Bottom: 0.0,
        AlignItems: AlignItems.Center,
        JustifyContent: JustifyContent.Center,
        BackgroundColor: if p.Dark { Color.Rgba(0, 0, 0, 170) } else { Color.Rgba(26, 23, 20, 110) },
        content,
    }

    private func BusyOverlay() Blob {
        return Scrim(Container{
            Width: 420.0,
            Ui.Panel(p, "Working", "System", Column{
                Padding: 20.0,
                Gap: 14.0,
                Accessibility: Accessibility{Role: AccessibilityRole.Status, Name: vm.StatusMessage},
                Row{
                    Gap: 10.0,
                    AlignItems: AlignItems.Center,
                    Ui.Plate(p, PlateState.Busy, "Busy"),
                    Text{Content: vm.StatusMessage, FontSize: 15.0, Color: p.Ink, Flex: 1.0, MinWidth: 0.0},
                },
                Row(){
                    if ReducedMotion || SnapshotMode {
                        Ui.LevelBar(p, nil, 24, 12.0)
                    } else {
                        SweepProps{P: p, Key: "busy-sweep"}
                    },
                },
            }, nil, false, nil, "00", "稼働", true),
        })
    }
}

/// Indeterminate progress: a slow segment sweep with phosphor bloom. Mounted only
/// when the OS allows motion; reduced motion shows the static hatched bar instead.
data struct SweepProps {
    var P Palette
    var Key string?
}

func operator implicit(value SweepProps) Blob -> Cell.Mount[SweepProps, SweepBar](value, value.Key)

class SweepBar : Cell[SweepProps] {
    private var phase int32 = 0

    protected override func Mounted() {
        let _ = Every(100.0, () -> {
            phase = (phase + 1) % 26
        })
    }

    protected override func Build() Blob {
        let p = Props.P
        let at = phase
        let glow = Ui.GlowEnabled(p)
        return Shape{
            Height: 12.0,
            Flex: 1.0,
            Draw: (painter Painter, size LayoutSize) -> {
                let segments = 20
                let gap = 2.0
                let w = (size.Width - gap * float64(segments - 1)) / float64(segments)
                for i in 0 ... segments {
                    let d = at - 3 - i
                    let lit = d >= 0 && d < 4
                    if lit {
                        let a = 1.0 - float64(d) * 0.22
                        if glow {
                            painter.Fill = Paint(p.Accent.WithAlpha(a * 0.22))
                            painter.Rect(float64(i) * (w + gap) - 1.0, -1.5, w + 2.0, size.Height + 3.0)
                        }
                        painter.Fill = Paint(if d == 0 { Color.Lerp(p.Accent, Color.Hex(0xFFFFFF), 0.3) } else { p.Accent.WithAlpha(a) })
                    } else {
                        painter.Fill = Paint(p.Surface2)
                    }
                    painter.Rect(float64(i) * (w + gap), 0.0, w, size.Height)
                }
            },
            AccessibilityName: "In progress",
        }
    }
}

/// Live animated Evangelion phase oscilloscope for active downloads.
data struct WaveformProps {
    var P Palette
    var Progress float64
    var Active bool
    var Height float64
    var Key string?
}

func operator implicit(value WaveformProps) Blob -> Cell.Mount[WaveformProps, WaveformCell](value, value.Key)

class WaveformCell : Cell[WaveformProps] {
    private var phase int32 = 0

    protected override func Mounted() {
        let _ = Every(120.0, () -> {
            if Props.Active {
                phase = (phase + 1) % 180
            }
        })
    }

    protected override func Build() Blob -> Ui.Waveform(Props.P, Props.Progress, Props.Active, phase, Props.Height)
}
