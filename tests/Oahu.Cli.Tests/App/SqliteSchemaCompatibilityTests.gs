package Oahu.Cli.Tests.App

import Microsoft.Data.Sqlite
import Oahu.BooksDatabase
import System
import System.Collections.Generic
import System.IO
import Xunit

class SqliteSchemaCompatibilityTests : IDisposable {
    private let directory string = Path.Combine(Path.GetTempPath(), "oahu-sqlite-schema-" + Guid.NewGuid().ToString("N"))
    private let path string

    init() {
        Directory.CreateDirectory(directory)
        path = Path.Combine(directory, "audiobooks.db")
    }

    func Dispose() {
        Directory.Delete(directory, recursive: true)
    }

    @Fact
    func Initialize_Creates_The_EF_Compatible_Schema_And_History() {
        let referencePath = Path.Combine(directory, "reference.db")
        CreateEfFixture(referencePath, current: true)

        SqliteSchema.Initialize(path)

        using let database = Open(path)
        using let reference = Open(referencePath)
        Assert.Equal(MigrationIds(), History(database))
        Assert.Equal(Schema(reference), Schema(database))
        Assert.Equal(0L, ScalarInt(database, "SELECT count(*) FROM Books"))
    }

    @Fact
    func Initialize_Leaves_An_Existing_Current_EF_Database_Unchanged() {
        CreateEfFixture(path, current: true)
        var originalSchemaVersion = 0L
        {
            using let original = Open(path)
            originalSchemaVersion = ScalarInt(original, "PRAGMA schema_version")
        }

        SqliteSchema.Initialize(path)
        SqliteSchema.Initialize(path)

        using let database = Open(path)
        Assert.Equal(originalSchemaVersion, ScalarInt(database, "PRAGMA schema_version"))
        Assert.Equal(MigrationIds(), History(database))
        Assert.Equal([]string{"10.0.0"}, Strings(database, "SELECT DISTINCT ProductVersion FROM __EFMigrationsHistory"))
        Assert.Equal([]string{"17 | A book's title | 1 | 2 | 23 | 3"}, Strings(database,
            "SELECT b.Id || ' | ' || b.Title || ' | ' || b.Deleted || ' | ' || b.DownloadQuality || ' | ' || c.Id || ' | ' || c.DownloadQuality "
            + "FROM Books b JOIN Components c ON c.BookId = b.Id"))
        Assert.Equal([]string{"41: Opening", "42: Nested"}, Strings(database,
            "SELECT Id || ': ' || Title FROM Chapters ORDER BY Id"))
        Assert.Equal(41L, ScalarInt(database, "SELECT ParentChapterId FROM Chapters WHERE Id = 42"))
        AssertContent(database)
    }

    @Fact
    func Initialize_Upgrades_An_EF_SeriesSeq_Database_Preserving_Relationships() {
        CreateEfFixture(path, current: false)
        let referencePath = Path.Combine(directory, "reference.db")
        CreateEfFixture(referencePath, current: true)

        SqliteSchema.Initialize(path)

        using let database = Open(path)
        using let reference = Open(referencePath)
        Assert.Equal(MigrationIds(), History(database))
        Assert.Equal(Schema(reference), Schema(database))
        AssertContent(database)
        Assert.Equal([]string{"17 | A book's title | 23"}, Strings(database,
            "SELECT b.Id || ' | ' || b.Title || ' | ' || c.Id FROM Books b JOIN Components c ON c.BookId = b.Id "
            + "WHERE b.Deleted IS NULL AND b.DownloadQuality IS NULL AND c.DownloadQuality IS NULL"))
        Assert.Equal([]string{"41: Opening"}, Strings(database,
            "SELECT c.Id || ': ' || c.Title FROM Chapters c JOIN ChapterInfos i ON c.ChapterInfoId = i.Id "
            + "WHERE i.BookId = 17 AND c.ParentChapterId IS NULL"))
    }

    @Fact
    func Migration_Script_Fixture_Matches_The_Captured_EF_SeriesSeq_Schema() {
        let referencePath = Path.Combine(directory, "reference.db")
        CreateEfFixture(referencePath, current: false)

        CreateScriptFixture(path, 2)

        using let database = Open(path)
        using let reference = Open(referencePath)
        Assert.Equal(Schema(reference), Schema(database))
        Assert.Equal(History(reference), History(database))
    }

