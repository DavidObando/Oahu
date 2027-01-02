package Oahu.Core

import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Text
import System.Text.RegularExpressions
import System.Threading.Tasks
import Microsoft.Data.Sqlite
import Oahu.Aux
import Oahu.Aux.Extensions
import Oahu.BooksDatabase
import Oahu.BooksDatabase.Ex
import Oahu.Core.Ex
import Oahu.Aux.Logging
import R = Oahu.Core.Properties.Resources
import Oahu.Audible.Json

internal class BookLibrary : IBookLibrary {
    let DbDir string? = nil
    let ImgDir string = Path.Combine(ApplEnv.LocalApplDirectory, "img")
    let BookCache Dictionary[ProfileId, IEnumerable[Book]] = Dictionary[ProfileId, IEnumerable[Book]]()
    /// Held while a context has caller-owned books attached. Books share
    /// objects (authors, series, genres), so attaching one pulls in others:
    /// a save for one book on one thread could otherwise write back a stale
    /// value of a book being saved on another.
    private let attachedGate Object = Object()

    private data class FileState(State EConversionState, LastUpdate DateTime, DownloadFileName string?) { }

    init(dbDir string? = nil) {
        this.DbDir = dbDir
    }

    async func SinceLatestPurchaseDateAsync(profileId ProfileId, resync bool) DateTime {
        return await Task.Run(() -> SinceLatestPurchaseDate(profileId, resync))
    }

    async func AddRemBooksAsync(libProducts List[Product], profileId ProfileId, resync bool) {
        using let logGuard = LogGuard(3, this, () -> "#items=${libProducts.Count}, resync=$resync")
        await Task.Run(() -> AddRemBooks(libProducts, profileId, resync))
        await Task.Run(() -> CleanupDuplicateAuthors())
    }

    async func AddCoverImagesAsync(downloadFunc async (string?) -> []?uint8) {
        using let logGuard = LogGuard(3, this)
        Directory.CreateDirectory(ImgDir)
        using let dbContext = SqliteBookStore(DbDir)
        let files = Directory.GetFiles(ImgDir)
        let books = dbContext
            .Books.ReadAll()
            .Where((c Book) -> c.CoverImageFile == nil || !files.Contains(c.CoverImageFile!!))
            .ToList()
        Log(3, this, () -> "#img=${books.Count}")
        let updated = List[Book]()
        for book in books {
            Log(3, this, () -> book.ToString())
            let url string? = book.CoverImageUrl
            if url == nil {
                continue
            }
            let img[]?uint8 = await downloadFunc(url)
            if img == nil {
                continue
            }
            let ext string? = img.FindImageFormat()
            if ext == nil {
                continue
            }
            let filename = "${book.Asin}$ext"
            let path = Path.Combine(ImgDir, filename)
            try {
                await File.WriteAllBytesAsync(path, img)
                book.CoverImageFile = path
                updated.Add(book)
            } catch (exc Exception) {
                Log(1, this, () -> "Cover save failed for ${book.Asin}: ${exc.Summary()}")
            }
        }
        if updated.Count > 0 {
            using let tx = dbContext.Begin()
            for book in updated {
                dbContext.Books.Update(book, tx, "CoverImageFile")
            }
            tx.Commit()
        }
    }

    func GetBooks(profileId ProfileId) IEnumerable[Book] {
        using let logGuard = LogGuard(3, this, () -> profileId.ToString() ?? "")
        lock BookCache {
            let succ = BookCache.TryGetValue(profileId, out var cached)
            if succ {
                Log(3, this, () -> "from cache, #books=${cached.Count()}")
                return cached
            }
        }
        using let dbContext = SqliteBookStore(DbDir)
        let books = dbContext.Load(includeChapters: false).Books
        let booksByProfile = books.Where(
            (b Book) -> b.Conversion != nil && b.Conversion!!.AccountId == profileId.AccountId && b.Conversion!!.Region == profileId.Region
        )
            .ToList()
        lock BookCache {
            BookCache[profileId] = booksByProfile
        }
        Log(3, this, () -> "from DB, #books=${booksByProfile.Count()}")
        return booksByProfile
    }

    func GetAccountAliases() IEnumerable[AccountAlias] {
        using let logGuard = LogGuard(3, this)
        using let dbContext = SqliteBookStore(DbDir)
        let accounts = dbContext.Accounts.ReadAll()
        let contexts = accounts.Select((a Account) -> AccountAlias(a.AudibleId!!, a.Alias)).ToList()
        Log(3, this, () -> "#contexts=${contexts.Count}")
        return contexts
    }

    func GetAccountId(profile IProfile?, newAlias bool) AccountAliasContext {
        using let logGuard = LogGuard(3, this)
        using let dbContext = SqliteBookStore(DbDir)
        using let tx = dbContext.Begin()
        let accounts = dbContext.Accounts.ReadAll(tx)
        let GetAliasHashes = func () List[uint32] {
            return accounts
                .Where((a Account) -> !a.Alias.IsNullOrWhiteSpace())
                .Select((a Account) -> a.Alias.Checksum32())
                .ToList()
        }
        let accountId = profile!!.CustomerInfo!!.AccountId
        var account Account? = accounts.FirstOrDefault((a Account) -> a.AudibleId == accountId)
        if account == nil {
            let hashes = GetAliasHashes()
            account = Account{AudibleId: accountId}
            dbContext.Accounts.Insert(account, tx)
            tx.Commit()
            return AccountAliasContext(account.Id, profile!!.CustomerInfo!!.Name, hashes)
        } else {
            if account.Alias.IsNullOrWhiteSpace() || newAlias {
                if newAlias {
                    return AccountAliasContext(account.Id, profile!!.CustomerInfo!!.Name, GetAliasHashes()){
                        Alias = account.Alias
                    }
                } else {
                    return AccountAliasContext(account.Id, profile!!.CustomerInfo!!.Name, GetAliasHashes())
                }
            } else {
                return AccountAliasContext(account.Id, nil, nil){Alias = account.Alias}
            }
        }
    }

    /// Marks a title as no longer available in the given profile's library, after Audible denied a
    /// license for entitlement reasons.
    /// @remarks A full resync reconciles the local library against the API and marks vanished titles
    /// removed,
    /// but only when the user next runs one. Applying the same flag at the point of denial keeps the
    /// title out of the default (available-only) listings straight away, so a book whose Amazon
    /// Household sharing was withdrawn stops being offered as downloadable.
    ///
    /// Conversion state is deliberately left untouched. The caller records
    /// (cref:EConversionState.LicenseDenied), which is more informative than the generic
    /// (cref:EConversionState.Unknown) the sync path uses, and already-downloaded content
    /// must keep its state either way.
    /// @returns `true` if the title was newly marked unavailable.
    func MarkBookUnavailable(asin string, profileId ProfileId) bool {
        if asin.IsNullOrWhiteSpace() {
            return false
        }
        using let logGuard = LogGuard(3, this, () -> "asin = $asin")
        using let dbContext = SqliteBookStore(DbDir)
        using let tx = dbContext.Begin()
        let book Book? = dbContext.Load(tx, includeChapters: false).Books
            .Where((b Book) -> b.Asin == asin)
            .ToList()
            .FirstOrDefault(
            (b Book) -> b.Conversion != nil &&
                b.Conversion!!.AccountId == profileId.AccountId &&
                b.Conversion!!.Region == profileId.Region
        )
        if book == nil || (book.Deleted ?? false) {
            return false
        }
        book.Deleted = true
        dbContext.Books.Update(book, tx, "Deleted")
        tx.Commit()
        lock BookCache {
            BookCache.Remove(profileId)
        }
        Log(1, this, () -> "marked unavailable: $book")
        return true
    }

