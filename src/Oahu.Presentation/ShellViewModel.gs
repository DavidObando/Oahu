package Oahu.Presentation

import CommunityToolkit.Mvvm.ComponentModel
import Oahu.Aux
import Oahu.Aux.Extensions
import Oahu.Aux.Logging
import Oahu.BooksDatabase
import Oahu.Common.Util
import Oahu.Core
import System
import System.Collections.Generic
import System.Linq
import System.Reflection
import System.Threading
import System.Threading.Tasks

/// The root view model: startup, the signed-in account, sign-in and
/// sign-out, library refresh, the download pipeline, toasts and the theme.
///
///   ShellViewModel ── IOahuBackend (Oahu.Core, or a fake), UserSettings, UiThread
///     ├─ Library    filter, sort, check boxes, detail       (→ queue downloads, refresh)
///     ├─ Downloads  queue, run/cancel, progress              (→ pipeline here)
///     ├─ Settings   download/export/config settings
///     └─ Wizard     the setup wizard while it is open
class ShellViewModel : ObservableObject {
    private let backend IOahuBackend
    private let userSettings UserSettings
    private let uiStore UiSettingsStore?
    private let shell IShellLauncher
    private let ui UiThread = UiThread()
    private let library LibraryViewModel
    private let downloads DownloadsViewModel
    private let settings SettingsViewModel
    private var databaseInitialized bool = false
    private var cts CancellationTokenSource? = nil
    private var noticeId int64 = 0

    init(backend IOahuBackend, userSettings UserSettings, uiStore UiSettingsStore? = nil, shell IShellLauncher? = nil) {
        this.backend = backend
        this.userSettings = userSettings
        this.uiStore = uiStore
        this.shell = shell ?? SystemShellLauncher()
        userSettings.DownloadSettings ??= DownloadSettings()
        userSettings.ExportSettings ??= ExportSettings()
        library = LibraryViewModel(this.shell)
        library.SetDownloadSettings(userSettings.DownloadSettings)
        downloads = DownloadsViewModel()
        settings = SettingsViewModel(userSettings.DownloadSettings!!, userSettings.ExportSettings!!, userSettings.ConfigSettings)
        library.DownloadRequested = (books IReadOnlyList[BookItem]) -> QueueForDownload(books)
        library.RefreshRequested = () -> {
            let _ = RefreshLibraryAsync()
        }
        downloads.Runner = (items IReadOnlyList[DownloadItem]) -> RunPipelineAsync(items)
        downloads.Canceller = () -> cts?.Cancel()
    }

    prop Library LibraryViewModel -> library
    prop Downloads DownloadsViewModel -> downloads
    prop Settings SettingsViewModel -> settings
    prop Shell IShellLauncher -> shell
    prop UserSettings UserSettings -> userSettings

    /// Runs an action on the UI thread; the front-end sets `Ui.Post`.
    prop Ui UiThread -> ui

    private var prompts IUserPrompts? = nil
    /// Dialogs supplied by the window; nil when headless.
    prop Prompts IUserPrompts? {
        get { return prompts }
        set {
            prompts = value
            settings.Prompts = value
            if let w = wizard {
                w.Prompts = value
            }
        }
    }

    prop Title string -> "Oahu"

    // ---- busy state and status line ----------------------------------------------

    private var isBusy bool = false
    /// True while a blocking step runs (startup, sign-in, sign-out, refresh).
    prop IsBusy bool -> isBusy

    private var statusMessage string = "Ready"
    prop StatusMessage string -> statusMessage

    private var statusTone StatusTone = StatusTone.Info
    prop StatusTone StatusTone -> statusTone

    func SetBusy(busy bool, message string? = nil, tone StatusTone? = nil) {
        if isBusy != busy {
            isBusy = busy
            OnPropertyChanged("IsBusy")
        }
        if let m = message {
            SetStatus(m, tone ?? (if busy { StatusTone.Busy } else { StatusTone.Info }))
        }
    }