    @Theory
    @InlineData(1)
    @InlineData(3)
    @InlineData(4)
    func Initialize_Upgrades_Each_Historical_Version_Preserving_Data(applied int32) {
        CreateScriptFixture(path, applied)
        SeedScriptFixture(path, applied)
        let referencePath = Path.Combine(directory, "reference.db")
        CreateEfFixture(referencePath, current: true)

        SqliteSchema.Initialize(path)

        Assert.True(File.Exists(Path.Combine(directory, "audiobooks ${MigrationIds()[applied - 1]}.db")))
        using let database = Open(path)
        using let reference = Open(referencePath)
        Assert.Equal(MigrationIds(), History(database))
        Assert.Equal(Schema(reference), Schema(database))
        // NullableDeleted drops Removed without copying it, as the EF migration did.
        let deleted = if applied >= 4 { "1" } else { "null" }
        Assert.Equal([]string{"17 | A book's title | $deleted | null | 23 | null"}, Strings(database,
            "SELECT b.Id || ' | ' || b.Title || ' | ' || coalesce(b.Deleted, 'null') || ' | ' || coalesce(b.DownloadQuality, 'null') "
            + "|| ' | ' || c.Id || ' | ' || coalesce(c.DownloadQuality, 'null') FROM Books b JOIN Components c ON c.BookId = b.Id"))
        let seriesPosition = if applied >= 2 { "2.5 | 25" } else { "null | null" }
        Assert.Equal([]string{"Ada Author | Series name | 2 | 5 | $seriesPosition"}, Strings(database,
            "SELECT a.Name || ' | ' || s.Title || ' | ' || sb.BookNumber || ' | ' || sb.SubNumber || ' | ' "
            + "|| coalesce(sb.Sequence, 'null') || ' | ' || coalesce(sb.Sort, 'null') "
            + "FROM Books b JOIN AuthorBook ab ON ab.BooksId = b.Id JOIN Authors a ON a.Id = ab.AuthorsId "
            + "JOIN SeriesBooks sb ON sb.BookId = b.Id JOIN Series s ON s.Id = sb.SeriesId WHERE b.Id = 17"))
        Assert.Equal([]string{"51 | 23 | part.aax"}, Strings(database,
            "SELECT Id || ' | ' || ComponentId || ' | ' || DownloadFileName FROM Conversions"))
        let chapters = if applied >= 3 {
            []string{"41 | 37 | null | Opening", "42 | null | 41 | Nested"}
        } else {
            []string{"41 | 37 | null | Opening"}
        }
        Assert.Equal(chapters, Strings(database,
            "SELECT Id || ' | ' || coalesce(ChapterInfoId, 'null') || ' | ' || coalesce(ParentChapterId, 'null') || ' | ' || Title "
            + "FROM Chapters ORDER BY Id"))
        Assert.Equal(0L, ScalarInt(database, "SELECT count(*) FROM pragma_foreign_key_check"))
    }

    @Fact
    func Initialize_Rolls_Back_Earlier_Migrations_If_A_Later_One_Fails() {
        CreateEfFixture(path, current: false)
        var originalSchema = []string{}
        {
            using let original = Open(path)
            // Force an error in DownloadQuality, after ChapterTree and NullableDeleted have run.
            Execute(original, "ALTER TABLE Components ADD COLUMN DownloadQuality INTEGER; "
                + "UPDATE Components SET DownloadQuality = 3 WHERE Id = 23;")
            originalSchema = Schema(original)
        }

        Assert.Throws[SqliteException](() -> { SqliteSchema.Initialize(path) })

        using let database = Open(path)
        Assert.Equal(originalSchema, Schema(database))
        Assert.Equal([]string{"20220107145340_InitialCreate", "20220119172449_SeriesSeq"}, History(database))
        Assert.Equal(1L, ScalarInt(database, "SELECT Removed FROM Books WHERE Id = 17"))
        Assert.Equal(3L, ScalarInt(database, "SELECT DownloadQuality FROM Components WHERE Id = 23"))
        Assert.Equal(37L, ScalarInt(database, "SELECT ChapterInfoId FROM Chapters WHERE Id = 41"))
        AssertContent(database)
    }

