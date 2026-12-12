package Oahu.Presentation.Tests

import Oahu.BooksDatabase
import Oahu.Presentation
import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Threading.Tasks
import Xunit

class ShellViewModelTests {
    @Fact
    async func Startup_With_A_Profile_Loads_The_Library() {
        let backend = FixtureBackend()
        let vm = Make.Shell(backend)
        await vm.InitializeAsync()
        Assert.True(vm.IsInitialized)
        Assert.False(vm.IsBusy)
        Assert.True(vm.IsSignedIn)
        Assert.Equal("Sample Listener", vm.ProfileDisplayName)
        Assert.Equal("S", vm.ProfileInitial)
        Assert.Equal(12, vm.Library.Books.Count)
        Assert.Equal("Ready", vm.StatusMessage)
        Assert.Equal(StatusTone.Nominal, vm.StatusTone)
        Assert.Null(vm.Wizard)
        Assert.Equal(
            []string{"HasProfiles", "InitializeDatabase", "ClearSession", "LoadProfile", "SyncLibrary", "DownloadCovers", "VerifyDownloads"},
            backend.Calls.ToArray())
    }

    @Fact
    async func Startup_Skips_The_Sync_When_Auto_Update_Is_Off() {
        let backend = FixtureBackend()
        let vm = Make.Shell(backend)
        vm.UserSettings.DownloadSettings!!.AutoUpdateLibrary = false
        await vm.InitializeAsync()
        Assert.DoesNotContain("SyncLibrary", backend.Calls)
        Assert.Equal(12, vm.Library.Books.Count)
    }

    @Fact
    async func A_Failed_Sync_Leaves_A_Caution_But_Still_Loads() {
        let backend = FixtureBackend()
        backend.SyncSucceeds = false
        let vm = Make.Shell(backend)
        let log = List[string]()
        vm.PropertyChanged += (s object?, e System.ComponentModel.PropertyChangedEventArgs) -> {
            if e.PropertyName == "StatusMessage" {
                log.Add(vm.StatusMessage)
            }
        }
        await vm.InitializeAsync()
        Assert.Contains("Warning: Library sync failed. See logs for details.", log)
        Assert.Equal(12, vm.Library.Books.Count)
    }

    @Fact
    async func Without_A_Profile_The_Wizard_Opens_And_Closing_It_Leaves_Signed_Out() {
        let backend = FixtureBackend(false)
        let vm = Make.Shell(backend)
        let init = vm.InitializeAsync()
        Assert.NotNull(vm.Wizard)
        Assert.True(vm.IsBusy)
        vm.Wizard!!.Cancel()
        await init
        Assert.Null(vm.Wizard)
        Assert.False(vm.IsSignedIn)
        Assert.False(vm.IsBusy)
        Assert.Equal("Sign in to start the setup wizard.", vm.StatusMessage)
        Assert.Empty(vm.Library.Books)
    }

    @Fact
    async func Signing_In_Through_The_Wizard_Loads_The_Account() {
        let backend = FixtureBackend(false)
        let vm = Make.Shell(backend)
        let init = vm.InitializeAsync()
        let wizard = vm.Wizard!!
        wizard.Next()
        wizard.EmailInput = "listener@example.invalid"
        wizard.PasswordInput = "not-a-real-password"
        await wizard.SubmitDirectLoginAsync()
        Assert.Equal(2, wizard.CurrentStep)
        wizard.Next()
        wizard.Next()
        wizard.Next()
        Assert.True(wizard.IsComplete)
        wizard.Finish()
        await init
        Assert.True(vm.IsSignedIn)
        Assert.Equal(12, vm.Library.Books.Count)
    }

    @Fact
    async func Queue_And_Run_Downloads_Updates_States_And_Notifies() {
        let backend = FixtureBackend()
        let vm = Make.Shell(backend)
        await vm.InitializeAsync()
        vm.Library.SetSelection([]string{"B0FIX00002", "B0FIX00009"})
        vm.Library.QueueSelected()
        Assert.Equal(2, vm.Downloads.QueuedCount)
        Assert.Equal("2 book(s) queued for download.", vm.StatusMessage)
        await vm.Downloads.RunAsync()
        Assert.False(vm.Downloads.IsRunning)
        Assert.Equal(0, vm.Downloads.QueuedCount)
        Assert.Equal("Download complete.", vm.StatusMessage)
        Assert.Equal(1.0, vm.Downloads.OverallProgress)
        Assert.Equal(2, vm.Notices.Count)
        Assert.All(vm.Notices, (n Notice) -> Assert.Equal("Download complete", n.Title))
        let moby = vm.Library.Books.First((b BookItem) -> b.Asin == "B0FIX00002")
        Assert.Equal(EConversionState.LocalUnlocked, moby.State)
        Assert.Contains("RunDownloads:2", backend.Calls)
    }

