package Oahu.Presentation.Tests

import Oahu.BooksDatabase
import Oahu.Core
import Oahu.Presentation
import System
import System.Collections.Generic
import System.Linq
import Xunit

class LibraryViewModelTests {
    private func Loaded() LibraryViewModel {
        let vm = LibraryViewModel(RecordingShell())
        vm.LoadBooks(FixtureLibrary.Books())
        return vm
    }

    @Fact
    func Load_Sorts_By_Title_And_Shows_The_First_Book() {
        let vm = Loaded()
        Assert.Equal(12, vm.VisibleBooks.Count)
        Assert.Equal("A Tale of Two Cities", vm.VisibleBooks[0].Title)
        Assert.Equal("A Tale of Two Cities", vm.CurrentBook?.Title)
    }

    @Fact
    func Filter_Matches_Title_Author_Narrator_And_Series() {
        let vm = Loaded()
        let v0 = vm.Version
        vm.FilterText = "  holmes  "
        Assert.Single(vm.VisibleBooks)
        Assert.True(vm.Version > v0)
        vm.FilterText = "Brontë"
        Assert.Equal("Jane Eyre", vm.VisibleBooks.Single().Title)
        vm.FilterText = "rosalind"
        Assert.Equal(2, vm.VisibleBooks.Count)
        vm.FilterText = "classics collection"
        Assert.Equal(2, vm.VisibleBooks.Count)
        vm.FilterText = "no-such-book-rrr"
        Assert.Empty(vm.VisibleBooks)
        vm.FilterText = ""
        Assert.Equal(12, vm.VisibleBooks.Count)
    }

    @Fact
    func Toggle_Select_All_Visible_Preserves_Hidden_Selections() {
        let vm = Loaded()
        vm.SetSelection([]string{"B0FIX00002"})
        Assert.False(vm.AllVisibleSelected)
        vm.FilterText = "Austen"
        Assert.Single(vm.VisibleBooks)
        Assert.False(vm.AllVisibleSelected)

        // Header select-all selects the visible match without dropping hidden selections.
        vm.ToggleSelectAllVisible()
        Assert.True(vm.AllVisibleSelected)
        Assert.Equal(2, vm.SelectedCount)
        Assert.True(vm.IsSelected("B0FIX00002"))
        Assert.True(vm.IsSelected("B0FIX00001"))

        // Clicking header select-all again unchecks only the visible rows.
        vm.ToggleSelectAllVisible()
        Assert.False(vm.AllVisibleSelected)
        Assert.Equal(1, vm.SelectedCount)
        Assert.True(vm.IsSelected("B0FIX00002"))
        Assert.False(vm.IsSelected("B0FIX00001"))
    }

    @Fact
    func Sort_By_Duration_Descending_Puts_The_Longest_First() {
        let vm = Loaded()
        vm.SetSort("duration", true)
        Assert.Equal("The Count of Monte Cristo", vm.VisibleBooks[0].Title)
        Assert.Equal("duration", vm.SortColumn)
        Assert.True(vm.SortDescending)
    }

    @Fact
    func Select_All_Checks_Only_Visible_Books_And_Queue_Raises_Them() {
        let vm = Loaded()
        var queued IReadOnlyList[BookItem]? = nil
        vm.DownloadRequested = (books IReadOnlyList[BookItem]) -> {
            queued = books
        }
        vm.FilterText = "Austen"
        vm.SelectAll()
        Assert.Equal(1, vm.SelectedCount)
        Assert.True(vm.CanQueueSelected)
        vm.QueueSelected()
        Assert.Equal("Pride and Prejudice", queued!!.Single().Title)
        vm.DeselectAll()
        Assert.Equal(0, vm.SelectedCount)
        Assert.False(vm.CanQueueSelected)
    }

    @Fact
    func Reload_Keeps_The_Shown_Book_And_Drops_Vanished_Selections() {
        let vm = Loaded()
        vm.ShowBook("B0FIX00007")
        vm.SetSelection([]string{"B0FIX00007", "B0FIX00002"})
        let fewer = FixtureLibrary.Books().Where((b Book) -> b.Asin != "B0FIX00002").ToList()
        vm.LoadBooks(fewer)
        Assert.Equal("The Count of Monte Cristo", vm.CurrentBook?.Title)
        Assert.Equal(1, vm.SelectedCount)
        Assert.True(vm.IsSelected("B0FIX00007"))
    }

    @Fact
    func Refresh_Is_Ignored_While_Refreshing() {
        let vm = Loaded()
        var requests = 0
        vm.RefreshRequested = () -> {
            requests += 1
        }
        vm.Refresh()
        vm.IsRefreshing = true
        vm.Refresh()
        Assert.Equal(1, requests)
        Assert.False(vm.CanRefresh)
    }

    @Fact
    func Open_Downloads_Folder_Needs_A_Folder() {
        let shell = RecordingShell()
        let vm = LibraryViewModel(shell)
        let settings = DownloadSettings()
        settings.DownloadDirectory = ""
        vm.SetDownloadSettings(settings)
        Assert.False(vm.CanOpenDownloadsFolder)
        vm.OpenDownloadsFolder()
        Assert.Empty(shell.Opened)
        settings.DownloadDirectory = "downloads-folder"
        settings.OnChange()
        Assert.True(vm.CanOpenDownloadsFolder)
        vm.OpenDownloadsFolder()
        Assert.Equal("folder:downloads-folder", shell.Opened.Single())
    }

    @Fact
    func Every_Change_Notification_Names_Its_Property() {
        let vm = LibraryViewModel(RecordingShell())
        let log = ChangeLog(vm)
        vm.LoadBooks(FixtureLibrary.Books())
        vm.FilterText = "a"
        vm.SetSort("author", false)
        vm.SelectAll()
        vm.ShowBook("B0FIX00003")
        vm.IsRefreshing = true
        Assert.NotEmpty(log.Names)
        Assert.True(log.AllNamed)
    }

    @Fact
    func Book_Item_Formats_Details() {
        let item = BookItem(FixtureLibrary.Books().First((b Book) -> b.Asin == "B0FIX00003"))
        Assert.Equal("10h 30m", item.DurationText)
        Assert.Equal("Twelve cases for the detective of Baker Street and his friend Dr Watson.", item.Description)
        Assert.Equal("Yes", item.UnabridgedText)
        Assert.Equal("Exported", item.StateLabel.Word)
        Assert.Equal(StatusTone.Nominal, item.StateLabel.Tone)
        Assert.Equal("2024-01-20", item.PurchasedText)
        Assert.Null(item.CoverImagePath)
    }
}