    @Fact
    func Initialize_Rejects_An_Unknown_Migration_Without_Changing_The_Database() {
        CreateEfFixture(path, current: false)
        var originalSchemaVersion = 0L
        {
            using let original = Open(path)
            Execute(original, "INSERT INTO __EFMigrationsHistory VALUES ('20990101000000_Unknown', '99.0.0')")
            originalSchemaVersion = ScalarInt(original, "PRAGMA schema_version")
        }

        Assert.Throws[InvalidOperationException](() -> { SqliteSchema.Initialize(path) })

        using let database = Open(path)
        Assert.Equal(originalSchemaVersion, ScalarInt(database, "PRAGMA schema_version"))
        Assert.Equal([]string{"20220107145340_InitialCreate", "20220119172449_SeriesSeq", "20990101000000_Unknown"}, History(database))
        Assert.Equal(1L, ScalarInt(database, "SELECT Removed FROM Books WHERE Id = 17"))
        AssertContent(database)
    }

    private func AssertContent(database SqliteConnection) {
        Assert.Equal([]string{"Ada Author | Series name | 2.5 | 25"}, Strings(database,
            "SELECT a.Name || ' | ' || s.Title || ' | ' || sb.Sequence || ' | ' || sb.Sort "
            + "FROM Books b JOIN AuthorBook ab ON ab.BooksId = b.Id JOIN Authors a ON a.Id = ab.AuthorsId "
            + "JOIN SeriesBooks sb ON sb.BookId = b.Id JOIN Series s ON s.Id = sb.SeriesId WHERE b.Id = 17"))
        Assert.Equal([]string{"51 | 23 | part.aax"}, Strings(database,
            "SELECT Id || ' | ' || ComponentId || ' | ' || DownloadFileName FROM Conversions"))
        Assert.Equal(0L, ScalarInt(database, "SELECT count(*) FROM pragma_foreign_key_check"))
    }

    private func Schema(database SqliteConnection) []string -> Strings(database,
        "WITH tables AS (SELECT name FROM sqlite_schema WHERE type = 'table' "
        + "AND name NOT LIKE 'sqlite_%' AND name <> '__EFMigrationsLock') "
        + "SELECT 'table:' || name FROM tables "
        + "UNION ALL SELECT 'column:' || t.name || ':' || c.name || ':' || c.type || ':' || c.[notnull] || ':' || c.pk "
        + "|| ':' || coalesce(c.dflt_value, '<none>') FROM tables t JOIN pragma_table_info(t.name) c "
        + "UNION ALL SELECT 'foreign key:' || t.name || ':' || f.[table] || ':' || f.seq || ':' || f.[from] || ':' || f.[to] "
        + "|| ':' || f.on_delete || ':' || f.on_update FROM tables t JOIN pragma_foreign_key_list(t.name) f "
        + "UNION ALL SELECT 'index:' || t.name || ':' || i.name || ':' || i.[unique] || ':' || i.partial || ':' || c.seqno || ':' || c.name "
        + "FROM tables t JOIN pragma_index_list(t.name) i JOIN pragma_index_info(i.name) c "
        + "ORDER BY 1")

    private func History(database SqliteConnection) []string -> Strings(database,
        "SELECT MigrationId FROM __EFMigrationsHistory ORDER BY MigrationId")

    private func MigrationIds() []string -> []string{
        "20220107145340_InitialCreate",
        "20220119172449_SeriesSeq",
        "20220122181409_ChapterTree",
        "20220210175323_NullableDeleted",
        "20220219161122_DownloadQuality"
    }

    private func Open(file string, mode SqliteOpenMode = SqliteOpenMode.ReadWrite) SqliteConnection {
        let connection = SqliteConnection(SqliteConnectionStringBuilder{DataSource: file, Mode: mode, Pooling: false, ForeignKeys: true}.ToString())
        connection.Open()
        return connection
    }

    private func Execute(database SqliteConnection, sql string) {
        using let command = database.CreateCommand()
        command.CommandText = sql
        command.ExecuteNonQuery()
    }

