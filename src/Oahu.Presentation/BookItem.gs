package Oahu.Presentation

import Oahu.BooksDatabase
import System
import System.IO
import System.Linq
import System.Text.RegularExpressions

/// A word and a tone for a conversion state (front-ends add the icon).
data class StateLabel(Word string, Tone StatusTone) { }

/// One audiobook as the library shows it. Reads the live (cref:Book), so a
/// state change during a download shows on the next rebuild.
class BookItem {
    private let book Book

    init(book Book) {
        this.book = book
    }

    prop Book Book -> book
    prop Asin string -> book.Asin ?? ""
    prop Title string -> book.Title ?? ""
    prop Author string -> book.Author ?? ""
    prop Narrator string -> book.Narrator ?? ""
    prop PurchaseDate DateTime? -> book.PurchaseDate
    prop ReleaseDate DateTime? -> book.ReleaseDate
    prop RunTimeLengthSeconds int32? -> book.RunTimeLengthSeconds
    prop State EConversionState -> book.Conversion?.State ?? EConversionState.Unknown
    prop StateLabel StateLabel -> BookItem.Describe(State)

    prop DurationText string {
        get {
            guard let seconds = RunTimeLengthSeconds else {
                return ""
            }
            let ts = TimeSpan.FromSeconds(float64(seconds))
            return if ts.TotalHours >= 1.0 { "${int32(ts.TotalHours)}h ${ts.Minutes:D2}m" } else { "${ts.Minutes}m" }
        }
    }

    prop PurchasedText string -> FormatDate(PurchaseDate)
    prop ReleaseText string -> FormatDate(ReleaseDate)
    prop Publisher string -> book.PublisherName ?? ""
    prop Language string -> book.Language ?? ""

    prop UnabridgedText string -> switch book.Unabridged {
        case true: "Yes"
        case false: "No"
        default: ""
    }

    prop SeriesText string -> if (book.Series?.Count ?? 0) > 0 {
        string.Join(", ", book.Series!!.Select((s SeriesBook) -> s.ToString()))
    } else {
        ""
    }

    prop PartsText string -> if (book.Components?.Count ?? 0) > 0 { book.Components!!.Count.ToString() } else { "" }

    /// The publisher summary as plain text (tags stripped, entities decoded).
    prop Description string {
        get {
            let html = book.PublisherSummary
            if string.IsNullOrWhiteSpace(html) {
                return ""
            }
            var text = Regex.Replace(html, "<[^>]+>", " ")
            text = text
                .Replace("&amp;", "&")
                .Replace("&lt;", "<")
                .Replace("&gt;", ">")
                .Replace("&quot;", "\"")
                .Replace("&#39;", "'")
                .Replace("&nbsp;", " ")
            return Regex.Replace(text, "\\s+", " ").Trim()
        }
    }

    /// The cover image file, when it has been downloaded.
    prop CoverImagePath string? {
        get {
            let path = book.CoverImageFile
            if !string.IsNullOrEmpty(path) && File.Exists(path) {
                return path
            }
            return nil
        }
    }

    shared {
        private func FormatDate(d DateTime?) string -> if let v = d { v.ToString("yyyy-MM-dd") } else { "" }

        /// How a conversion state reads in the library.
        func Describe(state EConversionState) StateLabel {
            return switch state {
                case EConversionState.Unknown: StateLabel("Unknown", StatusTone.Standby)
                case EConversionState.Remote: StateLabel("Remote", StatusTone.Standby)
                case EConversionState.Download: StateLabel("Queued", StatusTone.Info)
                case EConversionState.LicenseGranted: StateLabel("Licensed", StatusTone.Busy)
                case EConversionState.LicenseDenied: StateLabel("License denied", StatusTone.Alert)
                case EConversionState.Downloading: StateLabel("Downloading", StatusTone.Busy)
                case EConversionState.DownloadError: StateLabel("Download error", StatusTone.Alert)
                case EConversionState.LocalLocked: StateLabel("Downloaded", StatusTone.Caution)
                case EConversionState.Unlocking: StateLabel("Decrypting", StatusTone.Busy)
                case EConversionState.UnlockingFailed: StateLabel("Decrypt error", StatusTone.Alert)
                case EConversionState.LocalUnlocked: StateLabel("Decrypted", StatusTone.Nominal)
                case EConversionState.Exported: StateLabel("Exported", StatusTone.Nominal)
                case EConversionState.Converting: StateLabel("Exporting", StatusTone.Busy)
                case EConversionState.Converted: StateLabel("Converted", StatusTone.Nominal)
                case EConversionState.ConvertedUnknown: StateLabel("Converted", StatusTone.Caution)
                case EConversionState.ConversionError: StateLabel("Export error", StatusTone.Alert)
                default: StateLabel(state.ToString(), StatusTone.Standby)
            }
        }

        /// Whether a state ends a book's download successfully.
        func IsDone(state EConversionState) bool -> state == EConversionState.LocalUnlocked || state == EConversionState.Exported || state == EConversionState.Converted
    }
}