    func RemoveAccountId(key IProfileKey) bool {
        using let logGuard = LogGuard(3, this, () -> "id = ${key.Id}")
        using let dbContext = SqliteBookStore(DbDir)
        using let tx = dbContext.Begin()
        let snapshot = dbContext.Load(tx, includeChapters: false)
        let accountId string? = key.AccountId
        let account Account? = snapshot.Accounts.FirstOrDefault((a Account) -> a.AudibleId == accountId)
        if account == nil {
            return false
        }
        // Conversions reference Accounts.Id without a foreign key. Dropping the row while local
        // content still refers to it orphans that content, and registering the same Audible account
        // again allocates a fresh id, so the library would come back empty. Keep the id mapping and
        // only drop the alias in that case.
        let hasLocalContent = snapshot.Conversions.Any((c Conversion) -> c.AccountId == account.Id)
        if hasLocalContent {
            Log(3, this, () -> "id = ${account.Id} retained, local library content still references it")
            account.Alias = nil
            dbContext.Accounts.Update(account, tx, "Alias")
            tx.Commit()
            return true
        }
        dbContext.Accounts.Delete(account, tx)
        tx.Commit()
        return true
    }

    func SetAccountAlias(key IProfileKey, alias string) -> SetAccountAlias(int32(key.Id), alias)

    func SetAccountAlias(ctxt AccountAliasContext) -> SetAccountAlias(ctxt.LocalId, ctxt.Alias)

    func SaveFileNameSuffix(conversion Conversion, suffix string) {
        using let logGuard = LogGuard(4, this)
        lock attachedGate {
            using let dbContext = SqliteBookStore(DbDir)
            using let tx = dbContext.Begin()
            let saved = dbContext.Conversions.Get(conversion.Id, tx)
            if saved == nil {
                return
            }
            saved.DownloadFileName += suffix
            dbContext.Conversions.Update(saved, tx, "DownloadFileName")
            tx.Commit()
            conversion.DownloadFileName = saved.DownloadFileName
        }
    }

    func SavePersistentState(conversion Conversion, state EConversionState) {
        using let logGuard = LogGuard(4, this)
        lock attachedGate {
            using let dbContext = SqliteBookStore(DbDir)
            using let tx = dbContext.Begin()
            let conv = dbContext.Conversions.Get(conversion.Id, tx)
            if conv == nil {
                return
            }
            UpdateState(conv, state, conversion)
            dbContext.Conversions.Update(conv, tx, "State", "LastUpdate")
            tx.Commit()
        }
    }

    func RestorePersistentState(conversion Conversion) {
        using let logGuard = LogGuard(4, this)
        using let dbContext = SqliteBookStore(DbDir)
        let saved = dbContext.Conversions.Get(conversion.Id)
        if saved != nil {
            conversion.State = saved.State
        }
    }

    func GetPersistentState(conversion Conversion) EConversionState {
        using let logGuard = LogGuard(4, this)
        using let dbContext = SqliteBookStore(DbDir)
        let saved = dbContext.Conversions.Get(conversion.Id)
        return saved?.State ?? EConversionState.Unknown
    }

    func UpdateComponentProduct(componentPairs IEnumerable[ProductComponentPair]) {
        using let logGuard = LogGuard(3, this)
        lock attachedGate {
            using let dbContext = SqliteBookStore(DbDir)
            using let tx = dbContext.Begin()
            for (item, comp) in componentPairs {
                comp.RunTimeLengthSeconds = item.RuntimeLengthMin * 60
                comp.Title = item.Title
                dbContext.Components.Update(comp, tx, "RunTimeLengthSeconds", "Title")
            }
            tx.Commit()
        }
    }

    func GetChapters(item IBookCommon) {
        if item.ChapterInfo?.Chapters?.Count > 0 {
            return
        }
        using let logGuard = LogGuard(3, this, () -> item.ToString())
        try {
            lock attachedGate {
                using let dbContext = SqliteBookStore(DbDir)
                if item is Book book {
                    book.ChapterInfo = dbContext.ReadChapterInfo(book.Id, nil)
                    if book.ChapterInfo != nil {
                        book.ChapterInfo!!.Book = book
                    }
                } else if item is Component comp {
                    comp.ChapterInfo = dbContext.ReadChapterInfo(nil, comp.Id)
                    if comp.ChapterInfo != nil {
                        comp.ChapterInfo!!.Component = comp
                    }
                }
                if item.ChapterInfo?.Chapters == nil {
                    return
                }
                SortChapters(item.ChapterInfo!!.Chapters!!)
            }
        } catch (exc Exception) {
            Log(1, this, () -> ("$item, throwing${Environment.NewLine}" + "${exc.Summary()})"))
            rethrow
        }
    }

    func GetChaptersFlattened(item IBookCommon, accuChapters List[List[ChapterExtract]]) IEnumerable[
        Oahu.BooksDatabase.Chapter
    ] {
        GetChapters(item)
        let flattened = List[Oahu.BooksDatabase.Chapter]()
        GetChaptersFlattened(item.ChapterInfo?.Chapters, flattened, accuChapters, -1)
        return flattened
    }

    func UpdateLicenseAndChapters(
        license ContentLicense?,
        conversion Conversion,
        downloadQuality EDownloadQuality
    ) AudioQuality? {
        using let logGuard = LogGuard(3, this, () -> conversion.ToString())
        try {
            lock attachedGate {
                using let dbContext = SqliteBookStore(DbDir)
                using let tx = dbContext.Begin()
                conversion.DownloadUrl = license!!.ContentMetadata!!.ContentUrl.OfflineUrl
                let product = conversion.BookCommon!!
                let voucher Voucher? = license!!.Voucher
                // Key and IV
                product.LicenseKey = (voucher?.Key)!!
                product.LicenseIv = (voucher?.Iv)!!
                let aq AudioQuality? = SetDownloadFilenameAndCodec(license, conversion, downloadQuality)
                // file size
                product.FileSizeBytes = license!!.ContentMetadata?.ContentReference?.ContentSizeInBytes
                // duration
                let runtime = license!!.ContentMetadata?.ChapterInfo?.RuntimeLengthSec
                if (runtime != nil) {
                    product.RunTimeLengthSeconds = runtime
                }
                // chapters
                AddChapters(dbContext, tx, license, conversion)
                UpdateState(conversion, EConversionState.LicenseGranted)
                if product is Book book {
                    dbContext.Books.Update(book, tx, "LicenseKey", "LicenseIv", "DownloadQuality", "FileCodec",
                        "BitRate", "SampleRate", "FileSizeBytes", "RunTimeLengthSeconds")
                } else if product is Component comp {
                    dbContext.Components.Update(comp, tx, "LicenseKey", "LicenseIv", "DownloadQuality", "FileCodec",
                        "BitRate", "SampleRate", "FileSizeBytes", "RunTimeLengthSeconds")
                }
                dbContext.Conversions.Update(conversion, tx, "DownloadFileName", "State", "LastUpdate")
                tx.Commit()
                return aq
            }
        } catch (exc Exception) {
            Log(1, this, () -> ("$conversion, throwing${Environment.NewLine}" + "${exc.Summary()})"))
            rethrow
        }
    }