    private func ScalarInt(database SqliteConnection, sql string) int64 {
        using let command = database.CreateCommand()
        command.CommandText = sql
        return cast[int64](command.ExecuteScalar()!!)
    }

    private func Strings(database SqliteConnection, sql string) []string {
        using let command = database.CreateCommand()
        command.CommandText = sql
        using let reader = command.ExecuteReader()
        let values = List[string]()
        while reader.Read() {
            values.Add(reader.GetString(0))
        }
        return values.ToArray()
    }

    // Builds a database at an intermediate version by replaying the first `applied`
    // EF-generated migration scripts, which also record their own history rows.
    private func CreateScriptFixture(file string, applied int32) {
        using let database = Open(file, SqliteOpenMode.ReadWriteCreate)
        Execute(database, "PRAGMA foreign_keys = OFF")
        let migrations = MigrationIds()
        for var i = 0; i < applied; i++ {
            let resource = "Oahu.BooksDatabase.Migrations.${migrations[i]}.sql"
            using let stream = typeof(SqliteSchema).Assembly.GetManifestResourceStream(resource)!!
            using let script = StreamReader(stream)
            Execute(database, script.ReadToEnd())
        }
    }

    private func SeedScriptFixture(file string, applied int32) {
        using let database = Open(file)
        let book = if applied >= 4 {
            "INSERT INTO Books (Id, Asin, Title, Deleted) VALUES (17, 'book-asin', 'A book''s title', 1);"
        } else {
            "INSERT INTO Books (Id, Asin, Title, Removed) VALUES (17, 'book-asin', 'A book''s title', 1);"
        }
        let seriesBook = if applied >= 2 {
            "INSERT INTO SeriesBooks (SeriesId, BookId, BookNumber, SubNumber, Sequence, Sort) VALUES (31, 17, 2, 5, '2.5', 25);"
        } else {
            "INSERT INTO SeriesBooks (SeriesId, BookId, BookNumber, SubNumber) VALUES (31, 17, 2, 5);"
        }
        Execute(database, book
            + "INSERT INTO Components (Id, Asin, PartNumber, BookId) VALUES (23, 'part-asin', 1, 17);"
            + "INSERT INTO Authors (Id, Asin, Name) VALUES (11, 'author-asin', 'Ada Author');"
            + "INSERT INTO AuthorBook VALUES (11, 17);"
            + "INSERT INTO Series (Id, Asin, Title) VALUES (31, 'series-asin', 'Series name');"
            + seriesBook
            + "INSERT INTO ChapterInfos (Id, BrandIntroDurationMs, BrandOutroDurationMs, RuntimeLengthMs, BookId) VALUES (37, 0, 0, 3000, 17);"
            + "INSERT INTO Chapters (Id, LengthMs, StartOffsetMs, Title, ChapterInfoId) VALUES (41, 3000, 0, 'Opening', 37);"
            + "INSERT INTO Conversions (Id, State, LastUpdate, DownloadFileName, AccountId, Region, ComponentId) "
            + "VALUES (51, 2, '2022-01-22 12:00:00', 'part.aax', 0, 0, 23);")
        if applied >= 3 {
            Execute(database, "INSERT INTO Chapters (Id, LengthMs, StartOffsetMs, Title, ParentChapterId) VALUES (42, 1000, 1000, 'Nested', 41);")
        }
    }