    @Fact
    async func A_Failing_Pipeline_Reports_An_Alert_And_Keeps_The_Queue() {
        let backend = FixtureBackend()
        backend.DownloadFailure = InvalidOperationException("disk full")
        let vm = Make.Shell(backend)
        await vm.InitializeAsync()
        vm.Library.SetSelection([]string{"B0FIX00002"})
        vm.Library.QueueSelected()
        await vm.Downloads.RunAsync()
        Assert.Equal("Download error: disk full", vm.StatusMessage)
        Assert.Equal(StatusTone.Alert, vm.StatusTone)
        Assert.Equal(1, vm.Downloads.QueuedCount)
        Assert.False(vm.Downloads.IsRunning)
    }

    @Fact
    async func Sign_Out_Clears_The_Account_And_Library() {
        let backend = FixtureBackend()
        let vm = Make.Shell(backend)
        await vm.InitializeAsync()
        await vm.SignOutAsync()
        Assert.False(vm.IsSignedIn)
        Assert.Empty(vm.Library.Books)
        Assert.Null(vm.UserSettings.DownloadSettings!!.Profile)
        Assert.Equal("Signed out", vm.Notices.Last().Title)
        Assert.Contains("RemoveAllProfiles", backend.Calls)
    }

    @Fact
    async func Theme_And_Bilingual_Preferences_Normalize_And_Persist() {
        let dir = Path.Combine(Path.GetTempPath(), "oahu-prefs-" + Guid.NewGuid().ToString("N"))
        Directory.CreateDirectory(dir)
        try {
            let path = Path.Combine(dir, "ui-settings.json")
            let store = UiSettingsStore(path)
            let vm = ShellViewModel(FixtureBackend(), UserSettings(), store, RecordingShell())
            Assert.Equal("system", vm.ThemePreference)
            Assert.True(vm.BilingualTagsPreference)
            for id in []string{"deck", "daylight", "unit01", "unit02", "mono"} {
                vm.ThemePreference = id
                Assert.Equal(id, vm.ThemePreference)
            }
            vm.ThemePreference = "unknown-theme"
            Assert.Equal("system", vm.ThemePreference)
            vm.ThemePreference = "unit01"
            vm.BilingualTagsPreference = false
            await store.SaveAsync()
            let reloaded = UiSettingsStore(path).Load()
            Assert.Equal("unit01", reloaded.Theme)
            Assert.False(reloaded.BilingualTags)
        } finally {
            try {
                Directory.Delete(dir, true)
            } catch (Exception) {
            }
        }
    }

    @Fact
    async func Refresh_Reloads_The_Library() {
        let backend = FixtureBackend()
        let vm = Make.Shell(backend)
        await vm.InitializeAsync()
        backend.Books.RemoveAt(0)
        await vm.RefreshLibraryAsync()
        Assert.Equal(11, vm.Library.Books.Count)
        Assert.False(vm.Library.IsRefreshing)
        Assert.False(vm.IsBusy)
    }

    @Fact
    async func Theme_Preference_Is_Saved() {
        using let dir = TempDir()
        let store = UiSettingsStore(System.IO.Path.Combine(dir.Path, "ui-settings.json"))
        let _ = store.Load()
        let vm = Make.Shell(nil, nil, store)
        Assert.Equal("system", vm.ThemePreference)
        vm.ThemePreference = "daylight"
        await Task.Delay(50)
        await store.SaveAsync()
        let reloaded = UiSettingsStore(store.Path)
        Assert.Equal("daylight", reloaded.Load().Theme)
    }

    @Fact
    async func Every_Change_Notification_Names_Its_Property() {
        let backend = FixtureBackend()
        let vm = Make.Shell(backend)
        let log = ChangeLog(vm)
        let downloads = ChangeLog(vm.Downloads)
        await vm.InitializeAsync()
        vm.Library.SetSelection([]string{"B0FIX00002"})
        vm.Library.QueueSelected()
        await vm.Downloads.RunAsync()
        await vm.SignOutAsync()
        Assert.True(log.AllNamed)
        Assert.True(downloads.AllNamed)
    }

    @Fact
    func Ui_Progress_Reports_Through_The_Ui_Hook() {
        let ui = UiThread()
        let posted = List[Action]()
        ui.Post = (a Action) -> posted.Add(a)
        var seen = 0
        let progress = UiProgress[int32](ui, (v int32) -> {
            seen = v
        })
        progress.Report(7)
        Assert.Equal(0, seen)
        posted.Single()()
        Assert.Equal(7, seen)
    }
}
