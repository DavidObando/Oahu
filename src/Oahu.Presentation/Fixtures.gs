package Oahu.Presentation

import Oahu.BooksDatabase
import Oahu.CommonTypes
import Oahu.Common.Util
import Oahu.Core
import System
import System.Collections.Generic
import System.Linq
import System.Threading
import System.Threading.Tasks

/// Sample audiobooks for tests and the UI snapshot mode. Public-domain titles
/// and made-up metadata only; nothing here comes from a real account.
class FixtureLibrary {
    shared {
        func Books() List[Book] {
            let list = List[Book]()
            list.Add(Make("B0FIX00001", "Pride and Prejudice", "Jane Austen", "Rosalind Vale", 42300, 2023, 3, 14, EConversionState.LocalUnlocked, "A witty study of manners, money and marriage in Regency England.", "Classics Collection", 1))
            list.Add(Make("B0FIX00002", "Moby-Dick; or, The Whale", "Herman Melville", "Tobias Reed", 88200, 2022, 11, 2, EConversionState.Remote, "Ishmael signs on to the Pequod and follows Captain Ahab's pursuit of the white whale.", nil, 0))
            list.Add(Make("B0FIX00003", "The Adventures of Sherlock Holmes", "Arthur Conan Doyle", "Imogen Hart", 37800, 2024, 1, 20, EConversionState.Exported, "Twelve cases for the detective of Baker Street and his friend Dr Watson.", "Sherlock Holmes", 3))
            list.Add(Make("B0FIX00004", "Frankenstein", "Mary Shelley", "Elias Moore", 30600, 2023, 7, 9, EConversionState.Downloading, "A young scientist creates life and must face what he has made.", nil, 0))
            list.Add(Make("B0FIX00005", "The Time Machine", "H. G. Wells", "Clara Finch", 12900, 2021, 5, 30, EConversionState.LocalLocked, "A Victorian inventor travels to the year 802,701 and finds humanity divided.", nil, 0))
            list.Add(Make("B0FIX00006", "Middlemarch", "George Eliot", "Rosalind Vale", 115200, 2020, 9, 12, EConversionState.DownloadError, "Lives and ambitions intertwine in a provincial English town.", nil, 0))
            list.Add(Make("B0FIX00007", "The Count of Monte Cristo", "Alexandre Dumas", "Julian Cross", 167400, 2024, 2, 4, EConversionState.Remote, "Wrongly imprisoned, Edmond Dantès escapes and plans his revenge.", nil, 0))
            list.Add(Make("B0FIX00008", "Jane Eyre", "Charlotte Brontë", "Imogen Hart", 68400, 2022, 4, 18, EConversionState.LocalUnlocked, "An orphaned governess finds independence, and love, at Thornfield Hall.", "Classics Collection", 2))
            list.Add(Make("B0FIX00009", "Dracula", "Bram Stoker", "Tobias Reed", 55800, 2021, 10, 31, EConversionState.Remote, "Letters and diaries chart the Count's arrival in England.", nil, 0))
            list.Add(Make("B0FIX00010", "A Tale of Two Cities", "Charles Dickens", "Elias Moore", 57600, 2023, 12, 1, EConversionState.LicenseDenied, "London and Paris before and during the French Revolution.", nil, 0))
            list.Add(Make("B0FIX00011", "The Picture of Dorian Gray", "Oscar Wilde", "Julian Cross", 30000, 2024, 6, 22, EConversionState.Remote, "A portrait ages while its subject stays young.", nil, 0))
            list.Add(Make("B0FIX00012", "Little Women", "Louisa May Alcott", "Clara Finch", 70200, 2020, 12, 24, EConversionState.Remote, "Four sisters grow up in Civil War-era Massachusetts.", nil, 0))
            return list
        }

        private func Make(
            asin string,
            title string,
            author string,
            narrator string,
            seconds int32,
            year int32,
            month int32,
            day int32,
            state EConversionState,
            summary string,
            series string?,
            seriesNumber int32
        ) Book {
            let book = Book{
                Asin: asin,
                Title: title,
                PublisherName: "Public Domain Audio",
                PublisherSummary: "<p>" + summary + "</p>",
                RunTimeLengthSeconds: seconds,
                Unabridged: true,
                Language: "English",
                PurchaseDate: DateTime(year, month, day),
                ReleaseDate: DateTime(year - 1, month, 1)
            }
            book.Authors!!.Add(Author{Name: author})
            book.Narrators!!.Add(Narrator{Name: narrator})
            if let s = series {
                book.Series!!.Add(SeriesBook{BookNumber: seriesNumber, Series: Series{Title: s}, Book: book})
            }
            book.Conversion = Conversion{State: state}
            book.Conversion!!.Book = book
            return book
        }
    }
}