    private func CreateEfFixture(file string, current bool) {
        using let database = Open(file, SqliteOpenMode.ReadWriteCreate)
        let variantTables = if current { CurrentTables() } else { LegacyTables() }
        Execute(database, variantTables)
        Execute(database, CommonSchema())
        if current {
            Execute(database, "CREATE INDEX IX_Chapters_ParentChapterId ON Chapters (ParentChapterId);"
                + "INSERT INTO Books (Id, Asin, Title, Deleted, DownloadQuality) VALUES (17, 'book-asin', 'A book''s title', 1, 2);"
                + "INSERT INTO Components (Id, Asin, PartNumber, BookId, DownloadQuality) VALUES (23, 'part-asin', 1, 17, 3);")
        } else {
            Execute(database, "INSERT INTO Books (Id, Asin, Title, Removed) VALUES (17, 'book-asin', 'A book''s title', 1);"
                + "INSERT INTO Components (Id, Asin, PartNumber, BookId) VALUES (23, 'part-asin', 1, 17);")
        }
        Execute(database,
            "INSERT INTO Authors (Id, Asin, Name) VALUES (11, 'author-asin', 'Ada Author');"
            + "INSERT INTO AuthorBook VALUES (11, 17);"
            + "INSERT INTO Series (Id, Asin, Title) VALUES (31, 'series-asin', 'Series name');"
            + "INSERT INTO SeriesBooks (SeriesId, BookId, BookNumber, SubNumber, Sequence, Sort) VALUES (31, 17, 2, 5, '2.5', 25);"
            + "INSERT INTO ChapterInfos (Id, BrandIntroDurationMs, BrandOutroDurationMs, RuntimeLengthMs, BookId) VALUES (37, 0, 0, 3000, 17);"
            + "INSERT INTO Chapters (Id, LengthMs, StartOffsetMs, Title, ChapterInfoId) VALUES (41, 3000, 0, 'Opening', 37);"
            + "INSERT INTO Conversions (Id, State, LastUpdate, DownloadFileName, AccountId, Region, ComponentId) "
            + "VALUES (51, 2, '2022-01-22 12:00:00', 'part.aax', 0, 0, 23);")
        if current {
            Execute(database, "INSERT INTO Chapters (Id, LengthMs, StartOffsetMs, Title, ParentChapterId) VALUES (42, 1000, 1000, 'Nested', 41);")
        }
        let migrations = MigrationIds()
        let count = if current { migrations.Length } else { 2 }
        using let command = database.CreateCommand()
        command.CommandText = "INSERT INTO __EFMigrationsHistory VALUES (@migration, '10.0.0')"
        let parameter = command.Parameters.Add("@migration", SqliteType.Text)
        for var i = 0; i < count; i++ {
            parameter.Value = migrations[i]
            command.ExecuteNonQuery()
        }
    }

