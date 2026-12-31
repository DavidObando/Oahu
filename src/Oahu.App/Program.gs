package Oahu.App

import Goo
import Goo.Embedding
import Oahu.Aux
import Oahu.Aux.Logging
import Oahu.BooksDatabase
import Oahu.CommonTypes
import Oahu.Core
import Oahu.Presentation
import Oahu.SystemManagement
import System
import System.Globalization
import System.IO

/// Oahu's entry point: `--smoke-test`, the UI snapshot mode
/// (OAHU_UI_SNAPSHOT_DIR), then the Goo window.
func Main(args []string) int32 {
    if Array.IndexOf(args, "--smoke-test") >= 0 {
        return Program.RunSmokeTest()
    }
    CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture
    Application.Configure("Oahu", ShellViewModel.VersionText(), "io.github.davidobando.oahu")
    let fonts = Fonts.Register()
    let snapshotDir = Environment.GetEnvironmentVariable("OAHU_UI_SNAPSHOT_DIR")
    var snapshotData string? = nil
    var vm ShellViewModel
    var uiStore UiSettingsStore
    if let dir = snapshotDir {
        // Snapshot mode: fixture data only. Oahu's data folder points at a new
        // temporary directory, and nothing reads real settings or profiles.
        let data = Path.Combine(Path.GetTempPath(), "oahu-snapshot-" + Guid.NewGuid().ToString("N"))
        Directory.CreateDirectory(data)
        ApplEnv.OverrideLocalDirectoryRoot(data)
        snapshotData = data
        uiStore = UiSettingsStore(Path.Combine(data, "ui-settings.json"))
        let settings = UserSettings()
        settings.DownloadSettings!!.DownloadDirectory = Path.Combine(data, "Downloads")
        settings.ExportSettings!!.ExportDirectory = Path.Combine(data, "Exports")
        vm = ShellViewModel(FixtureBackend(), settings, uiStore, SnapshotShellLauncher())
        Console.WriteLine("Snapshot mode: writing to " + dir)
    } else {
        Log(1, "Program", () -> "${ApplEnv.ApplName} ${ApplEnv.AssemblyVersion}")
        Logging.Level = 3
        Logging.InstantFlush = true
        let settings = SettingsManager.GetUserSettings(PresentationJsonContext.UserSettingsInfo)!!
        let client = AudibleClient(settings.ConfigSettings, settings.DownloadSettings, Program.HardwareIdProvider())
        uiStore = UiSettingsStore(UiSettingsStore.Default())
        vm = ShellViewModel(CoreBackend(client, settings), settings, uiStore)
    }
    let _ = uiStore.Load()
    let shell = Shell(vm, fonts, snapshotDir)
    let window = Window{
        Title: "Oahu",
        Size: LayoutSize(1320.0, 840.0),
        MinSize: LayoutSize(960.0, 640.0),
        Theme: Palettes.BuildTheme(Palettes.Deck(false), fonts),
        Root: shell,
    }
    window.OnClosing = () -> shell.OnWindowClosing()
    if Environment.GetEnvironmentVariable("OAHU_GOO_A11Y") != "0" && NativeAccessibilityAdapter.IsAvailable {
        window.AccessibilityAdapter = NativeAccessibilityAdapter()
    }
    Application.Run(window)
    if let data = snapshotData {
        try {
            Directory.Delete(data, true)
        } catch (Exception) {
        }
    }
    return 0
}

class Program {
    shared {
        /// `Oahu --smoke-test`: start the book database in a temporary folder.
        func RunSmokeTest() int32 {
            let directory = Path.Combine(Path.GetTempPath(), "oahu-app-smoke-" + Guid.NewGuid().ToString("N"))
            var ok = false
            try {
                ok = LibraryDatabase.StartupAsync(directory, "smoke.db").GetAwaiter().GetResult()
            } catch (e Exception) {
                Console.Error.WriteLine("Smoke test failed: " + e.Message)
            }
            if Directory.Exists(directory) {
                try {
                    Directory.Delete(directory, true)
                } catch (Exception) {
                }
            }
            return if ok { 0 } else { 1 }
        }

        func HardwareIdProvider() IHardwareIdProvider {
            if OperatingSystem.IsWindows() {
                return WinHardwareIdProvider()
            }
            if OperatingSystem.IsMacOS() {
                return MacHardwareIdProvider()
            }
            if OperatingSystem.IsLinux() {
                return LinuxHardwareIdProvider()
            }
            throw PlatformNotSupportedException()
        }
    }
}

/// Snapshot mode never opens anything on the desktop.
class SnapshotShellLauncher : IShellLauncher {
    func OpenUrl(url string) {
    }

    func OpenFolder(path string) {
    }
}
