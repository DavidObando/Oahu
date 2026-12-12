package Oahu.Presentation.Tests

import Oahu.BooksDatabase
import Oahu.CommonTypes
import Oahu.Core
import Oahu.Presentation
import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Threading.Tasks
import Xunit

class ProfileWizardViewModelTests {
    private func Wizard(backend FixtureBackend? = nil) ProfileWizardViewModel {
        let ui = UiThread()
        ui.Post = (a Action) -> a()
        return ProfileWizardViewModel(backend ?? FixtureBackend(false), ui, RecordingShell())
    }

    @Fact
    func Starts_On_The_Marketplace_Step() {
        let w = Wizard()
        Assert.Equal(0, w.CurrentStep)
        Assert.Equal("Select Marketplace", w.StepTitle)
        Assert.True(w.CanGoNext)
        Assert.False(w.CanGoBack)
        Assert.Equal(6, w.TotalSteps)
    }

    @Fact
    func Pre_Amazon_Accounts_Exist_Only_In_De_Uk_And_Us() {
        let w = Wizard()
        w.UsePreAmazonAccount = true
        Assert.True(w.UsePreAmazonAccount)
        w.SelectedRegion = ERegion.Fr
        Assert.False(w.PreAmazonAllowed)
        Assert.False(w.UsePreAmazonAccount)
        w.SelectedRegion = ERegion.Uk
        Assert.True(w.PreAmazonAllowed)
    }

    @Fact
    func Sign_In_Step_Builds_The_Login_Url_And_Blocks_Next() {
        let backend = FixtureBackend(false)
        let w = Wizard(backend)
        w.Next()
        Assert.Equal(1, w.CurrentStep)
        Assert.False(w.CanGoNext)
        Assert.StartsWith("https://example.invalid/signin", w.LoginUrl)
        Assert.Contains("BuildLoginUri:Us", backend.Calls)
    }

    @Fact
    async func Direct_Login_Needs_Both_Fields() {
        let w = Wizard()
        w.Next()
        w.EmailInput = "listener@example.invalid"
        await w.SubmitDirectLoginAsync()
        Assert.Equal("Please enter both email and password.", w.LoginErrorMessage)
        Assert.Equal(1, w.CurrentStep)
    }

    @Fact
    async func Browser_Login_Rejects_A_Malformed_Url() {
        let w = Wizard()
        w.Next()
        w.UseDirectLogin = false
        let prompts = FakePrompts()
        w.Prompts = prompts
        w.CopyLoginUrl()
        Assert.True(w.IsLoggingIn)
        Assert.Equal(w.LoginUrl, prompts.Copied.Single())
        w.PastedResponseUrl = "not a url"
        await w.SubmitResponseUrlAsync()
        Assert.StartsWith("Invalid URL", w.LoginErrorMessage)
    }

    @Fact
    async func A_Full_Run_Applies_Folders_And_Alias() {
        let backend = FixtureBackend(false)
        let w = Wizard(backend)
        let download = DownloadSettings()
        let export = ExportSettings()
        w.SetSettings(download, export)
        w.Next()
        w.UseDirectLogin = false
        w.PastedResponseUrl = "https://example.invalid/return?code=fixture"
        await w.SubmitResponseUrlAsync()
        Assert.Equal(2, w.CurrentStep)
        Assert.True(w.RegistrationSucceeded)
        Assert.Equal("Sample Listener", w.AccountAlias)
        w.AccountAlias = "Fixture US"
        w.Next()
        w.DownloadDirectory = Path.Combine("fixture", "downloads")
        w.Next()
        w.ExportToAax = true
        w.ExportDirectory = Path.Combine("fixture", "exports")
        w.Next()
        Assert.True(w.IsComplete)
        Assert.Contains("Account: Fixture US", w.CompletionMessage)
        Assert.Equal(Path.Combine("fixture", "downloads"), download.DownloadDirectory)
        Assert.True(export.ExportToAax ?? false)
        Assert.Contains("SetAccountAlias:Fixture US", backend.Calls)
        w.Finish()
        Assert.True(await w.Completion)
    }

    @Fact
    async func Skip_Completes_Without_A_Profile() {
        let w = Wizard()
        w.Skip()
        Assert.False(await w.Completion)
        Assert.Equal("Setup skipped. You can configure settings later.", w.CompletionMessage)
    }

    @Fact
    async func Browse_Uses_The_Window_Folder_Picker() {
        let w = Wizard()
        let prompts = FakePrompts()
        prompts.Folder = Path.Combine("picked", "folder")
        w.Prompts = prompts
        await w.BrowseDownloadDirectoryAsync()
        Assert.Equal(Path.Combine("picked", "folder"), w.DownloadDirectory)
    }