    // Schema captured from sqlite_schema after running the original pre-removal EF assembly's
    // IMigrator.Migrate("SeriesSeq"/"DownloadQuality") on two empty databases. SQL is folded
    // and shared where identical so the fixtures need neither EF nor checked-in binaries.
    private func CommonSchema() string ->
        "CREATE TABLE Accounts (Id INTEGER NOT NULL CONSTRAINT PK_Accounts PRIMARY KEY AUTOINCREMENT, Alias TEXT NULL, AudibleId TEXT NULL);"
        + "CREATE TABLE Authors (Id INTEGER NOT NULL CONSTRAINT PK_Authors PRIMARY KEY AUTOINCREMENT, Asin TEXT NULL, Name TEXT NULL);"
        + "CREATE TABLE Codecs (Id INTEGER NOT NULL CONSTRAINT PK_Codecs PRIMARY KEY AUTOINCREMENT, Name INTEGER NOT NULL);"
        + "CREATE TABLE Genres (Id INTEGER NOT NULL CONSTRAINT PK_Genres PRIMARY KEY AUTOINCREMENT, ExternalId INTEGER NOT NULL, Name TEXT NULL);"
        + "CREATE TABLE Ladders (Id INTEGER NOT NULL CONSTRAINT PK_Ladders PRIMARY KEY AUTOINCREMENT);"
        + "CREATE TABLE Narrators (Id INTEGER NOT NULL CONSTRAINT PK_Narrators PRIMARY KEY AUTOINCREMENT, Asin TEXT NULL, Name TEXT NULL);"
        + "CREATE TABLE PseudoAsins (Id INTEGER NOT NULL CONSTRAINT PK_PseudoAsins PRIMARY KEY, LatestId INTEGER NOT NULL);"
        + "CREATE TABLE Series (Id INTEGER NOT NULL CONSTRAINT PK_Series PRIMARY KEY AUTOINCREMENT, Asin TEXT NULL, Title TEXT NULL, Sku TEXT NULL, SkuLite TEXT NULL);"
        + "CREATE TABLE AuthorBook (AuthorsId INTEGER NOT NULL, BooksId INTEGER NOT NULL, CONSTRAINT PK_AuthorBook PRIMARY KEY (AuthorsId, BooksId), "
        + "CONSTRAINT FK_AuthorBook_Authors_AuthorsId FOREIGN KEY (AuthorsId) REFERENCES Authors (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_AuthorBook_Books_BooksId FOREIGN KEY (BooksId) REFERENCES Books (Id) ON DELETE CASCADE);"
        + "CREATE TABLE BookCodec (BooksId INTEGER NOT NULL, CodecsId INTEGER NOT NULL, CONSTRAINT PK_BookCodec PRIMARY KEY (BooksId, CodecsId), "
        + "CONSTRAINT FK_BookCodec_Books_BooksId FOREIGN KEY (BooksId) REFERENCES Books (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_BookCodec_Codecs_CodecsId FOREIGN KEY (CodecsId) REFERENCES Codecs (Id) ON DELETE CASCADE);"
        + "CREATE TABLE BookGenre (BooksId INTEGER NOT NULL, GenresId INTEGER NOT NULL, CONSTRAINT PK_BookGenre PRIMARY KEY (BooksId, GenresId), "
        + "CONSTRAINT FK_BookGenre_Books_BooksId FOREIGN KEY (BooksId) REFERENCES Books (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_BookGenre_Genres_GenresId FOREIGN KEY (GenresId) REFERENCES Genres (Id) ON DELETE CASCADE);"
        + "CREATE TABLE BookLadder (BooksId INTEGER NOT NULL, LaddersId INTEGER NOT NULL, CONSTRAINT PK_BookLadder PRIMARY KEY (BooksId, LaddersId), "
        + "CONSTRAINT FK_BookLadder_Books_BooksId FOREIGN KEY (BooksId) REFERENCES Books (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_BookLadder_Ladders_LaddersId FOREIGN KEY (LaddersId) REFERENCES Ladders (Id) ON DELETE CASCADE);"
        + "CREATE TABLE BookNarrator (BooksId INTEGER NOT NULL, NarratorsId INTEGER NOT NULL, CONSTRAINT PK_BookNarrator PRIMARY KEY (BooksId, NarratorsId), "
        + "CONSTRAINT FK_BookNarrator_Books_BooksId FOREIGN KEY (BooksId) REFERENCES Books (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_BookNarrator_Narrators_NarratorsId FOREIGN KEY (NarratorsId) REFERENCES Narrators (Id) ON DELETE CASCADE);"
        + "CREATE TABLE Rungs (OrderIdx INTEGER NOT NULL, GenreId INTEGER NOT NULL, CONSTRAINT PK_Rungs PRIMARY KEY (OrderIdx, GenreId), "
        + "CONSTRAINT FK_Rungs_Genres_GenreId FOREIGN KEY (GenreId) REFERENCES Genres (Id) ON DELETE CASCADE);"
        + "CREATE TABLE LadderRung (LaddersId INTEGER NOT NULL, RungsOrderIdx INTEGER NOT NULL, RungsGenreId INTEGER NOT NULL, "
        + "CONSTRAINT PK_LadderRung PRIMARY KEY (LaddersId, RungsOrderIdx, RungsGenreId), "
        + "CONSTRAINT FK_LadderRung_Ladders_LaddersId FOREIGN KEY (LaddersId) REFERENCES Ladders (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_LadderRung_Rungs_RungsOrderIdx_RungsGenreId FOREIGN KEY (RungsOrderIdx, RungsGenreId) REFERENCES Rungs (OrderIdx, GenreId) ON DELETE CASCADE);"
        + "CREATE TABLE SeriesBooks (SeriesId INTEGER NOT NULL, BookId INTEGER NOT NULL, BookNumber INTEGER NOT NULL, SubNumber INTEGER NULL, "
        + "Sequence TEXT NULL, Sort INTEGER NULL, CONSTRAINT PK_SeriesBooks PRIMARY KEY (SeriesId, BookId), "
        + "CONSTRAINT FK_SeriesBooks_Books_BookId FOREIGN KEY (BookId) REFERENCES Books (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_SeriesBooks_Series_SeriesId FOREIGN KEY (SeriesId) REFERENCES Series (Id) ON DELETE CASCADE);"
        + "CREATE TABLE __EFMigrationsHistory (MigrationId TEXT NOT NULL CONSTRAINT PK___EFMigrationsHistory PRIMARY KEY, ProductVersion TEXT NOT NULL);"
        + "CREATE TABLE __EFMigrationsLock (Id INTEGER NOT NULL CONSTRAINT PK___EFMigrationsLock PRIMARY KEY, Timestamp TEXT NOT NULL);"
        + "CREATE INDEX IX_AuthorBook_BooksId ON AuthorBook (BooksId);"
        + "CREATE UNIQUE INDEX IX_Authors_Asin ON Authors (Asin);"
        + "CREATE INDEX IX_Authors_Name ON Authors (Name);"
        + "CREATE INDEX IX_BookCodec_CodecsId ON BookCodec (CodecsId);"
        + "CREATE INDEX IX_BookGenre_GenresId ON BookGenre (GenresId);"
        + "CREATE INDEX IX_BookLadder_LaddersId ON BookLadder (LaddersId);"
        + "CREATE INDEX IX_BookNarrator_NarratorsId ON BookNarrator (NarratorsId);"
        + "CREATE UNIQUE INDEX IX_Books_Asin ON Books (Asin);"
        + "CREATE INDEX IX_Books_PurchaseDate ON Books (PurchaseDate);"
        + "CREATE UNIQUE INDEX IX_ChapterInfos_BookId ON ChapterInfos (BookId);"
        + "CREATE UNIQUE INDEX IX_ChapterInfos_ComponentId ON ChapterInfos (ComponentId);"
        + "CREATE INDEX IX_Chapters_ChapterInfoId ON Chapters (ChapterInfoId);"
        + "CREATE UNIQUE INDEX IX_Components_Asin ON Components (Asin);"
        + "CREATE INDEX IX_Components_BookId ON Components (BookId);"
        + "CREATE UNIQUE INDEX IX_Conversions_BookId ON Conversions (BookId);"
        + "CREATE UNIQUE INDEX IX_Conversions_ComponentId ON Conversions (ComponentId);"
        + "CREATE UNIQUE INDEX IX_Genres_ExternalId ON Genres (ExternalId);"
        + "CREATE INDEX IX_LadderRung_RungsOrderIdx_RungsGenreId ON LadderRung (RungsOrderIdx, RungsGenreId);"
        + "CREATE UNIQUE INDEX IX_Narrators_Asin ON Narrators (Asin);"
        + "CREATE INDEX IX_Narrators_Name ON Narrators (Name);"
        + "CREATE INDEX IX_Rungs_GenreId ON Rungs (GenreId);"
        + "CREATE INDEX IX_SeriesBooks_BookId ON SeriesBooks (BookId);"
        + "CREATE UNIQUE INDEX IX_Series_Asin ON Series (Asin);"

