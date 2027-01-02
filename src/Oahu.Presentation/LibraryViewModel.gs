package Oahu.Presentation

import CommunityToolkit.Mvvm.ComponentModel
import Oahu.BooksDatabase
import Oahu.Core
import System
import System.Collections.Generic
import System.Linq

/// The Audible library: filter, sort, check boxes for download, and the
/// book shown in the detail panel. Front-ends render `VisibleBooks`.
class LibraryViewModel : ObservableObject {
    private let shell IShellLauncher
    private var downloadSettings DownloadSettings? = nil
    private var books List[BookItem] = List[BookItem]()
    private var visible List[BookItem] = List[BookItem]()
    private let selected HashSet[string] = HashSet[string](StringComparer.Ordinal)

    init(shell IShellLauncher) {
        this.shell = shell
    }

    /// Raised with the checked books when the user queues them for download.
    var DownloadRequested Action[IReadOnlyList[BookItem]]? = nil

    /// Raised when the user asks for a fresh library pull (button or Cmd/Ctrl+R).
    var RefreshRequested Action? = nil

    prop Books IReadOnlyList[BookItem] -> books
    prop VisibleBooks IReadOnlyList[BookItem] -> visible

    /// Bumped whenever the rows, their order or their states change.
    private var version int64 = 0
    prop Version int64 -> version

    // ---- filter and sort --------------------------------------------------------

    private var filterText string = ""
    prop FilterText string {
        get { return filterText }
        set {
            if SetProperty(ref filterText, value ?? "", "FilterText") {
                Recompute()
            }
        }
    }

    private var sortColumn string = "title"
    /// Column id: title, author, narrator, duration, purchased or state.
    prop SortColumn string -> sortColumn

    private var sortDescending bool = false
    prop SortDescending bool -> sortDescending

    func SetSort(column string, descending bool) {
        sortColumn = column
        sortDescending = descending
        OnPropertyChanged("SortColumn")
        OnPropertyChanged("SortDescending")
        Recompute()
    }

    private func Recompute() {
        let q = filterText.Trim()
        var rows IEnumerable[BookItem] = books
        if q.Length > 0 {
            rows = rows.Where((b BookItem) ->
                b.Title.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                b.Author.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                b.Narrator.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                b.SeriesText.Contains(q, StringComparison.OrdinalIgnoreCase))
        }
        let desc = sortDescending
        rows = switch sortColumn {
            case "author": if desc { rows.OrderByDescending((b BookItem) -> b.Author, StringComparer.OrdinalIgnoreCase) } else { rows.OrderBy((b BookItem) -> b.Author, StringComparer.OrdinalIgnoreCase) }
            case "narrator": if desc { rows.OrderByDescending((b BookItem) -> b.Narrator, StringComparer.OrdinalIgnoreCase) } else { rows.OrderBy((b BookItem) -> b.Narrator, StringComparer.OrdinalIgnoreCase) }
            case "duration": if desc { rows.OrderByDescending((b BookItem) -> b.RunTimeLengthSeconds ?? 0) } else { rows.OrderBy((b BookItem) -> b.RunTimeLengthSeconds ?? 0) }
            case "purchased": if desc { rows.OrderByDescending((b BookItem) -> b.PurchaseDate ?? DateTime.MinValue) } else { rows.OrderBy((b BookItem) -> b.PurchaseDate ?? DateTime.MinValue) }
            case "state": if desc { rows.OrderByDescending((b BookItem) -> b.StateLabel.Word, StringComparer.OrdinalIgnoreCase) } else { rows.OrderBy((b BookItem) -> b.StateLabel.Word, StringComparer.OrdinalIgnoreCase) }
            default: if desc { rows.OrderByDescending((b BookItem) -> b.Title, StringComparer.OrdinalIgnoreCase) } else { rows.OrderBy((b BookItem) -> b.Title, StringComparer.OrdinalIgnoreCase) }
        }
        visible = rows.ToList()
        Touch()
    }

    /// Tell views the rows changed (for example after a download changed states).
    func Touch() {
        version += 1
        OnPropertyChanged("VisibleBooks")
        OnPropertyChanged("Version")
        OnPropertyChanged("AllVisibleSelected")
    }

    // ---- loading ------------------------------------------------------------------