    func SetStatus(message string, tone StatusTone) {
        statusMessage = message
        statusTone = tone
        OnPropertyChanged("StatusMessage")
        OnPropertyChanged("StatusTone")
    }

    private var isInitialized bool = false
    prop IsInitialized bool -> isInitialized

    // ---- signed-in account ------------------------------------------------------------

    private var isSignedIn bool = false
    prop IsSignedIn bool -> isSignedIn

    private var profileDisplayName string = "Signed out"
    prop ProfileDisplayName string -> profileDisplayName

    private var profileSubtitle string = "Sign in to start the setup wizard."
    prop ProfileSubtitle string -> profileSubtitle

    private var profileInitial string = "?"
    prop ProfileInitial string -> profileInitial

    func SetSignedInProfile(displayName string?, givenName string?, subtitle string?) {
        profileDisplayName = if string.IsNullOrWhiteSpace(displayName) { "Audible account" } else { displayName }
        profileSubtitle = if string.IsNullOrWhiteSpace(subtitle) { "Audible account" } else { subtitle }
        profileInitial = ShellViewModel.CreateProfileInitial(givenName, profileDisplayName)
        isSignedIn = true
        ProfileChanged()
    }

    func ClearSignedInProfile() {
        profileDisplayName = "Signed out"
        profileSubtitle = "Sign in to start the setup wizard."
        profileInitial = "?"
        isSignedIn = false
        ProfileChanged()
    }

    private func ProfileChanged() {
        OnPropertyChanged("ProfileDisplayName")
        OnPropertyChanged("ProfileSubtitle")
        OnPropertyChanged("ProfileInitial")
        OnPropertyChanged("IsSignedIn")
    }

    // ---- toasts -----------------------------------------------------------------------

    private let notices List[Notice] = List[Notice]()
    /// Newest last. Front-ends show them as toasts and dismiss them after a few seconds.
    prop Notices IReadOnlyList[Notice] -> notices

    func Notify(title string, message string, tone StatusTone) Notice {
        noticeId += 1
        let n = Notice(noticeId, title, message, tone)
        notices.Add(n)
        while notices.Count > 3 {
            notices.RemoveAt(0)
        }
        OnPropertyChanged("Notices")
        return n
    }

    func DismissNotice(id int64) {
        if notices.RemoveAll((n Notice) -> n.Id == id) > 0 {
            OnPropertyChanged("Notices")
        }
    }

    // ---- theme ------------------------------------------------------------------------

    /// Saved UI theme: "system", "deck", "daylight", "unit01", "unit02", or "mono".
    prop ThemePreference string {
        get { return uiStore?.Current.Theme ?? "system" }
        set {
            guard let store = uiStore else {
                return
            }
            let v = UiPreferences.NormalizeTheme(value)
            if store.Current.Theme != v {
                store.Current.Theme = v
                OnPropertyChanged("ThemePreference")
                let _ = store.SaveAsync()
            }
        }
    }

    /// Whether to display bilingual Japanese telemetry micro-tags in chrome headers.
    prop BilingualTagsPreference bool {
        get { return uiStore?.Current.BilingualTags ?? true }
        set {
            guard let store = uiStore else {
                return
            }
            if store.Current.BilingualTags != value {
                store.Current.BilingualTags = value
                OnPropertyChanged("BilingualTagsPreference")
                let _ = store.SaveAsync()
            }
        }
    }

    // ---- setup wizard -----------------------------------------------------------------

    private var wizard ProfileWizardViewModel? = nil
    /// The open setup wizard, or nil.
    prop Wizard ProfileWizardViewModel? -> wizard