    func CheckUpdateFilesAndState(
        profileId ProfileId,
        downloadSettings IDownloadSettings,
        exportSettings IExportSettings?,
        callbackRefConversion(IConversion) -> void,
        interactCallback IInteractionCallback[InteractionMessage[BookLibInteract], bool?]?
    ) {
        using let lg = LogGuard(3, this)
        using let dbContext = SqliteBookStore(DbDir)
        let collectedCallbacks = List[IConversion]()
        var checkUpdateAnswer bool? = nil
        let Callback = func (conv IConversion) {
            collectedCallbacks.Add(conv)
        }
        let allConversions = dbContext.Load(includeChapters: false).Conversions
        let before = allConversions.ToDictionary((c Conversion) -> c.Id,
            (c Conversion) -> FileState(c.State, c.LastUpdate, c.DownloadFileName))
        let conversions = allConversions.Where(
            (c Conversion) -> c.AccountId == profileId.AccountId && c.Region == profileId.Region
        )
            .ToList()
        let dnlddir = downloadSettings.DownloadDirectory ?? string.Empty
        for conv in conversions {
            switch conv.State {
                case EConversionState.LocalLocked {
                    CheckLocalLocked(conv, Callback, dnlddir)
                }
                case EConversionState.LocalUnlocked {
                    CheckLocalUnlocked(conv, Callback, dnlddir)
                }
                case EConversionState.Exported {
                    CheckExported(conv, Callback, dnlddir, exportSettings?.ExportDirectory)
                }
                case EConversionState.Converted {
                    CheckConverted(conv, Callback, dnlddir)
                }
                default {
                    false
                }
            }
            CheckRemoved(conv, Callback)
        }
        if collectedCallbacks.Any() {
            if interactCallback != nil {
                checkUpdateAnswer = interactCallback.Interact(
                    InteractionMessage[BookLibInteract](
                        ECallbackType.Question3,
                        nil,
                        BookLibInteract(EBookLibInteract.CheckFile)
                    )
                )
            }
            Log(3, this, () -> "Interact response=$checkUpdateAnswer")
            if !(checkUpdateAnswer != nil) {
                return
            }
            let resolvedConversions = collectedCallbacks.Select((c IConversion) -> c.Id).Distinct()
                .Select((id int32) -> allConversions.First((c Conversion) -> c.Id == id)).ToList()
            for resolved in resolvedConversions {
                callbackRefConversion(resolved)
            }
            if checkUpdateAnswer {
                using let tx = dbContext.Begin()
                for resolved in allConversions {
                    let original = before[resolved.Id]
                    let columns = List[string]()
                    if original.State != resolved.State {
                        columns.Add("State")
                    }
                    if original.LastUpdate != resolved.LastUpdate {
                        columns.Add("LastUpdate")
                    }
                    if original.DownloadFileName != resolved.DownloadFileName {
                        columns.Add("DownloadFileName")
                    }
                    if columns.Count > 0 {
                        dbContext.Conversions.Update(resolved, tx, columns.ToArray())
                    }
                }
                tx.Commit()
            }
        }
    }

    /// Verifies that books in terminal download states (LocalUnlocked, Exported, Converted)
    /// still have their output files on disk. If a file is missing, the conversion state is
    /// reset to Remote so the book can be re-downloaded.
    /// Loads the full Book graph (same shape as (cref:GetBooks)) and populates the
    /// (cref:BookCache) so the caller always sees consistent state.
    /// @returns The number of conversions that were reset.
    func VerifyCompletedDownloads(
        profileId ProfileId,
        downloadSettings IDownloadSettings?,
        exportSettings IExportSettings?
    ) int32 {
        using let lg = LogGuard(3, this)
        using let dbContext = SqliteBookStore(DbDir)
        let books = dbContext.Load(includeChapters: false).Books
        let booksByProfile = books.Where(
            (b Book) -> b.Conversion != nil && b.Conversion!!.AccountId == profileId.AccountId && b.Conversion!!.Region == profileId.Region
        )
            .ToList()
        // Collect all conversions (book-level and component-level) in terminal states
        let candidateConversions = List[Conversion]()
        for book in booksByProfile {
            if (
                book
                    .Conversion
                    ?.State is EConversionState.LocalUnlocked or
                    EConversionState.Exported or
                    EConversionState.Converted
            ) {
                candidateConversions.Add(book.Conversion!!)
            }
            if book.Components != nil {
                for comp in book.Components!! {
                    if (
                        comp
                            .Conversion
                            ?.State is EConversionState.LocalUnlocked or
                            EConversionState.Exported or
                            EConversionState.Converted
                    ) {
                        candidateConversions.Add(comp.Conversion!!)
                    }
                }
            }
        }
        let dnldDir string? = downloadSettings?.DownloadDirectory
        let exportDir string? = exportSettings?.ExportDirectory
        let reset = List[Conversion]()
        for conv in candidateConversions {
            let fileExists = switch conv.State {
                case EConversionState.LocalUnlocked: OutputFileExists(conv, R.DecryptedFileExt, dnldDir)
                case EConversionState.Exported: OutputFileExists(conv, R.ExportedFileExt, exportDir)
                case EConversionState.Converted: ConvertedFilesExist(conv)
                default: true
            }
            if !fileExists {
                Log(
                    3,
                    this,
                    () -> "output file missing for \"${conv.DownloadFileName}\" (state=${conv.State}), resetting to Remote"
                )
                UpdateState(conv, EConversionState.Remote)
                conv.DownloadFileName = nil
                reset.Add(conv)
            }
        }
        let resetCount = reset.Count
        if resetCount > 0 {
            using let tx = dbContext.Begin()
            for conv in reset {
                dbContext.Conversions.Update(conv, tx, "State", "LastUpdate", "DownloadFileName")
            }
            tx.Commit()
            Log(3, this, () -> "reset $resetCount conversion(s) to Remote")
        }
        // Populate the book cache with the objects we just loaded and verified.
        // GetBooks() will return these exact instances, avoiding stale reads.
        lock BookCache {
            BookCache[profileId] = booksByProfile
        }
        Log(3, this, () -> "cached ${booksByProfile.Count} book(s)")
        return resetCount
    }