    private func BookColumns() string ->
        "CREATE TABLE Books (Id INTEGER NOT NULL CONSTRAINT PK_Books PRIMARY KEY AUTOINCREMENT, Asin TEXT NULL, Title TEXT NULL, Subtitle TEXT NULL, "
        + "PublisherName TEXT NULL, PublisherSummary TEXT NULL, MerchandisingSummary TEXT NULL, AverageRating REAL NULL, RunTimeLengthSeconds INTEGER NULL, "
        + "FileSizeBytes INTEGER NULL, SampleRate INTEGER NULL, BitRate INTEGER NULL, FileCodec INTEGER NULL, DeliveryType INTEGER NULL, Unabridged INTEGER NULL, "
        + "AdultProduct INTEGER NULL, PurchaseDate TEXT NULL, ReleaseDate TEXT NULL, Language TEXT NULL, CoverImageUrl TEXT NULL, CoverImageFile TEXT NULL, "
        + "Sku TEXT NULL, SkuLite TEXT NULL, LicenseKey TEXT NULL, LicenseIv TEXT NULL, "

    private func ComponentTable(extraColumns string) string ->
        "CREATE TABLE Components (Id INTEGER NOT NULL CONSTRAINT PK_Components PRIMARY KEY AUTOINCREMENT, Asin TEXT NULL, Title TEXT NULL, "
        + "PartNumber INTEGER NOT NULL, RunTimeLengthSeconds INTEGER NULL, FileSizeBytes INTEGER NULL, SampleRate INTEGER NULL, BitRate INTEGER NULL, "
        + "FileCodec INTEGER NULL, Sku TEXT NULL, SkuLite TEXT NULL, LicenseKey TEXT NULL, LicenseIv TEXT NULL, BookId INTEGER NOT NULL, "
        + extraColumns + "CONSTRAINT FK_Components_Books_BookId FOREIGN KEY (BookId) REFERENCES Books (Id) ON DELETE CASCADE);"