    private async func RunWizardAsync(force bool) Task[bool] {
        if !force && await backend.HasProfilesAsync() {
            Log(3, this, () -> "profiles exist, skipping wizard")
            return false
        }
        Log(3, this, () -> if force { "showing setup wizard on demand" } else { "no profiles found, showing setup wizard" })
        let vm = ProfileWizardViewModel(backend, ui, shell)
        vm.Prompts = prompts
        vm.SetSettings(userSettings.DownloadSettings, userSettings.ExportSettings)
        vm.PropertyChanged += (s object?, e System.ComponentModel.PropertyChangedEventArgs) -> OnPropertyChanged("Wizard")
        wizard = vm
        OnPropertyChanged("Wizard")
        let registered = await vm.Completion
        wizard = nil
        OnPropertyChanged("Wizard")
        // The wizard writes folders straight into the settings objects.
        SaveUserSettings()
        if !registered {
            Log(1, this, () -> "wizard: no profile was created")
            SetStatus("Warning: No profile was created. You can create one later via Settings.", StatusTone.Caution)
        }
        return registered
    }

    // ---- startup ----------------------------------------------------------------------

    async func InitializeAsync() {
        SetBusy(true, "Initializing...")
        try {
            let _ = await RunWizardAsync(false)
            await EnsureDatabaseInitializedAsync()
            await LoadActiveProfileAsync()
            isInitialized = true
            OnPropertyChanged("IsInitialized")
        } catch (ex Exception) {
            Log(1, this, () -> "init error: ${ex.Message}")
            SetBusy(false, "Initialization error: ${ex.Message}", StatusTone.Alert)
        }
    }

    private async func EnsureDatabaseInitializedAsync() {
        if databaseInitialized {
            return
        }
        SetBusy(true, "Initializing database...")
        if !await backend.InitializeDatabaseAsync() {
            throw InvalidOperationException("Database initialization failed.")
        }
        databaseInitialized = true
    }

    private async func LoadActiveProfileAsync() {
        ClearLoadedSession()
        SetBusy(true, "Loading configuration...")
        let loaded = await backend.LoadProfileAsync(userSettings.DownloadSettings?.Profile)
        guard let profile = loaded else {
            Log(3, this, () -> "no active profile loaded")
            SetBusy(false, "Sign in to start the setup wizard.", StatusTone.Standby)
            return
        }
        userSettings.DownloadSettings!!.Profile = ProfileAliasKey(profile.AliasKey)
        SaveUserSettings()
        if !profile.HasApi {
            Log(1, this, () -> "API is null after profile load — profile may be incomplete")
            ClearLoadedSession()
            SetBusy(false, "Warning: API not initialized. Profile may be incomplete.", StatusTone.Caution)
            return
        }
        SetSignedInProfile(profile.DisplayName, profile.GivenName, profile.Subtitle)
        if userSettings.DownloadSettings!!.AutoUpdateLibrary {
            SetBusy(true, "Updating library...")
            let count = await backend.SyncLibraryAsync()
            if count == nil {
                Log(1, this, () -> "Library sync failed. Check log for HTTP error details.")
                SetStatus("Warning: Library sync failed. See logs for details.", StatusTone.Caution)
            }
            SetBusy(true, "Downloading cover images...")
            await backend.DownloadCoverImagesAsync()
        }
        SetBusy(true, "Verifying downloaded files...")
        let resetCount = await backend.VerifyCompletedDownloadsAsync(userSettings.DownloadSettings!!, userSettings.ExportSettings!!)
        if resetCount > 0 {
            Log(3, this, () -> "$resetCount book(s) reset to Remote (output files missing)")
        }
        let books = await backend.GetBooksAsync()
        Log(3, this, () -> "Local books: ${books.Count}")
        library.LoadBooks(books)
        SetBusy(false, "Ready", StatusTone.Nominal)
    }

    private func ClearLoadedSession() {
        backend.ClearSession()
        library.LoadBooks(List[Book]())
        downloads.Clear()
        downloads.UpdateOverallProgress(0.0, "Idle")
        ClearSignedInProfile()
    }

    private func SaveUserSettings() {
        let _ = userSettings.Save()
    }

    // ---- sign in / out ------------------------------------------------------------------

    async func SignInAsync() {
        if isBusy {
            return
        }
        if downloads.IsRunning {
            SetStatus("Finish or cancel the current download before signing in again.", StatusTone.Caution)
            return
        }
        try {
            let registered = await RunWizardAsync(true)
            if !registered {
                SetStatus("Sign-in cancelled.", StatusTone.Standby)
            } else {
                await EnsureDatabaseInitializedAsync()
                await LoadActiveProfileAsync()
            }
        } catch (ex Exception) {
            Log(1, this, () -> "sign-in error: ${ex.Message}")
            SetBusy(false, "Sign-in error: ${ex.Message}", StatusTone.Alert)
        }
    }