    private func SetAccountAlias(id int32, alias string?) {
        using let logGuard = LogGuard(3, this, () -> "id = $id, alias = \"$alias\"")
        if alias.IsNullOrWhiteSpace() {
            return
        }
        using let dbContext = SqliteBookStore(DbDir)
        using let tx = dbContext.Begin()
        let account = dbContext.Accounts.Get(id, tx)
        if account == nil {
            return
        }
        account.Alias = alias!!
        dbContext.Accounts.Update(account, tx, "Alias")
        tx.Commit()
    }

    private func CheckRemoved(conv Conversion, callback(IConversion?) -> void) {
        let book Book? = conv.Book
        if book?.Deleted == nil {
            return
        }
        let removed = book.Deleted!!
        if removed {
            if conv.State > EConversionState.Unknown && conv.State < EConversionState.LocalLocked {
                UpdateState(conv, EConversionState.Unknown)
                callback(conv)
                Log(3, this, () -> "removed: $conv")
            }
            for comp in book.Components!! {
                let cconv Conversion? = comp.Conversion
                if cconv!!.State > EConversionState.Unknown && cconv!!.State < EConversionState.LocalLocked {
                    UpdateState(cconv, EConversionState.Unknown)
                    callback(cconv!!)
                    Log(3, this, () -> "removed: $cconv")
                }
            }
        } else {
            if conv.State == EConversionState.Unknown {
                UpdateState(conv, EConversionState.Remote)
                callback(conv)
                Log(3, this, () -> "re-added: $conv")
            }
            for comp in book.Components!! {
                let cconv Conversion? = comp.Conversion
                if cconv!!.State == EConversionState.Unknown {
                    UpdateState(cconv, EConversionState.Remote)
                    callback(cconv!!)
                    Log(3, this, () -> "re-added: $cconv")
                }
            }
        }
    }

    private func CheckLocalLocked(
        conv Conversion,
        callback((IConversion) -> void)?,
        downloadDirectory string
    ) bool -> CheckFile(
        conv,
        R.EncryptedFileExt,
        callback,
        downloadDirectory,
        EConversionState.Remote,
        ECheckFile.DeleteIfMissing | ECheckFile.Relocatable
    )

    private func CheckLocalUnlocked(conv Conversion, callback((IConversion) -> void)?, downloadDirectory string) bool {
        return CheckLocal(conv, callback, downloadDirectory)
    }

    private func CheckLocal(
        conv Conversion,
        callback((IConversion) -> void)?,
        downloadDirectory string,
        transientfallback EConversionState? = nil
    ) bool {
        var succ = CheckFile(
            conv,
            R.DecryptedFileExt,
            callback,
            downloadDirectory,
            EConversionState.LocalLocked,
            ECheckFile.Relocatable,
            transientfallback
        )
        if !succ {
            succ = CheckFile(
                conv,
                R.EncryptedFileExt,
                callback,
                downloadDirectory,
                EConversionState.Remote,
                ECheckFile.DeleteIfMissing | ECheckFile.Relocatable,
                transientfallback
            )
        }
        return succ
    }

    private func CheckExported(
        conv Conversion,
        callback((IConversion) -> void)?,
        downloadDirectory string,
        exportDirectory string?
    ) bool {
        var succ = CheckFile(
            conv,
            R.ExportedFileExt,
            callback,
            exportDirectory,
            EConversionState.LocalUnlocked,
            ECheckFile.None,
            EConversionState.ConvertedUnknown
        )
        if !succ {
            succ = CheckLocal(conv, callback, downloadDirectory, EConversionState.ConvertedUnknown)
        }
        return succ
    }

    private func CheckConverted(conv Conversion, callback((IConversion) -> void)?, downloadDirectory string) bool {
        var succ = CheckConvertedFiles(conv, callback)
        if !succ {
            succ = CheckLocal(conv, callback, downloadDirectory, EConversionState.ConvertedUnknown)
        }
        return succ
    }

    private func CheckConvertedFiles(conv Conversion, callback((IConversion) -> void)?) bool {
        let dir = conv.DestDirectory.AsUncIfLong()
        var exists = false
        if Directory.Exists(dir) {
            let files = Directory.GetFiles(dir)
            exists = files
                .Select((f string) -> Path.GetExtension(f).ToLower())
                .Where((e string) -> BookLibrary.Extensions.Contains(e))
                .Any()
        }
        if exists {
            return true
        } else {
            Log(3, this, () -> "not found: \"${conv.DownloadFileName.GetDownloadFileNameWithoutExtension()}\"")
            conv.State = EConversionState.ConvertedUnknown
            callback?(conv)
            return false
        }
    }

    private func CheckFile(
        conv Conversion,
        ext string?,
        callback((IConversion) -> void)?,
        downloadDirectory string?,
        fallback EConversionState,
        flags ECheckFile,
        transientfallback EConversionState? = nil
    ) bool {
        if flags.HasFlag(ECheckFile.Relocatable) {
            if downloadDirectory == nil {
                return false
            }
            var path = (conv.DownloadFileName + ext).AsUncIfLong()
            if File.Exists(path) {
                return true
            }
            if conv.DownloadFileName != nil {
                let filename string? = conv.DownloadFileName.GetDownloadFileNameWithoutExtension()
                let pathStub = Path.Combine(downloadDirectory, filename!!)
                path = (pathStub + ext).AsUncIfLong()
                if File.Exists(path) {
                    conv.DownloadFileName = pathStub
                    return true
                }
            }
        } else {
            let filename string? = conv.DownloadFileName.GetDownloadFileNameWithoutExtension()
            let pathStub = Path.Combine(downloadDirectory!!, filename!!)
            let path = (pathStub + ext).AsUncIfLong()
            if File.Exists(path) {
                return true
            }
        }
        Log(3, this, () -> "not found \"$ext\": \"${conv.DownloadFileName.GetDownloadFileNameWithoutExtension()}\"")
        if flags.HasFlag(ECheckFile.DeleteIfMissing) {
            conv.DownloadFileName = nil
        }
        if (transientfallback != nil) {
            let tmp Conversion? = conv.Copy()
            tmp!!.State = transientfallback
            callback?(tmp!!)
        }
        UpdateState(conv, fallback)
        if !(transientfallback != nil) {
            callback?(conv)
        }
        return false
    }

    private func AddRemBooks(libProducts List[Product], profileId ProfileId, resync bool) {
        let invalidated = HashSet[ProfileId]{profileId}
        lock BookCache {
            BookCache.Remove(profileId)
        }
        try {
            using let db = SqliteBookStore(DbDir)
            for var start = 0; start < libProducts.Count; start += PageSize {
                let count = Math.Min(libProducts.Count - start, PageSize)
                AddPageBooks(db, libProducts.GetRange(start, count), profileId, resync, invalidated)
            }
            if resync {
                RemoveBooks(db, libProducts, profileId)
            }
        } finally {
            lock BookCache {
                for profile in invalidated {
                    BookCache.Remove(profile)
                }
            }
        }
    }

