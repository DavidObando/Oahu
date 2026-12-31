package Oahu.Cli.Tests.App

import Microsoft.Data.Sqlite
import AudibleAuthor = Oahu.Audible.Json.Author
import AudibleProduct = Oahu.Audible.Json.Product
import AudibleRelationship = Oahu.Audible.Json.Relationship
import Oahu.BooksDatabase
import Oahu.CommonTypes
import Oahu.Core
import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Reflection
import System.Threading.Tasks
import Xunit

class BookLibrarySyncTests : IDisposable {
    private let directory string = Path.Combine(Path.GetTempPath(), "oahu-book-sync-" + Guid.NewGuid().ToString("N"))

    @Fact
    async func Full_Resync_Marks_Missing_Book_Without_Losing_Shared_Metadata_Or_Saved_State() {
        SqliteSchema.Initialize(LibraryDatabase.PathFor(directory))
        let assembly = typeof(AudibleClient).Assembly
        let flags = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance
        let library = Activator.CreateInstance(assembly.GetType("Oahu.Core.BookLibrary", true)!!,
            flags, nil, []object?{directory}, nil)!!
        let profileId = Activator.CreateInstance(assembly.GetType("Oahu.Core.ProfileId", true)!!,
            flags, nil, []object?{17, ERegion.Us}, nil)!!
        let keptProduct = Product("KEPT000001", "Retained title", "1")
        let missingProduct = Product("MISS000001", "Removed title", "2")

        await Sync(library, profileId, List[AudibleProduct]{keptProduct, missingProduct}, false)

        let inserted = cast[IEnumerable[Book]](Invoke(library, "GetBooks", []object{profileId})!!).ToArray()
        Assert.Equal(2, inserted.Length)
        let keptBefore = inserted.Single((book Book) -> book.Asin == keptProduct.Asin)
        let missingBefore = inserted.Single((book Book) -> book.Asin == missingProduct.Asin)
        let keptConversion = keptBefore.Conversion!!
        let missingConversion = missingBefore.Conversion!!
        Assert.Equal(EConversionState.Remote, keptConversion.State)
        Assert.Equal(EConversionState.Remote, missingConversion.State)
        Invoke(library, "SaveFileNameSuffix", []object{keptConversion, "retained.aax"})
        Invoke(library, "SavePersistentState", []object{keptConversion, EConversionState.LocalUnlocked})

        // Check the first resync as well as an identical retry: neither may add duplicate rows
        // or reset the retained book's independently persisted conversion state.
        for var attempt = 0; attempt < 2; attempt++ {
            await Sync(library, profileId, List[AudibleProduct]{keptProduct}, true)

            using let store = SqliteBookStore(directory)
            let snapshot = store.Load()
            Assert.Equal(2, snapshot.Books.Count)
            Assert.Equal(2, snapshot.Conversions.Count)
            let kept = snapshot.Books.Single((book Book) -> book.Asin == keptProduct.Asin)
            let missing = snapshot.Books.Single((book Book) -> book.Asin == missingProduct.Asin)
            Assert.Equal(keptBefore.Id, kept.Id)
            Assert.Equal(missingBefore.Id, missing.Id)
            Assert.False(kept.Deleted ?? false)
            Assert.True(missing.Deleted ?? false)
            Assert.Equal(keptConversion.Id, kept.Conversion!!.Id)
            Assert.Equal(missingConversion.Id, missing.Conversion!!.Id)
            Assert.Equal(EConversionState.LocalUnlocked, kept.Conversion!!.State)
            Assert.Equal("retained.aax", kept.Conversion!!.DownloadFileName)
            Assert.Equal(EConversionState.Unknown, missing.Conversion!!.State)
            Assert.Equal(17, kept.Conversion!!.AccountId)
            Assert.Equal(ERegion.Us, kept.Conversion!!.Region)

            let author = Assert.Single(snapshot.Authors)
            let series = Assert.Single(snapshot.Series)
            Assert.Equal("Shared Author", author.Name)
            Assert.Equal("Shared Series", series.Title)
            Assert.Equal(2, snapshot.AuthorBook.Count)
            Assert.Equal(2, snapshot.SeriesBooks.Count)
            Assert.Same(author, Assert.Single(kept.Authors!!))
            Assert.Same(author, Assert.Single(missing.Authors!!))
            let keptSeries = Assert.Single(kept.Series!!)
            let missingSeries = Assert.Single(missing.Series!!)
            Assert.Same(series, keptSeries.Series)
            Assert.Same(series, missingSeries.Series)
            Assert.Equal("1", keptSeries.Sequence)
            Assert.Equal("2", missingSeries.Sequence)
        }
    }

    func Dispose() {
        if Directory.Exists(directory) {
            let options = SqliteConnectionStringBuilder{
                DataSource: LibraryDatabase.PathFor(directory),
                Mode: SqliteOpenMode.ReadWrite,
                ForeignKeys: true
            }
            using let connection = SqliteConnection(options.ToString())
            SqliteConnection.ClearPool(connection)
            Directory.Delete(directory, recursive: true)
        }
    }

    private func Product(asin string, title string, seriesPosition string) AudibleProduct -> AudibleProduct{
        Asin: asin,
        Title: title,
        PurchaseDate: DateTime(2022, 1, 15),
        ProductImages: Oahu.Audible.Json.ProductImages{Image500: "https://example.invalid/cover.jpg"},
        Authors: []AudibleAuthor{AudibleAuthor{Asin: "AUTHOR0001", Name: "Shared Author"}},
        Relationships: []AudibleRelationship{AudibleRelationship{
            Asin: "SERIES0001",
            Title: "Shared Series",
            RelationshipToProduct: "parent",
            RelationshipType: "series",
            Sequence: seriesPosition,
            Sort: seriesPosition
        }}
    }

    private func Sync(library object, profileId object, products List[AudibleProduct], resync bool) Task ->
        cast[Task](Invoke(library, "AddRemBooksAsync", []object{products, profileId, resync})!!)

    private func Invoke(library object, name string, arguments []object) object? ->
        library.GetType().GetMethod(name, BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)!!
            .Invoke(library, arguments.Cast[object?]().ToArray())
}