/// A backend that never leaves the process: fixture books, a made-up account,
/// and a simulated download pipeline. Used by tests and the UI snapshot mode.
class FixtureBackend : IOahuBackend {
    private var profiles bool
    private var books List[Book]

    init(hasProfiles bool = true, books List[Book]? = nil) {
        profiles = hasProfiles
        this.books = books ?? FixtureLibrary.Books()
    }

    /// The account the fixture signs in as.
    var AccountName string = "Sample Listener"

    /// When false, `LoadProfileAsync` reports a profile without an API session.
    var HasApi bool = true

    /// When false, `SyncLibraryAsync` reports a failure.
    var SyncSucceeds bool = true

    /// When set, `RunDownloadsAsync` throws this.
    var DownloadFailure Exception? = nil

    /// Every call, in order (for tests).
    let Calls List[string] = List[string]()

    prop Books List[Book] -> books

    func HasProfilesAsync() Task[bool] {
        Calls.Add("HasProfiles")
        return Task.FromResult(profiles)
    }

    func InitializeDatabaseAsync() Task[bool] {
        Calls.Add("InitializeDatabase")
        return Task.FromResult(true)
    }

    func LoadProfileAsync(saved IProfileAliasKey?) Task[LoadedProfile?] {
        Calls.Add("LoadProfile")
        if !profiles {
            return Task.FromResult[LoadedProfile?](nil)
        }
        let key = ProfileAliasKey(ERegion.Us, AccountName)
        return Task.FromResult[LoadedProfile?](LoadedProfile(key, AccountName, "Sample", AccountName + " • Us", HasApi))
    }

    func ClearSession() {
        Calls.Add("ClearSession")
    }

    func SyncLibraryAsync() Task[int32?] {
        Calls.Add("SyncLibrary")
        return Task.FromResult[int32?](if SyncSucceeds { books.Count } else { nil })
    }

    func DownloadCoverImagesAsync() Task {
        Calls.Add("DownloadCovers")
        return Task.CompletedTask
    }

    func VerifyCompletedDownloadsAsync(download DownloadSettings, export ExportSettings) Task[int32] {
        Calls.Add("VerifyDownloads")
        return Task.FromResult(0)
    }

    func GetBooksAsync() Task[IReadOnlyList[Book]] -> Task.FromResult[IReadOnlyList[Book]](books)

    func RemoveAllProfilesAsync() Task[bool] {
        Calls.Add("RemoveAllProfiles")
        profiles = false
        return Task.FromResult(true)
    }

    async func RunDownloadsAsync(
        conversions IReadOnlyList[Conversion],
        progress IProgress[ProgressMessage],
        onStateChanged Action[Conversion],
        ct CancellationToken
    ) {
        Calls.Add("RunDownloads:${conversions.Count}")
        await Task.Yield()
        if let f = DownloadFailure {
            throw f
        }
        for c in conversions {
            ct.ThrowIfCancellationRequested()
            let asin = c.Book?.Asin
            c.State = EConversionState.Downloading
            onStateChanged(c)
            progress.Report(ProgressMessage(nil, nil, nil, 1000, asin))
            c.State = EConversionState.Unlocking
            onStateChanged(c)
            progress.Report(ProgressMessage(nil, nil, 100, nil, asin))
            c.State = EConversionState.LocalUnlocked
            onStateChanged(c)
            progress.Report(ProgressMessage(nil, 1, nil, nil, asin))
        }
    }

    func BuildLoginUri(region ERegion, preAmazon bool) Uri {
        Calls.Add("BuildLoginUri:${region}")
        return Uri("https://example.invalid/signin?region=" + region.ToString())
    }

    func ParseExternalLoginResponseAsync(uri Uri, callbacks Callbacks) Task[RegisterResult] {
        Calls.Add("ParseExternalLoginResponse")
        return Task.FromResult(Register())
    }

    func ProgrammaticLoginAsync(region ERegion, preAmazon bool, credentials Credentials, callbacks Callbacks) Task[RegisterResult] {
        Calls.Add("ProgrammaticLogin:${credentials.Username}")
        return Task.FromResult(Register())
    }

    func SetAccountAlias(key IProfileKey, alias string) {
        Calls.Add("SetAccountAlias:" + alias)
    }

    private func Register() RegisterResult {
        profiles = true
        return RegisterResult(EAuthorizeResult.Succ, ProfileKeyEx(1u, ERegion.Us, AccountName, "fixture-account", "Oahu (fixture)"), nil)
    }
}
