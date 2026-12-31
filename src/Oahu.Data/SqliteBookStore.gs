package Oahu.BooksDatabase

import Microsoft.Data.Sqlite
import Oahu.Aux
import System
import System.Collections.Generic
import System.Data
import System.IO
import System.Linq

/// Opens an already initialized database on first use; does not create or migrate it.
class SqliteBookStore : IDisposable {
    private let connection SqliteConnection
    private var disposed bool

    init(directory string? = nil, filename string? = nil) {
        DbPath = Path.Combine(directory ?? Path.Combine(ApplEnv.LocalApplDirectory, "data"), filename ?? "audiobooks.db")
        connection = SqliteConnection(SqliteConnectionStringBuilder{
            DataSource: DbPath,
            Mode: SqliteOpenMode.ReadWrite,
            ForeignKeys: true
        }.ToString())
        Accounts = SqliteBookMappings.Accounts(Open)
        Authors = SqliteBookMappings.Authors(Open)
        Books = SqliteBookMappings.Books(Open)
        ChapterInfos = SqliteBookMappings.ChapterInfos(Open)
        Chapters = SqliteBookMappings.Chapters(Open)
        Codecs = SqliteBookMappings.Codecs(Open)
        Components = SqliteBookMappings.Components(Open)
        Conversions = SqliteBookMappings.Conversions(Open)
        Genres = SqliteBookMappings.Genres(Open)
        Ladders = SqliteBookMappings.Ladders(Open)
        Narrators = SqliteBookMappings.Narrators(Open)
        PseudoAsins = SqliteBookMappings.PseudoAsins(Open)
        Rungs = SqliteBookMappings.Rungs(Open)
        Series = SqliteBookMappings.Series(Open)
        SeriesBooks = SqliteBookMappings.SeriesBooks(Open)
        AuthorBook = SqliteBookMappings.AuthorBook(Open)
        BookCodec = SqliteBookMappings.BookCodec(Open)
        BookGenre = SqliteBookMappings.BookGenre(Open)
        BookLadder = SqliteBookMappings.BookLadder(Open)
        BookNarrator = SqliteBookMappings.BookNarrator(Open)
        LadderRung = SqliteBookMappings.LadderRung(Open)
    }

    prop DbPath string { get; }
    prop Accounts SqliteTable[Account] { get; }
    prop Authors SqliteTable[Author] { get; }
    prop Books SqliteTable[Book] { get; }
    prop ChapterInfos SqliteTable[ChapterInfo] { get; }
    prop Chapters SqliteTable[Chapter] { get; }
    prop Codecs SqliteTable[Codec] { get; }
    prop Components SqliteTable[Component] { get; }
    prop Conversions SqliteTable[Conversion] { get; }
    prop Genres SqliteTable[Genre] { get; }
    prop Ladders SqliteTable[Ladder] { get; }
    prop Narrators SqliteTable[Narrator] { get; }
    prop PseudoAsins SqliteTable[PseudoAsin] { get; }
    prop Rungs SqliteTable[Rung] { get; }
    prop Series SqliteTable[Series] { get; }
    prop SeriesBooks SqliteTable[SeriesBook] { get; }
    prop AuthorBook SqliteTable[AuthorBook] { get; }
    prop BookCodec SqliteTable[BookCodec] { get; }
    prop BookGenre SqliteTable[BookGenre] { get; }
    prop BookLadder SqliteTable[BookLadder] { get; }
    prop BookNarrator SqliteTable[BookNarrator] { get; }
    prop LadderRung SqliteTable[LadderRung] { get; }

    func Begin(deferred bool = false) SqliteTransaction -> Open().BeginTransaction(deferred)

    /// Reads a book row by ASIN without loading navigation properties.
    func ReadBook(asin string, tx SqliteTransaction? = nil) Book? -> Books.FindByText("Asin", asin, tx)

    /// Reads only the chapter tree belonging to the specified book or component.
    func ReadChapterInfo(
        bookId int32?, componentId int32?, tx SqliteTransaction? = nil
    ) ChapterInfo? {
        if bookId == nil && componentId == nil {
            return nil
        }
        if tx != nil {
            return LoadChapterTree(bookId, componentId, tx)
        }
        using let readTx = Begin(deferred: true)
        let info = LoadChapterTree(bookId, componentId, readTx)
        readTx.Commit()
        return info
    }

    func Load(tx SqliteTransaction? = nil, includeChapters bool = true) BookSnapshot {
        if tx != nil {
            return BookSnapshot(this, tx, includeChapters)
        }
        using let readTx = Begin(deferred: true)
        let snapshot = BookSnapshot(this, readTx, includeChapters)
        readTx.Commit()
        return snapshot
    }

    func Dispose() {
        if !disposed {
            disposed = true
            connection.Dispose()
        }
    }

    private func LoadChapterTree(bookId int32?, componentId int32?, tx SqliteTransaction) ChapterInfo? {
        let predicate = if bookId == nil {
            "[ComponentId] = @componentId"
        } else if componentId == nil {
            "[BookId] = @bookId"
        } else {
            "[BookId] = @bookId AND [ComponentId] = @componentId"
        }
        let info = ChapterInfos.ReadWhere(
            predicate,
            tx,
            (parameters SqliteParameterCollection) -> {
                if bookId != nil {
                    parameters.AddWithValue("@bookId", bookId!!)
                }
                if componentId != nil {
                    parameters.AddWithValue("@componentId", componentId!!)
                }
            }
        ).FirstOrDefault()
        if info == nil {
            return nil
        }
        // UNION deduplicates IDs before they can be revisited through a cyclic parent chain.
        let chapters = Chapters.ReadWhere(
            "[Id] IN (WITH RECURSIVE tree(id) AS ("
                + "SELECT [Id] FROM [Chapters] WHERE [ChapterInfoId] = @infoId "
                + "UNION SELECT c.[Id] FROM [Chapters] c JOIN tree t ON t.id = c.[ParentChapterId]"
                + ") SELECT id FROM tree)",
            tx,
            (parameters SqliteParameterCollection) -> { parameters.AddWithValue("@infoId", info.Id) }
        ).OrderBy((c Chapter) -> c.StartOffsetMs).ToArray()
        let children = chapters.ToLookup((c Chapter) -> c.ParentChapterId)
        let visited = HashSet[int32]()
        let parents = Queue[Chapter]()
        for root in chapters {
            if root.ChapterInfoId == info.Id {
                root.ChapterInfo = info
                info.Chapters!!.Add(root)
                visited.Add(root.Id)
                parents.Enqueue(root)
            }
        }
        while parents.TryDequeue(out var parent) {
            for child in children[parent.Id] {
                if visited.Add(child.Id) {
                    child.ParentChapter = parent
                    parent.Chapters!!.Add(child)
                    parents.Enqueue(child)
                }
            }
        }
        return info
    }

    private func Open() SqliteConnection {
        ObjectDisposedException.ThrowIf(disposed, this)
        if connection.State == ConnectionState.Closed {
            connection.Open()
        }
        return connection
    }
}