    private func SinceLatestPurchaseDate(profileId ProfileId, resync bool) DateTime {
        var dt = DateTime(1970, 1, 1)
        if resync {
            return dt
        }
        using let db = SqliteBookStore(DbDir)
        using let tx = db.Begin(deferred: true)
        let ownedIds = HashSet[int32](
            db.Conversions.ReadAll(tx)
                .Where(
                    (c Conversion) -> c.BookId != nil &&
                        c.AccountId == profileId.AccountId &&
                        c.Region == profileId.Region
                )
                .Select((c Conversion) -> c.BookId.Value)
        )
        let latest = db.Books.ReadAll(tx)
            .Where((b Book) -> b.PurchaseDate != nil && ownedIds.Contains(b.Id))
            .Select((b Book) -> b.PurchaseDate)
            .Max()
        tx.Commit()
        if latest != nil && latest.Value != default(DateTime) {
            dt = latest.Value + TimeSpan.FromMilliseconds(1)
        }
        return dt
    }

    private func CleanupDuplicateAuthors() {
        using let db = SqliteBookStore(DbDir)
        using let tx = db.Begin()
        let duplicates = db.Authors.ReadAll(tx)
            .GroupBy((x Oahu.BooksDatabase.Author) -> x.Name!!)
            .Where((g IGrouping[string, Oahu.BooksDatabase.Author]) -> g.Count() > 1)
            .ToList()
        if duplicates.Count == 0 {
            return
        }
        let authorBooks = db.AuthorBook.ReadAll(tx).ToLookup((link AuthorBook) -> link.AuthorsId)
        const PseudoKeyLength = 7
        var merged = false
        for d in duplicates {
            let asinAuthor Oahu.BooksDatabase.Author? = d.FirstOrDefault(
                (d Oahu.BooksDatabase.Author) -> (d.Asin?.Length ?? 0) > PseudoKeyLength
            )
            if asinAuthor == nil {
                continue
            }
            let canonicalBooks = HashSet[int32](authorBooks[asinAuthor.Id].Select((link AuthorBook) -> link.BooksId))
            for author in d {
                if author == asinAuthor {
                    continue
                }
                for link in authorBooks[author.Id] {
                    if canonicalBooks.Add(link.BooksId) {
                        db.AuthorBook.Insert(AuthorBook(asinAuthor.Id, link.BooksId), tx)
                    }
                    db.AuthorBook.Delete(link, tx)
                }
                db.Authors.Delete(author, tx)
                merged = true
            }
        }
        tx.Commit()
        if merged {
            lock BookCache {
                BookCache.Clear()
            }
        }
    }

    private func AddPageBooks(
        db SqliteBookStore,
        products IEnumerable[Product],
        profileId ProfileId,
        resync bool,
        invalidated HashSet[ProfileId]
    ) {
        try {
            using let logGuard = LogGuard(3, this, () -> "#items=${products.Count()}")
            using let tx = db.Begin()
            let snapshot = db.Load(tx, includeChapters: false)
            let bcl = BookCompositeLists(
                snapshot.Books.Where((b Book) -> b.Asin != nil).ToDictionary((b Book) -> b.Asin!!),
                HashSet[int32](snapshot.Accounts.Select((a Account) -> a.Id)),
                snapshot.Series.ToList(),
                snapshot.Authors.ToList(),
                snapshot.Narrators.ToList(),
                snapshot.Genres.ToList(),
                snapshot.Ladders.ToList(),
                snapshot.Rungs.ToList(),
                snapshot.Codecs.ToList(),
                snapshot.PseudoAsins.ToList()
            )
            for product in products {
                try {
                    if product.Asin != nil && bcl.Books.TryGetValue(product.Asin, out var existing) {
                        let previous = Readd(db, tx, bcl.AccountIds, existing, profileId, resync)
                        if previous != nil {
                            invalidated.Add(previous)
                        }
                        continue
                    }
                    let book = AddBook(db, tx, product)
                    AddComponents(db, tx, book, product.Relationships)
                    AddConversions(db, tx, book, profileId)
                    AddSeries(db, tx, book, bcl.Series, product.Relationships)
                    AddPersons(
                        db, tx, book, bcl.PseudoAsins, EPseudoAsinId.Author,
                        db.Authors, bcl.Authors, product.Authors, book.Authors!!,
                        (a Oahu.BooksDatabase.Author) -> { db.AuthorBook.Insert(AuthorBook(a.Id, book.Id), tx) }
                    )
                    AddPersons(
                        db, tx, book, bcl.PseudoAsins, EPseudoAsinId.Narrator,
                        db.Narrators, bcl.Narrators, product.Narrators, book.Narrators!!,
                        (n Oahu.BooksDatabase.Narrator) -> { db.BookNarrator.Insert(BookNarrator(book.Id, n.Id), tx) }
                    )
                    AddGenres(db, tx, book, bcl.Genres, bcl.Ladders, bcl.Rungs, product.CategoryLadders)
                    AddCodecs(db, tx, book, bcl.Codecs, product.AvailableCodecs)
                    if book.Asin != nil {
                        bcl.Books.Add(book.Asin!!, book)
                    }
                    Log(3, this, () -> "added: $book")
                } catch (exc Exception) {
                    Log(
                        1,
                        this,
                        () -> (
                            "asin=${product.Asin}, \"${product.Title}\", throwing${Environment.NewLine}" +
                                "${exc.Summary()})"
                        )
                    )
                    rethrow
                }
            }
            tx.Commit()
        } catch (exc SqliteException) {
            Log(1, this, () -> exc.ToString())
            rethrow
        } catch (exc Exception) {
            Log(1, this, () -> exc.Summary())
            rethrow
        }
    }

    private func Readd(
        db SqliteBookStore,
        tx SqliteTransaction,
        accountIds HashSet[int32],
        book Book,
        profileId ProfileId,
        resync bool
    ) ProfileId? {
        let conversion = book.Conversion
        if conversion == nil {
            return nil
        }
        let restore = resync && (book.Deleted ?? false)
        // Account deletion leaves conversions behind. A title in the current profile's
        // library may be adopted if its old account no longer exists.
        let adopt = (conversion.AccountId != profileId.AccountId || conversion.Region != profileId.Region) &&
            !accountIds.Contains(conversion.AccountId)
        if adopt {
            Log(3, this, () -> "adopted from orphaned account ${conversion.AccountId}: $book")
        }
        if !restore && !adopt {
            return nil
        }
        let previous = ProfileId(conversion.AccountId, conversion.Region)
        let state EConversionState? = if restore { EConversionState.Remote } else { nil }
        UpdateSyncConversion(db, tx, conversion, profileId, state)
        for comp in book.Components!! {
            UpdateSyncConversion(db, tx, comp.Conversion, profileId, state)
        }
        if restore {
            book.Deleted = false
            db.Books.Update(book, tx, "Deleted")
            Log(3, this, () -> "readded: $book")
        }
        return previous
    }