    @Fact
    func Every_Change_Notification_Names_Its_Property() {
        let w = Wizard()
        let log = ChangeLog(w)
        w.SetSettings(DownloadSettings(), ExportSettings())
        w.SelectedRegion = ERegion.De
        w.Next()
        w.Back()
        w.Skip()
        Assert.True(log.AllNamed)
    }
}

class DownloadsViewModelTests {
    @Fact
    func Add_Ignores_Duplicates_And_Books_Without_A_Conversion() {
        let vm = DownloadsViewModel()
        let books = FixtureLibrary.Books()
        Assert.True(vm.AddConversion(books[0]))
        Assert.False(vm.AddConversion(books[0]))
        let bare = Book{Asin: "B0FIX99999", Title: "No conversion"}
        Assert.False(vm.AddConversion(bare))
        Assert.Equal(1, vm.QueuedCount)
    }

    @Fact
    func Remove_Selected_Drops_Only_Checked_Items() {
        let vm = DownloadsViewModel()
        for b in FixtureLibrary.Books().Take(3) {
            let _ = vm.AddConversion(b)
        }
        vm.SetSelection([]string{"B0FIX00002"})
        Assert.True(vm.CanRemoveSelected)
        vm.RemoveSelected()
        Assert.Equal(2, vm.QueuedCount)
        Assert.Null(vm.Find("B0FIX00002"))
        Assert.Equal(0, vm.SelectedCount)
    }

    @Fact
    async func Run_Rethrows_A_Failure_After_Resetting_State() {
        let vm = DownloadsViewModel()
        let _ = vm.AddConversion(FixtureLibrary.Books()[0])
        vm.Runner = async (items IReadOnlyList[DownloadItem]) -> {
            await Task.Yield()
            throw InvalidOperationException("boom")
        }
        let ex = await Assert.ThrowsAsync[InvalidOperationException](() -> vm.RunAsync())
        Assert.Equal("boom", ex.Message)
        Assert.False(vm.IsRunning)
        Assert.Equal("Finished", vm.OverallStatusText)
    }

    @Fact
    async func Cancel_Calls_The_Canceller_Only_While_Running() {
        let vm = DownloadsViewModel()
        let _ = vm.AddConversion(FixtureLibrary.Books()[0])
        var cancels = 0
        vm.Canceller = () -> {
            cancels += 1
        }
        vm.Cancel()
        Assert.Equal(0, cancels)
        let gate = TaskCompletionSource[bool]()
        vm.Runner = (items IReadOnlyList[DownloadItem]) -> gate.Task
        let run = vm.RunAsync()
        Assert.True(vm.IsRunning)
        vm.Cancel()
        Assert.True(vm.CancelRequested)
        Assert.Equal(1, cancels)
        gate.SetResult(true)
        await run
        Assert.False(vm.IsRunning)
    }

    @Fact
    func Item_State_Reads_As_A_Word_And_Tone() {
        let item = DownloadItem(FixtureLibrary.Books()[0])
        item.UpdateState(EConversionState.UnlockingFailed)
        Assert.Equal("Decrypt error", item.StatusText)
        Assert.Equal(StatusTone.Alert, item.Tone)
        item.UpdateProgress(1.7)
        Assert.Equal(1.0, item.Progress)
    }
}

class UiSettingsStoreTests {
    @Fact
    func Missing_Or_Unknown_Values_Fall_Back_To_System() {
        using let dir = TempDir()
        let path = Path.Combine(dir.Path, "ui-settings.json")
        Assert.Equal("system", UiSettingsStore(path).Load().Theme)
        File.WriteAllText(path, "{\"Theme\":\"neon\"}")
        Assert.Equal("system", UiSettingsStore(path).Load().Theme)
        File.WriteAllText(path, "not json")
        Assert.Equal("system", UiSettingsStore(path).Load().Theme)
    }

    @Fact
    async func Concurrent_Saves_Leave_One_Valid_File_And_No_Temp_Files() {
        using let dir = TempDir()
        let path = Path.Combine(dir.Path, "nested", "ui-settings.json")
        let store = UiSettingsStore(path)
        let _ = store.Load()
        let saves = List[Task]()
        for i in 0 ... 20 {
            store.Current.Theme = if i % 2 == 0 { "deck" } else { "daylight" }
            saves.Add(Task.Run(() -> store.SaveAsync()))
        }
        await Task.WhenAll(saves)
        let reloaded = UiSettingsStore(path).Load().Theme
        Assert.True(reloaded == "deck" || reloaded == "daylight")
        Assert.Single(Directory.GetFiles(Path.GetDirectoryName(path)!!))
    }
}
