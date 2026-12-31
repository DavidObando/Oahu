package Oahu.Presentation

import Oahu.Aux
import Oahu.Aux.Logging
import Oahu.Core
import System
import System.IO
import System.Text.Json
import System.Text.Json.Serialization.Metadata
import System.Threading
import System.Threading.Tasks

/// The desktop app's `usersettings.json` (shared with oahu-cli, which mirrors
/// this shape in `OahuUserSettings`). Any change is saved right away.
class UserSettings : IUserSettings, IInitSettings {
    private var _downloadSettings DownloadSettings? = DownloadSettings()

    prop DownloadSettings DownloadSettings? {
        get {
            return _downloadSettings
        }
        set {
            _downloadSettings = value
        }
    }

    private var _configSettings ConfigSettings = ConfigSettings()

    prop ConfigSettings ConfigSettings {
        get {
            return _configSettings
        }
        set {
            _configSettings = value
        }
    }

    private var _exportSettings ExportSettings? = ExportSettings()

    prop ExportSettings ExportSettings? {
        get {
            return _exportSettings
        }
        set {
            _exportSettings = value
        }
    }

    func Init() {
        DownloadSettings ??= DownloadSettings()
        ExportSettings ??= ExportSettings()
        SettingsDefaults.ApplyDefaults(DownloadSettings, ExportSettings)
        this.DownloadSettings!!.ChangedSettings -= OnChangedSettings
        this.ConfigSettings.ChangedSettings -= OnChangedSettings
        this.ExportSettings!!.ChangedSettings -= OnChangedSettings
        this.DownloadSettings!!.ChangedSettings += OnChangedSettings
        this.ConfigSettings.ChangedSettings += OnChangedSettings
        this.ExportSettings!!.ChangedSettings += OnChangedSettings
    }

    private func OnChangedSettings(sender object, e EventArgs) {
        let _ = this.Save()
    }
}

/// Desktop-only preferences, kept apart from `usersettings.json` so oahu-cli
/// (which rewrites that file) never drops them.
class UiPreferences {
    /// "system" (follow the OS), "deck", "daylight", "unit01", "unit02", or "mono".
    private var theme string = "system"

    prop Theme string {
        get { return theme }
        set { theme = value ?? "system" }
    }

    /// Show subtle Japanese telemetry micro-tags alongside panel/section chrome.
    private var bilingualTags bool = true

    prop BilingualTags bool {
        get { return bilingualTags }
        set { bilingualTags = value }
    }

    shared {
        func NormalizeTheme(value string?) string {
            return switch value {
                case "deck", "daylight", "unit01", "unit02", "mono": value
                default: "system"
            }
        }
    }
}

/// Loads and saves (cref:UiPreferences) as `ui-settings.json`. Writes are
/// serialized and go through a unique temporary file, then an atomic move,
/// so concurrent saves never collide and a crash never leaves half a file.
class UiSettingsStore {
    private let path string
    private let gate SemaphoreSlim = SemaphoreSlim(1, 1)
    private var current UiPreferences = UiPreferences()

    init(path string) {
        this.path = path
    }

    prop Path string -> path
    prop Current UiPreferences -> current

    shared {
        /// The store in Oahu's settings folder.
        func Default() UiSettingsStore -> UiSettingsStore(System.IO.Path.Combine(ApplEnv.SettingsDirectory, "ui-settings.json"))

        private let Options JsonSerializerOptions = JsonSerializerOptions{
            WriteIndented: true,
            TypeInfoResolver: PresentationJsonContext.Default
        }
    }

    private func PreferencesInfo() JsonTypeInfo[UiPreferences] -> cast[JsonTypeInfo[UiPreferences]](
        Options.GetTypeInfo(typeof(UiPreferences))
    )

    /// Read the file; the defaults when it is missing or unreadable.
    func Load() UiPreferences {
        var loaded UiPreferences? = nil
        try {
            if File.Exists(path) {
                loaded = JsonSerializer.Deserialize(File.ReadAllText(path), PreferencesInfo())
            }
        } catch (Exception) {
            loaded = nil
        }
        current = loaded ?? UiPreferences()
        current.Theme = UiPreferences.NormalizeTheme(current.Theme)
        return current
    }

    async func SaveAsync() {
        await gate.WaitAsync()
        let tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp"
        var failure Exception? = nil
        try {
            let dir = System.IO.Path.GetDirectoryName(path)
            if !string.IsNullOrEmpty(dir) {
                Directory.CreateDirectory(dir)
            }
            await File.WriteAllTextAsync(tmp, JsonSerializer.Serialize(current, PreferencesInfo()))
            File.Move(tmp, path, true)
        } catch (e Exception) {
            failure = e
        }
        // Clean up outside the try (see gsharp#6476): never rely on finally here.
        if failure != nil && File.Exists(tmp) {
            try {
                File.Delete(tmp)
            } catch (Exception) {
            }
        }
        gate.Release()
        if let f = failure {
            Log(1, this, () -> "saving UI settings failed: " + f.Message)
        }
    }
}