    private func UpdateSyncConversion(
        db SqliteBookStore,
        tx SqliteTransaction,
        conversion Conversion?,
        profileId ProfileId?,
        state EConversionState?
    ) {
        if conversion == nil {
            return
        }
        let columns = List[string]()
        if profileId != nil {
            if conversion.AccountId != profileId.AccountId {
                conversion.AccountId = profileId.AccountId
                columns.Add("AccountId")
            }
            if conversion.Region != profileId.Region {
                conversion.Region = profileId.Region
                columns.Add("Region")
            }
        }
        if state != nil && conversion.State < EConversionState.LocalLocked {
            UpdateState(conversion, state.Value)
            columns.Add("State")
            columns.Add("LastUpdate")
        }
        if columns.Count > 0 {
            db.Conversions.Update(conversion, tx, columns.ToArray())
        }
    }

    private func RemoveBooks(
        db SqliteBookStore,
        products IEnumerable[Product],
        profileId ProfileId
    ) {
        try {
            using let logGuard = LogGuard(3, this, () -> "#items=${products.Count()}")
            using let tx = db.Begin()
            let currentAsins = HashSet[string](products.Select((p Product) -> p.Asin))
            let removed = db.Load(tx, includeChapters: false).Books
                .Where((b Book) -> b.Asin != nil && !currentAsins.Contains(b.Asin!!))
                .ToList()
            if removed.Count == 0 {
                return
            }
            Log(3, this, () -> "# to be removed=${removed.Count} (not yet filtered by profile)")
            var nRemoved = 0
            for book in removed {
                let conversion = book.Conversion
                if conversion == nil {
                    continue
                }
                if conversion.AccountId != profileId.AccountId || conversion.Region != profileId.Region {
                    Log(3, this, () -> "different profile, ignored: ${book.Asin}")
                    continue
                }
                book.Deleted = true
                db.Books.Update(book, tx, "Deleted")
                UpdateSyncConversion(db, tx, conversion, nil, EConversionState.Unknown)
                for comp in book.Components!! {
                    UpdateSyncConversion(db, tx, comp.Conversion, nil, EConversionState.Unknown)
                }
                Log(3, this, () -> "marked as removed: $book")
                nRemoved++
            }
            tx.Commit()
            Log(3, this, () -> "# actually marked as removed=$nRemoved")
        } catch (exc Exception) {
            Log(1, this, () -> exc.Summary())
            rethrow
        }
    }

    private func GetChaptersFlattened(
        source IEnumerable[Oahu.BooksDatabase.Chapter]?,
        dest List[Oahu.BooksDatabase.Chapter],
        accuChapters List[List[ChapterExtract]]?,
        level int32
    ) {
        var level = level
        if source.IsNullOrEmpty() {
            return
        }
        using let rg = ResourceGuard(
            (x bool) -> {
                if x {
                    level++
                } else {
                    level--
                }
            }
        )
        if accuChapters?.Count < level + 1 {
            accuChapters?.Add(List[ChapterExtract]())
        }
        let accu List[ChapterExtract]? = accuChapters?[level]
        for ch in source {
            dest.Add(Oahu.BooksDatabase.Chapter(ch))
            accu?.Add(ChapterExtract(ch.Title!!, ch.LengthMs))
            GetChaptersFlattened(ch.Chapters, dest, accuChapters, level)
        }
    }

    private func SortChapters(chapters ICollection[Oahu.BooksDatabase.Chapter]) {
        if chapters.IsNullOrEmpty() {
            return
        }
        if chapters is List[Oahu.BooksDatabase.Chapter]list {
            list.Sort(
                (x Oahu.BooksDatabase.Chapter, y Oahu.BooksDatabase.Chapter) -> x.StartOffsetMs.CompareTo(
                    y.StartOffsetMs
                )
            )
        }
        chapters.ForEach((ch Oahu.BooksDatabase.Chapter) -> SortChapters(ch.Chapters!!))
    }