    private func RelatedTables(deleteAction string) string ->
        "CREATE TABLE ChapterInfos (Id INTEGER NOT NULL CONSTRAINT PK_ChapterInfos PRIMARY KEY AUTOINCREMENT, BrandIntroDurationMs INTEGER NOT NULL, "
        + "BrandOutroDurationMs INTEGER NOT NULL, RuntimeLengthMs INTEGER NOT NULL, IsAccurate INTEGER NULL, BookId INTEGER NULL, ComponentId INTEGER NULL, "
        + "CONSTRAINT FK_ChapterInfos_Books_BookId FOREIGN KEY (BookId) REFERENCES Books (Id) ON DELETE " + deleteAction
        + ", CONSTRAINT FK_ChapterInfos_Components_ComponentId FOREIGN KEY (ComponentId) REFERENCES Components (Id) ON DELETE " + deleteAction + ");"
        + "CREATE TABLE Conversions (Id INTEGER NOT NULL CONSTRAINT PK_Conversions PRIMARY KEY AUTOINCREMENT, State INTEGER NOT NULL, LastUpdate TEXT NOT NULL, "
        + "DownloadFileName TEXT NULL, DestDirectory TEXT NULL, ConvMode INTEGER NULL, ConvFormat INTEGER NULL, Mp4AAudio INTEGER NULL, "
        + "AveTrackLengthMinutes INTEGER NULL, NamedChapters INTEGER NULL, ChapterMarkAdjusting INTEGER NULL, PreferEmbChapMarks INTEGER NULL, VariableBitRate INTEGER NULL, "
        + "ReducedBitRate INTEGER NULL, ShortChapDurSeconds INTEGER NULL, VeryShortChapDurSeconds INTEGER NULL, AccountId INTEGER NOT NULL, Region INTEGER NOT NULL, "
        + "BookId INTEGER NULL, ComponentId INTEGER NULL, CONSTRAINT FK_Conversions_Books_BookId FOREIGN KEY (BookId) REFERENCES Books (Id) ON DELETE " + deleteAction
        + ", CONSTRAINT FK_Conversions_Components_ComponentId FOREIGN KEY (ComponentId) REFERENCES Components (Id) ON DELETE " + deleteAction + ");"

    private func ChapterColumns() string ->
        "CREATE TABLE Chapters (Id INTEGER NOT NULL CONSTRAINT PK_Chapters PRIMARY KEY AUTOINCREMENT, "
        + "LengthMs INTEGER NOT NULL, StartOffsetMs INTEGER NOT NULL, Title TEXT NULL, "

    private func LegacyTables() string ->
        BookColumns() + "Removed INTEGER NOT NULL);" + ComponentTable("") + RelatedTables("RESTRICT")
        + ChapterColumns() + "ChapterInfoId INTEGER NOT NULL, "
        + "CONSTRAINT FK_Chapters_ChapterInfos_ChapterInfoId FOREIGN KEY (ChapterInfoId) REFERENCES ChapterInfos (Id) ON DELETE CASCADE);"

    private func CurrentTables() string ->
        BookColumns() + "Deleted INTEGER NULL, DownloadQuality INTEGER NULL);" + ComponentTable("DownloadQuality INTEGER NULL, ") + RelatedTables("CASCADE")
        + ChapterColumns() + "ChapterInfoId INTEGER NULL, ParentChapterId INTEGER NULL, "
        + "CONSTRAINT FK_Chapters_ChapterInfos_ChapterInfoId FOREIGN KEY (ChapterInfoId) REFERENCES ChapterInfos (Id) ON DELETE CASCADE, "
        + "CONSTRAINT FK_Chapters_Chapters_ParentChapterId FOREIGN KEY (ParentChapterId) REFERENCES Chapters (Id) ON DELETE CASCADE);"
}