    async func SignOutAsync() {
        if isBusy {
            return
        }
        if downloads.IsRunning {
            let message = "Finish or cancel the current download before signing out."
            SetStatus(message, StatusTone.Caution)
            let _ = Notify("Sign-out unavailable", message, StatusTone.Caution)
            return
        }
        try {
            SetBusy(true, "Signing out...")
            if !await backend.RemoveAllProfilesAsync() {
                throw InvalidOperationException("One or more stored profiles could not be removed.")
            }
            userSettings.DownloadSettings!!.Profile = nil
            SaveUserSettings()
            ClearLoadedSession()
            SetBusy(false, "Signed out. Use Sign in to start the setup wizard.", StatusTone.Standby)
            let _ = Notify("Signed out", "Stored credentials were removed from this device.", StatusTone.Info)
        } catch (ex Exception) {
            Log(1, this, () -> "sign-out error: ${ex.Message}")
            SetBusy(false, "Sign-out error: ${ex.Message}", StatusTone.Alert)
        }
    }

    // ---- library refresh ----------------------------------------------------------------

    async func RefreshLibraryAsync() {
        if !isSignedIn || library.IsRefreshing || isBusy {
            Log(3, this, () -> "Refresh requested but no active profile/API, or busy.")
            return
        }
        library.IsRefreshing = true
        try {
            SetBusy(true, "Refreshing library...")
            let count = await backend.SyncLibraryAsync()
            if count == nil {
                Log(1, this, () -> "Library refresh returned null — API call likely failed.")
                SetStatus("Warning: Library refresh failed. See logs for details.", StatusTone.Caution)
            }
            SetBusy(true, "Downloading cover images...")
            await backend.DownloadCoverImagesAsync()
            library.LoadBooks(await backend.GetBooksAsync())
            SetBusy(false, "Ready", StatusTone.Nominal)
        } catch (ex Exception) {
            Log(1, this, () -> "Library refresh error: ${ex.Message}")
            SetBusy(false, "Refresh error: ${ex.Message}", StatusTone.Alert)
        }
        library.IsRefreshing = false
    }

    // ---- downloads ------------------------------------------------------------------------

    private func QueueForDownload(books IReadOnlyList[BookItem]) {
        Log(3, this, () -> "download requested for ${books.Count} book(s)")
        for b in books {
            let _ = downloads.AddConversion(b.Book)
        }
        SetStatus("${downloads.QueuedCount} book(s) queued for download.", StatusTone.Info)
    }