    shared {
        private const PageSize int32 = 200
        private const RegexSeriesPattern string = "(\\d+)(\\.(\\d+))?"
        private let Extensions IEnumerable[string] = []string{".m3u", ".mp3", ".m4a", ".m4b"}
        private let RegexSeries Regex = Regex(RegexSeriesPattern, RegexOptions.Compiled)

        private func OutputFileExists(conv Conversion, ext string?, directory string?) bool {
            if conv.DownloadFileName != nil {
                // Check using the stored full path
                let path = (conv.DownloadFileName + ext).AsUncIfLong()
                if File.Exists(path) {
                    return true
                }
            }
            // Check in the configured directory (file may have been relocated)
            if conv.DownloadFileName != nil && directory != nil {
                let filename string? = conv.DownloadFileName.GetDownloadFileNameWithoutExtension()
                let path = Path.Combine(directory, filename + ext).AsUncIfLong()
                if File.Exists(path) {
                    return true
                }
            }
            return false
        }

        private func ConvertedFilesExist(conv Conversion) bool {
            let dir string? = conv.DestDirectory?.AsUncIfLong()
            if dir == nil || !Directory.Exists(dir) {
                return false
            }
            return Directory
                .GetFiles(dir)
                .Select((f string) -> Path.GetExtension(f).ToLower())
                .Any((e string) -> BookLibrary.Extensions.Contains(e))
        }

        private func AddChapters(dbContext SqliteBookStore, tx SqliteTransaction, license ContentLicense?, conversion Conversion) {
            let source Oahu.Audible.Json.ChapterInfo? = license?.ContentMetadata?.ChapterInfo
            if source == nil {
                return
            }
            let product = conversion.BookCommon!!
            let chapterInfo = Oahu.BooksDatabase.ChapterInfo()
            if product is Book book {
                let old = dbContext.ReadChapterInfo(book.Id, nil, tx)
                if old != nil {
                    dbContext.ChapterInfos.Delete(old, tx)
                }
                chapterInfo.Book = book
                book.ChapterInfo = chapterInfo
            } else if product is Component comp {
                let old = dbContext.ReadChapterInfo(nil, comp.Id, tx)
                if old != nil {
                    dbContext.ChapterInfos.Delete(old, tx)
                }
                chapterInfo.Component = comp
                comp.ChapterInfo = chapterInfo
            }
            chapterInfo.BrandIntroDurationMs = source.BrandIntroDurationMs ?? 0
            chapterInfo.BrandOutroDurationMs = source.BrandOutroDurationMs ?? 0
            chapterInfo.IsAccurate = source.IsAccurate
            chapterInfo.RuntimeLengthMs = source.RuntimeLengthMs ?? 0
            dbContext.ChapterInfos.Insert(chapterInfo, tx)
            if source.Chapters.IsNullOrEmpty() {
                return
            }
            for ch in source.Chapters {
                let chapter = Oahu.BooksDatabase.Chapter()
                chapterInfo.Chapters!!.Add(chapter)
                chapter.ChapterInfo = chapterInfo
                SetChapter(ch, chapter)
                dbContext.Chapters.Insert(chapter, tx)
                if !ch.Chapters.IsNullOrEmpty() {
                    AddChapters(dbContext, tx, ch, chapter)
                }
            }
        }

        private func UpdateState(conversion Conversion?, state EConversionState, original Conversion? = nil) {
            conversion!!.State = state
            conversion!!.LastUpdate = DateTime.UtcNow
            if original != nil {
                original.State = conversion!!.State
                original.LastUpdate = conversion!!.LastUpdate
                original.PersistState = conversion!!.State
            }
        }

        private func SetDownloadFilenameAndCodec(
            license ContentLicense?,
            conversion Conversion,
            downloadQuality EDownloadQuality
        ) AudioQuality? {
            let product = conversion.BookCommon!!
            product.DownloadQuality = downloadQuality
            // download destination
            let dir string? = conversion.DownloadFileName
            let sb = StringBuilder()
            // title plus asin plus codec.aaxc.m4b
            var title = product.Title.Prune()!!
            title = title.Substring(0, Math.Min(20, title.Length))
            sb.Append(title)
            let asin = product.Asin!!
            sb.Append("_${asin}_LC")
            var aq AudioQuality? = nil
            let format string? = license!!.ContentMetadata?.ContentReference?.ContentFormat?.ToLower()
            let succ = ExCodec.TryParseCodec(format, out var codec)
            if succ {
                product.FileCodec = codec
                aq = codec.ToQuality()
                if aq != nil {
                    product.BitRate = aq.BitRate
                    product.SampleRate = aq.SampleRate
                    if (aq.BitRate != nil) {
                        sb.Append("_${aq.BitRate!!}")
                    }
                    if (aq.SampleRate != nil) {
                        sb.Append("_${aq.SampleRate!!}")
                    }
                }
            }
            let filename = sb.ToString() // + ".aaxc.m4b";
            let path = Path.Combine(dir!!, filename)
            conversion.DownloadFileName = path
            return aq
        }

        private func SetChapter(src Oahu.Audible.Json.Chapter, chapter Oahu.BooksDatabase.Chapter) {
            chapter.LengthMs = src.LengthMs ?? 0
            chapter.StartOffsetMs = src.StartOffsetMs ?? 0
            chapter.Title = src.Title
        }

        private func AddChapters(
            dbContext SqliteBookStore,
            tx SqliteTransaction,
            source Oahu.Audible.Json.Chapter?,
            parent Oahu.BooksDatabase.Chapter
        ) {
            for ch in source!!.Chapters {
                let chapter = Oahu.BooksDatabase.Chapter()
                parent.Chapters!!.Add(chapter)
                chapter.ParentChapter = parent
                SetChapter(ch, chapter)
                dbContext.Chapters.Insert(chapter, tx)
                if !ch.Chapters.IsNullOrEmpty() {
                    AddChapters(dbContext, tx, ch, chapter)
                }
            }
        }

        private func AddBook(db SqliteBookStore, tx SqliteTransaction, product Product) Book {
            let book = Book{
                Asin: product.Asin,
                Title: product.Title,
                Subtitle: product.Subtitle,
                PublisherName: product.PublisherName,
                PublisherSummary: product.PublisherSummary,
                MerchandisingSummary: product.MerchandisingSummary,
                AverageRating: product.Rating?.OverallDistribution?.AverageRating,
                RunTimeLengthSeconds: if (product.RuntimeLengthMin != nil) {
                    product.RuntimeLengthMin!!* 60
                } else {
                    nil
                },
                AdultProduct: product.IsAdultProduct,
                PurchaseDate: product.PurchaseDate,
                ReleaseDate: product.ReleaseDate ?? product.IssueDate,
                Language: product.Language,
                CoverImageUrl: product.ProductImages?.Image500!!,
                Sku: product.Sku,
                SkuLite: product.SkuLite
            }
            let succ = Enum.TryParse[EDeliveryType](product.ContentDeliveryType, out var deltype)
            if succ {
                book.DeliveryType = deltype
            }
            if !product.FormatType.IsNullOrEmpty() {
                book.Unabridged = product.FormatType == "unabridged"
            }
            db.Books.Insert(book, tx)
            return book
        }

        private func AddComponents(
            db SqliteBookStore,
            tx SqliteTransaction,
            book Book,
            itmRelations IEnumerable[Relationship]?
        ) {
            let relations List[Relationship]? = itmRelations?.Where(
                (r Relationship) -> r.RelationshipToProduct == "child" && r.RelationshipType == "component"
            )
                .ToList()
            if relations.IsNullOrEmpty() {
                return
            }
            for rel in relations!! {
                int32.TryParse(rel.Sort, out var partNum)
                let component = Component{
                    Asin: rel.Asin,
                    Title: rel.Title,
                    Sku: rel.Sku,
                    SkuLite: rel.SkuLite,
                    PartNumber: partNum,
                    Book: book
                }
                db.Components.Insert(component, tx)
                book.Components!!.Add(component)
            }
        }

        private func AddSeries(
            db SqliteBookStore,
            tx SqliteTransaction,
            book Book,
            series ICollection[Oahu.BooksDatabase.Series],
            itmRelations IEnumerable[Relationship]?
        ) {
            if itmRelations == nil {
                return
            }
            let itmSeries = itmRelations.Where(
                (r Relationship) -> r.RelationshipToProduct == "parent" && r.RelationshipType == "series"
            )
                .ToList()
            for itmSerie in itmSeries {
                var serie Oahu.BooksDatabase.Series? = series.FirstOrDefault(
                    (s Oahu.BooksDatabase.Series) -> s.Asin == itmSerie.Asin
                )
                if serie == nil {
                    serie = Oahu
                        .BooksDatabase
                        .Series{
                        Asin: itmSerie.Asin,
                        Title: itmSerie.Title,
                        Sku: itmSerie.Sku,
                        SkuLite: itmSerie.SkuLite
                    }
                    db.Series.Insert(serie, tx)
                    series.Add(serie)
                }
                let seriesBook = SeriesBook{Book: book, Series: serie, Sequence: itmSerie.Sequence}
                var succ = int32.TryParse(itmSerie.Sort, out var sort)
                if succ {
                    seriesBook.Sort = sort
                }
                let match = RegexSeries.Match(itmSerie.Sequence)
                if match.Success {
                    let n = match.Groups.Count
                    if n >= 2 {
                        let major = match.Groups[1].Value
                        succ = int32.TryParse(major, out var num)
                        if succ {
                            seriesBook.BookNumber = num
                            if n >= 3 {
                                let minor = match.Groups[3].Value
                                succ = int32.TryParse(minor, out var subnum)
                                if succ {
                                    seriesBook.SubNumber = int32.Parse(minor)
                                }
                            }
                        }
                    }
                }
                db.SeriesBooks.Insert(seriesBook, tx)
                book.Series!!.Add(seriesBook)
            }
        }

        private func AddPersons[TPerson Oahu.BooksDatabase.IPerson class init()](
            db SqliteBookStore,
            tx SqliteTransaction,
            book Book,
            pseudoAsins ICollection[PseudoAsin],
            pseudoId EPseudoAsinId,
            table SqliteTable[TPerson],
            persons ICollection[TPerson],
            itmPersons IEnumerable[Oahu.Audible.Json.IPerson]?,
            bookPersons ICollection[TPerson],
            insertJoin(TPerson) -> void
        ) {
            if itmPersons == nil {
                return
            }
            for itmPerson in itmPersons {
                var person TPerson? = nil
                var asin = itmPerson.Asin
                if asin == nil {
                    person = persons.FirstOrDefault((a TPerson) -> a.Name == itmPerson.Name)
                    if person == nil {
                        asin = NextPseudoAsin(db, tx, pseudoAsins, pseudoId)
                    }
                }
                if person == nil {
                    person = persons.FirstOrDefault((a TPerson) -> a.Asin == asin)
                }
                if person == nil {
                    person = TPerson{Asin: asin, Name: itmPerson.Name}
                    table.Insert(person, tx)
                    persons.Add(person)
                }
                if !bookPersons.Contains(person) {
                    insertJoin(person)
                    person.Books!!.Add(book)
                    bookPersons.Add(person)
                }
            }
        }

        private func NextPseudoAsin(
            db SqliteBookStore,
            tx SqliteTransaction,
            pseudoAsins ICollection[PseudoAsin],
            id EPseudoAsinId
        ) string {
            var counter PseudoAsin? = pseudoAsins.FirstOrDefault((p PseudoAsin) -> p.Id == id)
            if counter == nil {
                counter = PseudoAsin{Id: id, LatestId: 1}
                db.PseudoAsins.Insert(counter, tx)
                pseudoAsins.Add(counter)
            } else {
                counter.LatestId++
                db.PseudoAsins.Update(counter, tx, "LatestId")
            }
            return counter.LatestId.ToString("D7")
        }

        private func AddGenres(
            db SqliteBookStore,
            tx SqliteTransaction,
            book Book,
            genres ICollection[Genre],
            ladders ICollection[Oahu.BooksDatabase.Ladder],
            rungs ICollection[Rung],
            itmCategories IEnumerable[Category]?
        ) {
            // local function
            let Equals = func (oldLadder Oahu.BooksDatabase.Ladder, newLadder Oahu.BooksDatabase.Ladder?) bool {
                if newLadder!!.Rungs!!.Count != oldLadder.Rungs!!.Count {
                    return false
                }
                let rungs = oldLadder.Rungs!!.OrderBy((r Rung) -> r.OrderIdx)
                let iter1 = newLadder!!.Rungs!!.GetEnumerator()
                let iter2 = rungs.GetEnumerator()
                while iter1.MoveNext() {
                    iter2.MoveNext()
                    let r1 = iter1.Current
                    let r2 = iter2.Current
                    if r1.Genre != r2.Genre {
                        return false
                    }
                }
                return true
            }
            if itmCategories == nil {
                return
            }
            let categories = itmCategories.Where((c Category) -> c.Root == "Genres").ToList()
            for category in categories {
                var ladder Oahu.BooksDatabase.Ladder? = Oahu.BooksDatabase.Ladder()
                for var i = 0; i < category.Ladder.Length; i++ {
                    let itmLadder = category.Ladder[i]
                    let idx = i + 1
                    let succ = int64.TryParse(itmLadder.Id, out var id)
                    if !succ {
                        continue
                    }
                    var genre Genre? = genres.FirstOrDefault((g Genre) -> g.ExternalId == id)
                    if genre == nil {
                        genre = Genre{ExternalId: id, Name: itmLadder.Name}
                        db.Genres.Insert(genre, tx)
                        genres.Add(genre)
                    }
                    if !book.Genres!!.Contains(genre) {
                        db.BookGenre.Insert(BookGenre(book.Id, genre.Id), tx)
                        book.Genres!!.Add(genre)
                    }
                    var rung Rung? = rungs.FirstOrDefault((r Rung) -> r.OrderIdx == idx && r.Genre == genre)
                    if rung == nil {
                        rung = Rung{OrderIdx: idx, Genre: genre, GenreId: genre.Id}
                        db.Rungs.Insert(rung, tx)
                        rungs.Add(rung)
                    }
                    ladder!!.Rungs!!.Add(rung)
                }
                let existingLadder Oahu.BooksDatabase.Ladder? = ladders.FirstOrDefault(
                    (l Oahu.BooksDatabase.Ladder) -> Equals(l, ladder)
                )
                if existingLadder == nil {
                    db.Ladders.Insert(ladder!!, tx)
                    for rung in ladder!!.Rungs!! {
                        db.LadderRung.Insert(LadderRung(ladder!!.Id, rung.OrderIdx, rung.GenreId), tx)
                    }
                    ladders.Add(ladder!!)
                } else {
                    ladder = existingLadder
                }
                if !book.Ladders!!.Contains(ladder!!) {
                    db.BookLadder.Insert(BookLadder(book.Id, ladder!!.Id), tx)
                    book.Ladders!!.Add(ladder!!)
                }
            }
        }

        private func AddCodecs(
            db SqliteBookStore,
            tx SqliteTransaction,
            book Book,
            codecList ICollection[Oahu.BooksDatabase.Codec],
            itmCodecs IEnumerable[Oahu.Audible.Json.Codec]?
        ) {
            if itmCodecs == nil {
                return
            }
            for itmCodec in itmCodecs {
                let succ = ExCodec.TryParseCodec(itmCodec.Name, out var codecName)
                if !succ {
                    continue
                }
                var codec Oahu.BooksDatabase.Codec? = codecList.FirstOrDefault(
                    (c Oahu.BooksDatabase.Codec) -> c.Name == codecName
                )
                if codec == nil {
                    codec = Oahu.BooksDatabase.Codec{Name: codecName}
                    db.Codecs.Insert(codec, tx)
                    codecList.Add(codec)
                }
                if !book.Codecs!!.Contains(codec) {
                    db.BookCodec.Insert(BookCodec(book.Id, codec.Id), tx)
                    book.Codecs!!.Add(codec)
                }
            }
        }

        private func AddConversions(db SqliteBookStore, tx SqliteTransaction, book Book, profileId ProfileId) {
            let bookConversion = Conversion{AccountId: profileId.AccountId, Region: profileId.Region, Book: book}
            UpdateState(bookConversion, EConversionState.Remote)
            book.Conversion = bookConversion
            db.Conversions.Insert(bookConversion, tx)
            for component in book.Components!! {
                if component.Conversion != nil {
                    continue
                }
                let conversion = Conversion{
                    State: EConversionState.Remote,
                    AccountId: profileId.AccountId,
                    Region: profileId.Region,
                    Component: component
                }
                component.Conversion = conversion
                db.Conversions.Insert(conversion, tx)
            }
        }
    }
}