    func LoadBooks(items IEnumerable[Book]) {
        books = items.Select((b Book) -> BookItem(b)).ToList()
        let known = HashSet[string](books.Select((b BookItem) -> b.Asin), StringComparer.Ordinal)
        selected.RemoveWhere((a string) -> !known.Contains(a))
        OnPropertyChanged("Books")
        OnPropertyChanged("SelectedCount")
        OnPropertyChanged("SelectedAsins")
        Recompute()
        // Keep the previously shown book when it is still there; else the first one.
        var current BookItem? = nil
        if selectedBookAsin.Length > 0 {
            current = books.FirstOrDefault((b BookItem) -> b.Asin == selectedBookAsin)
        }
        CurrentBook = current ?? (if visible.Count > 0 { visible[0] } else { nil })
    }

    // ---- check boxes (download selection) -----------------------------------------

    prop SelectedAsins IReadOnlyCollection[string] -> selected
    prop SelectedCount int32 -> selected.Count

    func IsSelected(asin string) bool -> selected.Contains(asin)

    func SetSelection(asins IEnumerable[string]) {
        selected.Clear()
        for a in asins {
            selected.Add(a)
        }
        SelectionChanged()
    }

    func SetSelected(asin string, value bool) {
        let _ = if value { selected.Add(asin) } else { selected.Remove(asin) }
        SelectionChanged()
    }

    /// Check every book the filter shows.
    func SelectAll() {
        for b in visible {
            selected.Add(b.Asin)
        }
        SelectionChanged()
    }

    /// True when at least one book is visible and every visible book is checked.
    prop AllVisibleSelected bool -> visible.Count > 0 && visible.All((b BookItem) -> selected.Contains(b.Asin))

    /// Toggle the checked state of only the currently visible books, preserving
    /// selections that are hidden by the active filter.
    func ToggleSelectAllVisible() {
        if visible.Count == 0 {
            return
        }
        if AllVisibleSelected {
            for b in visible {
                let _ = selected.Remove(b.Asin)
            }
        } else {
            for b in visible {
                let _ = selected.Add(b.Asin)
            }
        }
        SelectionChanged()
    }

    func DeselectAll() {
        selected.Clear()
        SelectionChanged()
    }

    private func SelectionChanged() {
        OnPropertyChanged("SelectedAsins")
        OnPropertyChanged("SelectedCount")
        OnPropertyChanged("AllVisibleSelected")
        OnPropertyChanged("CanQueueSelected")
    }

    func GetSelectedBooks() IReadOnlyList[BookItem] -> books.Where((b BookItem) -> selected.Contains(b.Asin)).ToList()

    prop CanQueueSelected bool -> selected.Count > 0

    func QueueSelected() {
        let picked = GetSelectedBooks()
        if picked.Count > 0 {
            DownloadRequested?.Invoke(picked)
        }
    }

    // ---- detail panel -------------------------------------------------------------

    private var selectedBookAsin string = ""
    /// The book last shown in the detail panel, kept across reloads.
    prop SelectedBookAsin string -> selectedBookAsin

    private var currentBook BookItem? = nil
    prop CurrentBook BookItem? {
        get { return currentBook }
        set {
            if SetProperty(ref currentBook, value, "CurrentBook") {
                if let b = value {
                    selectedBookAsin = b.Asin
                }
                OnPropertyChanged("HasCurrentBook")
            }
        }
    }

    prop HasCurrentBook bool -> currentBook != nil

    func ShowBook(asin string) {
        CurrentBook = books.FirstOrDefault((b BookItem) -> b.Asin == asin)
    }

    // ---- refresh and folders ------------------------------------------------------

    private var isRefreshing bool = false
    prop IsRefreshing bool {
        get { return isRefreshing }
        set {
            if SetProperty(ref isRefreshing, value, "IsRefreshing") {
                OnPropertyChanged("CanRefresh")
            }
        }
    }

    prop CanRefresh bool -> !isRefreshing

    func Refresh() {
        if CanRefresh {
            RefreshRequested?.Invoke()
        }
    }

    func SetDownloadSettings(settings DownloadSettings?) {
        if Object.ReferenceEquals(downloadSettings, settings) {
            return
        }
        if let old = downloadSettings {
            old.ChangedSettings -= OnDownloadSettingsChanged
        }
        downloadSettings = settings
        if let s = settings {
            s.ChangedSettings += OnDownloadSettingsChanged
        }
        OnPropertyChanged("CanOpenDownloadsFolder")
    }

    private func OnDownloadSettingsChanged(sender object, e EventArgs) {
        OnPropertyChanged("CanOpenDownloadsFolder")
    }

    prop CanOpenDownloadsFolder bool -> !string.IsNullOrWhiteSpace(downloadSettings?.DownloadDirectory)

    func OpenDownloadsFolder() {
        if CanOpenDownloadsFolder {
            shell.OpenFolder(downloadSettings!!.DownloadDirectory!!)
        }
    }
}