    /// The download → decrypt → (export) pipeline over the queued items.
    private async func RunPipelineAsync(items IReadOnlyList[DownloadItem]) {
        let source = CancellationTokenSource()
        cts = source
        let conversions = items.Select((i DownloadItem) -> i.Book.Conversion).Where((c Conversion?) -> c != nil).Select((c Conversion?) -> c!!).ToList()
        if conversions.Count == 0 {
            SetStatus("No downloadable items in queue.", StatusTone.Caution)
            cts = nil
            source.Dispose()
            return
        }
        let lookup = Dictionary[string, DownloadItem]()
        for i in items {
            lookup[i.Asin] = i
        }
        let total = conversions.Count
        var completed = 0
        let downloadPermille = Dictionary[string, int32]()
        let decryptPercent = Dictionary[string, int32]()
        let itemProgress = Dictionary[string, float64]()
        let updateOverall = () -> {
            let overall = if total > 0 { itemProgress.Values.Sum() / float64(total) } else { 0.0 }
            downloads.UpdateOverallProgress(overall, "Processing $completed of $total...")
        }
        let progress = UiProgress[ProgressMessage](ui, (msg ProgressMessage) -> {
            if let inc = msg.IncItem {
                completed += inc
            }
            if let asin = msg.Asin {
                if lookup.TryGetValue(asin, out var item) {
                    // Download is the first half of an item's bar, decryption the second.
                    if let permille = msg.IncStepsPerMille {
                        let acc = downloadPermille.GetValueOrDefault(asin) + permille
                        downloadPermille[asin] = acc
                        let p = Math.Min(float64(acc) / 1000.0, 1.0) * 0.5
                        itemProgress[asin] = p
                        item.UpdateProgress(p)
                    }
                    if let percent = msg.IncStepsPerCent {
                        let acc = decryptPercent.GetValueOrDefault(asin) + percent
                        decryptPercent[asin] = acc
                        let p = 0.5 + Math.Min(float64(acc) / 100.0, 1.0) * 0.5
                        itemProgress[asin] = p
                        item.UpdateProgress(p)
                    }
                }
            }
            updateOverall()
        })
        let onStateChanged = (conv Conversion) -> {
            ui.Run(() -> OnConversionState(conv, lookup, itemProgress))
        }
        SetStatus("Downloading...", StatusTone.Busy)
        try {
            await backend.RunDownloadsAsync(conversions, progress, onStateChanged, source.Token)
            if source.IsCancellationRequested {
                SetStatus("Download cancelled.", StatusTone.Standby)
            } else {
                SetStatus("Download complete.", StatusTone.Nominal)
            }
        } catch (OperationCanceledException) {
            SetStatus("Download cancelled.", StatusTone.Standby)
        } catch (ex Exception) {
            Log(1, this, () -> "pipeline error: ${ex.Message}")
            SetStatus("Download error: ${ex.Message}", StatusTone.Alert)
        }
        // Cleanup after the try, not in finally (gsharp#6476).
        cts = nil
        source.Dispose()
        for kvp in lookup {
            kvp.Value.UpdateState(kvp.Value.Book.Conversion?.State ?? EConversionState.Unknown)
        }
        downloads.UpdateOverallProgress(1.0, "Finished")
        library.Touch()
    }

    private func OnConversionState(conv Conversion, lookup Dictionary[string, DownloadItem], itemProgress Dictionary[string, float64]) {
        guard let book = conv.Book else {
            return
        }
        guard let asin = book.Asin else {
            return
        }
        if !lookup.TryGetValue(asin, out var item) {
            return
        }
        item.UpdateState(conv.State)
        library.Touch()
        if BookItem.IsDone(conv.State) {
            itemProgress[asin] = 1.0
            item.UpdateProgress(1.0)
            let title = book.Title ?? asin
            let what = if conv.State == EConversionState.Exported { "downloaded and exported" } else { "downloaded and decrypted" }
            let _ = Notify("Download complete", "\"$title\" has been $what.", StatusTone.Nominal)
            let _ = downloads.RemoveConversion(asin)
            let _ = lookup.Remove(asin)
        }
    }

    // ---- shutdown -----------------------------------------------------------------------

    /// Cancel a running download and wait for it to stop.
    async func ShutdownAsync() {
        if let source = cts {
            source.Cancel()
        }
        var waited = 0
        while downloads.IsRunning && waited < 50 {
            await Task.Delay(100)
            waited += 1
        }
    }

    shared {
        func CreateProfileInitial(givenName string?, displayName string) string {
            let source = if !string.IsNullOrWhiteSpace(givenName) { givenName } else { displayName }
            if string.IsNullOrWhiteSpace(source) {
                return "?"
            }
            return char.ToUpperInvariant(source.Trim()[0]).ToString()
        }

        /// The app version without the commit suffix.
        func VersionText() string {
            let assembly = Assembly.GetEntryAssembly() ?? typeof(ShellViewModel).Assembly
            let attribute = assembly.GetCustomAttribute[AssemblyInformationalVersionAttribute]()
            let text = attribute?.InformationalVersion ?? assembly.GetName().Version?.ToString() ?? "0.0"
            let plus = text.IndexOf('+')
            return if plus > 0 { text.Substring(0, plus) } else { text }
        }
    }
}
