package Oahu.Presentation

import CommunityToolkit.Mvvm.ComponentModel
import Oahu.BooksDatabase
import System
import System.Collections.Generic
import System.Linq
import System.Threading.Tasks

/// One book in the download queue.
class DownloadItem : ObservableObject {
    private let book Book

    init(book Book) {
        this.book = book
    }

    prop Book Book -> book
    prop Title string -> book.Title ?? ""
    prop Author string -> book.Author ?? ""
    prop Asin string -> book.Asin ?? ""
    prop Conversion Conversion -> book.Conversion!!

    private var state EConversionState = EConversionState.Unknown
    prop State EConversionState -> state

    private var statusText string = "Queued"
    prop StatusText string -> statusText

    private var tone StatusTone = StatusTone.Standby
    prop Tone StatusTone -> tone

    private var progress float64 = 0.0
    /// 0 to 1: download is the first half, decryption the second.
    prop Progress float64 -> progress

    func UpdateState(value EConversionState) {
        state = value
        let (text, t) = switch value {
            case EConversionState.Unknown: ("Queued", StatusTone.Standby)
            case EConversionState.LicenseGranted: ("Licensed", StatusTone.Busy)
            case EConversionState.LicenseDenied: ("License denied", StatusTone.Alert)
            case EConversionState.Downloading: ("Downloading", StatusTone.Busy)
            case EConversionState.LocalLocked: ("Downloaded", StatusTone.Busy)
            case EConversionState.DownloadError: ("Download error", StatusTone.Alert)
            case EConversionState.Unlocking: ("Decrypting", StatusTone.Busy)
            case EConversionState.LocalUnlocked: ("Decrypted", StatusTone.Nominal)
            case EConversionState.UnlockingFailed: ("Decrypt error", StatusTone.Alert)
            case EConversionState.Converting: ("Exporting", StatusTone.Busy)
            case EConversionState.Exported: ("Exported", StatusTone.Nominal)
            case EConversionState.ConversionError: ("Export error", StatusTone.Alert)
            default: (value.ToString(), StatusTone.Standby)
        }
        statusText = text
        tone = t
        OnPropertyChanged("State")
        OnPropertyChanged("StatusText")
        OnPropertyChanged("Tone")
    }

    func UpdateProgress(value float64) {
        let clamped = Math.Clamp(value, 0.0, 1.0)
        if clamped != progress {
            progress = clamped
            OnPropertyChanged("Progress")
        }
    }
}

/// The download queue: run, cancel, remove, and overall progress.
class DownloadsViewModel : ObservableObject {
    private let items List[DownloadItem] = List[DownloadItem]()
    private let selected HashSet[string] = HashSet[string](StringComparer.Ordinal)

    /// Runs the pipeline over the queued items (set by the shell).
    var Runner Func[IReadOnlyList[DownloadItem], Task]? = nil

    /// Cancels a running pipeline (set by the shell).
    var Canceller Action? = nil

    prop Items IReadOnlyList[DownloadItem] -> items

    private var version int64 = 0
    /// Bumped whenever an item is added, removed or changes.
    prop Version int64 -> version

    private func Touch() {
        version += 1
        OnPropertyChanged("Items")
        OnPropertyChanged("Version")
    }

    private var isRunning bool = false
    prop IsRunning bool {
        get { return isRunning }
        private set {
            if SetProperty(ref isRunning, value, "IsRunning") {
                OnPropertyChanged("IsIdle")
                OnPropertyChanged("CanRun")
                OnPropertyChanged("CanRemoveSelected")
            }
        }
    }

    prop IsIdle bool -> !isRunning
    prop QueuedCount int32 -> items.Count
    prop CanRun bool -> !isRunning && items.Count > 0 && Runner != nil

    private var overallProgress float64 = 0.0
    prop OverallProgress float64 -> overallProgress

    private var overallStatusText string = ""
    prop OverallStatusText string -> overallStatusText

    private var cancelRequested bool = false
    prop CancelRequested bool -> cancelRequested

    func AddConversion(book Book) bool {
        if book.Conversion == nil {
            return false
        }
        if items.Any((c DownloadItem) -> c.Asin == book.Asin) {
            return false
        }
        let item = DownloadItem(book)
        item.PropertyChanged += (s object?, e System.ComponentModel.PropertyChangedEventArgs) -> Touch()
        items.Add(item)
        CountChanged()
        return true
    }

    func Clear() {
        items.Clear()
        selected.Clear()
        CountChanged()
    }

    func RemoveConversion(asin string) bool {
        let n = items.RemoveAll((c DownloadItem) -> c.Asin == asin)
        let _ = selected.Remove(asin)
        if n > 0 {
            CountChanged()
        }
        return n > 0
    }

    func Find(asin string) DownloadItem? -> items.FirstOrDefault((c DownloadItem) -> c.Asin == asin)

    private func CountChanged() {
        OnPropertyChanged("QueuedCount")
        OnPropertyChanged("CanRun")
        OnPropertyChanged("SelectedCount")
        OnPropertyChanged("CanRemoveSelected")
        Touch()
    }

    // ---- selection (for Remove selected) -----------------------------------------

    prop SelectedAsins IReadOnlyCollection[string] -> selected
    prop SelectedCount int32 -> selected.Count
    prop CanRemoveSelected bool -> !isRunning && selected.Count > 0

    func SetSelection(asins IEnumerable[string]) {
        selected.Clear()
        for a in asins {
            selected.Add(a)
        }
        OnPropertyChanged("SelectedAsins")
        OnPropertyChanged("SelectedCount")
        OnPropertyChanged("CanRemoveSelected")
    }

    func RemoveSelected() {
        if isRunning {
            return
        }
        let _ = items.RemoveAll((c DownloadItem) -> selected.Contains(c.Asin))
        selected.Clear()
        CountChanged()
    }

    // ---- run / cancel ------------------------------------------------------------

    func UpdateOverallProgress(value float64, status string?) {
        overallProgress = Math.Clamp(value, 0.0, 1.0)
        OnPropertyChanged("OverallProgress")
        if let s = status {
            overallStatusText = s
            OnPropertyChanged("OverallStatusText")
        }
    }

    /// Run the queue. Returns when the pipeline has finished or was cancelled.
    async func RunAsync() {
        guard let runner = Runner else {
            return
        }
        if isRunning || items.Count == 0 {
            return
        }
        IsRunning = true
        cancelRequested = false
        OnPropertyChanged("CancelRequested")
        UpdateOverallProgress(0.0, "Starting…")
        var failure System.Runtime.ExceptionServices.ExceptionDispatchInfo? = nil
        try {
            await runner(items.ToList())
        } catch (e Exception) {
            failure = System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(e)
        }
        // Clean up after the try, not in finally (gsharp#6476).
        IsRunning = false
        overallStatusText = "Finished"
        OnPropertyChanged("OverallStatusText")
        failure?.Throw()
    }

    func Cancel() {
        if isRunning {
            cancelRequested = true
            OnPropertyChanged("CancelRequested")
            Canceller?.Invoke()
        }
    }
}
