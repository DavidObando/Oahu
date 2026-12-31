package Oahu.BooksDatabase

import Microsoft.Data.Sqlite
import Oahu.CommonTypes
import System

internal class SqliteBookMappings {
    shared {
        func AuthorBook(connect Func[SqliteConnection]) SqliteTable[AuthorBook] -> SqliteTable[AuthorBook](
            connect,
            "AuthorBook",
            []SqliteColumn[AuthorBook]{
                SqliteColumn[AuthorBook]("AuthorsId", (r AuthorBook) -> r.AuthorsId),
                SqliteColumn[AuthorBook]("BooksId", (r AuthorBook) -> r.BooksId)
            },
            []SqliteColumn[AuthorBook]{},
            (r SqliteDataReader) -> Oahu.BooksDatabase.AuthorBook(r.GetInt32(0), r.GetInt32(1)),
            nil
        )

        func BookCodec(connect Func[SqliteConnection]) SqliteTable[BookCodec] -> SqliteTable[BookCodec](
            connect,
            "BookCodec",
            []SqliteColumn[BookCodec]{
                SqliteColumn[BookCodec]("BooksId", (r BookCodec) -> r.BooksId),
                SqliteColumn[BookCodec]("CodecsId", (r BookCodec) -> r.CodecsId)
            },
            []SqliteColumn[BookCodec]{},
            (r SqliteDataReader) -> Oahu.BooksDatabase.BookCodec(r.GetInt32(0), r.GetInt32(1)),
            nil
        )

        func BookGenre(connect Func[SqliteConnection]) SqliteTable[BookGenre] -> SqliteTable[BookGenre](
            connect,
            "BookGenre",
            []SqliteColumn[BookGenre]{
                SqliteColumn[BookGenre]("BooksId", (r BookGenre) -> r.BooksId),
                SqliteColumn[BookGenre]("GenresId", (r BookGenre) -> r.GenresId)
            },
            []SqliteColumn[BookGenre]{},
            (r SqliteDataReader) -> Oahu.BooksDatabase.BookGenre(r.GetInt32(0), r.GetInt32(1)),
            nil
        )

        func BookLadder(connect Func[SqliteConnection]) SqliteTable[BookLadder] -> SqliteTable[BookLadder](
            connect,
            "BookLadder",
            []SqliteColumn[BookLadder]{
                SqliteColumn[BookLadder]("BooksId", (r BookLadder) -> r.BooksId),
                SqliteColumn[BookLadder]("LaddersId", (r BookLadder) -> r.LaddersId)
            },
            []SqliteColumn[BookLadder]{},
            (r SqliteDataReader) -> Oahu.BooksDatabase.BookLadder(r.GetInt32(0), r.GetInt32(1)),
            nil
        )

        func BookNarrator(connect Func[SqliteConnection]) SqliteTable[BookNarrator] -> SqliteTable[BookNarrator](
            connect,
            "BookNarrator",
            []SqliteColumn[BookNarrator]{
                SqliteColumn[BookNarrator]("BooksId", (r BookNarrator) -> r.BooksId),
                SqliteColumn[BookNarrator]("NarratorsId", (r BookNarrator) -> r.NarratorsId)
            },
            []SqliteColumn[BookNarrator]{},
            (r SqliteDataReader) -> Oahu.BooksDatabase.BookNarrator(r.GetInt32(0), r.GetInt32(1)),
            nil
        )

        func LadderRung(connect Func[SqliteConnection]) SqliteTable[LadderRung] -> SqliteTable[LadderRung](
            connect,
            "LadderRung",
            []SqliteColumn[LadderRung]{
                SqliteColumn[LadderRung]("LaddersId", (r LadderRung) -> r.LaddersId),
                SqliteColumn[LadderRung]("RungsOrderIdx", (r LadderRung) -> r.RungsOrderIdx),
                SqliteColumn[LadderRung]("RungsGenreId", (r LadderRung) -> r.RungsGenreId)
            },
            []SqliteColumn[LadderRung]{},
            (r SqliteDataReader) -> Oahu.BooksDatabase.LadderRung(r.GetInt32(0), r.GetInt32(1), r.GetInt32(2)),
            nil
        )

        func Accounts(connect Func[SqliteConnection]) SqliteTable[Account] -> SqliteTable[Account](
            connect,
            "Accounts",
            []SqliteColumn[Account]{
                SqliteColumn[Account]("Id", (r Account) -> r.Id)
            },
            []SqliteColumn[Account]{
                SqliteColumn[Account]("Alias", (r Account) -> r.Alias),
                SqliteColumn[Account]("AudibleId", (r Account) -> r.AudibleId)
            },
            (r SqliteDataReader) -> Account{
                Id: r.GetInt32(0),
                Alias: if r.IsDBNull(1) { nil } else { r.GetString(1) },
                AudibleId: if r.IsDBNull(2) { nil } else { r.GetString(2) }
            },
            (r Account, id int32) -> { r.Id = id }
        )

        func Authors(connect Func[SqliteConnection]) SqliteTable[Author] -> SqliteTable[Author](
            connect,
            "Authors",
            []SqliteColumn[Author]{
                SqliteColumn[Author]("Id", (r Author) -> r.Id)
            },
            []SqliteColumn[Author]{
                SqliteColumn[Author]("Asin", (r Author) -> r.Asin),
                SqliteColumn[Author]("Name", (r Author) -> r.Name)
            },
            (r SqliteDataReader) -> Author{
                Id: r.GetInt32(0),
                Asin: if r.IsDBNull(1) { nil } else { r.GetString(1) },
                Name: if r.IsDBNull(2) { nil } else { r.GetString(2) }
            },
            (r Author, id int32) -> { r.Id = id }
        )

        func Books(connect Func[SqliteConnection]) SqliteTable[Book] -> SqliteTable[Book](
            connect,
            "Books",
            []SqliteColumn[Book]{
                SqliteColumn[Book]("Id", (r Book) -> r.Id)
            },
            []SqliteColumn[Book]{
                SqliteColumn[Book]("AdultProduct", (r Book) -> r.AdultProduct),
                SqliteColumn[Book]("Asin", (r Book) -> r.Asin),
                SqliteColumn[Book]("AverageRating", (r Book) -> r.AverageRating),
                SqliteColumn[Book]("BitRate", (r Book) -> r.BitRate),
                SqliteColumn[Book]("CoverImageFile", (r Book) -> r.CoverImageFile),
                SqliteColumn[Book]("CoverImageUrl", (r Book) -> r.CoverImageUrl),
                SqliteColumn[Book]("Deleted", (r Book) -> r.Deleted),
                SqliteColumn[Book]("DeliveryType", (r Book) -> if r.DeliveryType == nil { nil } else { int32(r.DeliveryType!!) }),
                SqliteColumn[Book]("DownloadQuality", (r Book) -> if r.DownloadQuality == nil { nil } else { int32(r.DownloadQuality!!) }),
                SqliteColumn[Book]("FileCodec", (r Book) -> if r.FileCodec == nil { nil } else { int32(r.FileCodec!!) }),
                SqliteColumn[Book]("FileSizeBytes", (r Book) -> r.FileSizeBytes),
                SqliteColumn[Book]("Language", (r Book) -> r.Language),
                SqliteColumn[Book]("LicenseIv", (r Book) -> r.LicenseIv),
                SqliteColumn[Book]("LicenseKey", (r Book) -> r.LicenseKey),
                SqliteColumn[Book]("MerchandisingSummary", (r Book) -> r.MerchandisingSummary),
                SqliteColumn[Book]("PublisherName", (r Book) -> r.PublisherName),
                SqliteColumn[Book]("PublisherSummary", (r Book) -> r.PublisherSummary),
                SqliteColumn[Book]("PurchaseDate", (r Book) -> r.PurchaseDate),
                SqliteColumn[Book]("ReleaseDate", (r Book) -> r.ReleaseDate),
                SqliteColumn[Book]("RunTimeLengthSeconds", (r Book) -> r.RunTimeLengthSeconds),
                SqliteColumn[Book]("SampleRate", (r Book) -> r.SampleRate),
                SqliteColumn[Book]("Sku", (r Book) -> r.Sku),
                SqliteColumn[Book]("SkuLite", (r Book) -> r.SkuLite),
                SqliteColumn[Book]("Subtitle", (r Book) -> r.Subtitle),
                SqliteColumn[Book]("Title", (r Book) -> r.Title),
                SqliteColumn[Book]("Unabridged", (r Book) -> r.Unabridged)
            },
            (r SqliteDataReader) -> Book{
                Id: r.GetInt32(0),
                AdultProduct: if r.IsDBNull(1) { nil } else { r.GetBoolean(1) },
                Asin: if r.IsDBNull(2) { nil } else { r.GetString(2) },
                AverageRating: if r.IsDBNull(3) { nil } else { r.GetFloat(3) },
                BitRate: if r.IsDBNull(4) { nil } else { r.GetInt32(4) },
                CoverImageFile: if r.IsDBNull(5) { nil } else { r.GetString(5) },
                CoverImageUrl: if r.IsDBNull(6) { nil } else { r.GetString(6) },
                Deleted: if r.IsDBNull(7) { nil } else { r.GetBoolean(7) },
                DeliveryType: if r.IsDBNull(8) { nil } else { cast[EDeliveryType](r.GetInt32(8)) },
                DownloadQuality: if r.IsDBNull(9) { nil } else { cast[EDownloadQuality](r.GetInt32(9)) },
                FileCodec: if r.IsDBNull(10) { nil } else { cast[ECodec](r.GetInt32(10)) },
                FileSizeBytes: if r.IsDBNull(11) { nil } else { r.GetInt64(11) },
                Language: if r.IsDBNull(12) { nil } else { r.GetString(12) },
                LicenseIv: if r.IsDBNull(13) { nil } else { r.GetString(13) },
                LicenseKey: if r.IsDBNull(14) { nil } else { r.GetString(14) },
                MerchandisingSummary: if r.IsDBNull(15) { nil } else { r.GetString(15) },
                PublisherName: if r.IsDBNull(16) { nil } else { r.GetString(16) },
                PublisherSummary: if r.IsDBNull(17) { nil } else { r.GetString(17) },
                PurchaseDate: if r.IsDBNull(18) { nil } else { r.GetDateTime(18) },
                ReleaseDate: if r.IsDBNull(19) { nil } else { r.GetDateTime(19) },
                RunTimeLengthSeconds: if r.IsDBNull(20) { nil } else { r.GetInt32(20) },
                SampleRate: if r.IsDBNull(21) { nil } else { r.GetInt32(21) },
                Sku: if r.IsDBNull(22) { nil } else { r.GetString(22) },
                SkuLite: if r.IsDBNull(23) { nil } else { r.GetString(23) },
                Subtitle: if r.IsDBNull(24) { nil } else { r.GetString(24) },
                Title: if r.IsDBNull(25) { nil } else { r.GetString(25) },
                Unabridged: if r.IsDBNull(26) { nil } else { r.GetBoolean(26) }
            },
            (r Book, id int32) -> { r.Id = id }
        )

        func Chapters(connect Func[SqliteConnection]) SqliteTable[Chapter] -> SqliteTable[Chapter](
            connect,
            "Chapters",
            []SqliteColumn[Chapter]{
                SqliteColumn[Chapter]("Id", (r Chapter) -> r.Id)
            },
            []SqliteColumn[Chapter]{
                SqliteColumn[Chapter]("ChapterInfoId", (r Chapter) -> r.ChapterInfo?.Id ?? r.ChapterInfoId),
                SqliteColumn[Chapter]("LengthMs", (r Chapter) -> r.LengthMs),
                SqliteColumn[Chapter]("ParentChapterId", (r Chapter) -> r.ParentChapter?.Id ?? r.ParentChapterId),
                SqliteColumn[Chapter]("StartOffsetMs", (r Chapter) -> r.StartOffsetMs),
                SqliteColumn[Chapter]("Title", (r Chapter) -> r.Title)
            },
            (r SqliteDataReader) -> Chapter{
                Id: r.GetInt32(0),
                ChapterInfoId: if r.IsDBNull(1) { nil } else { r.GetInt32(1) },
                LengthMs: r.GetInt32(2),
                ParentChapterId: if r.IsDBNull(3) { nil } else { r.GetInt32(3) },
                StartOffsetMs: r.GetInt32(4),
                Title: if r.IsDBNull(5) { nil } else { r.GetString(5) }
            },
            (r Chapter, id int32) -> { r.Id = id }
        )

        func ChapterInfos(connect Func[SqliteConnection]) SqliteTable[ChapterInfo] -> SqliteTable[ChapterInfo](
            connect,
            "ChapterInfos",
            []SqliteColumn[ChapterInfo]{
                SqliteColumn[ChapterInfo]("Id", (r ChapterInfo) -> r.Id)
            },
            []SqliteColumn[ChapterInfo]{
                SqliteColumn[ChapterInfo]("BookId", (r ChapterInfo) -> r.Book?.Id ?? r.BookId),
                SqliteColumn[ChapterInfo]("BrandIntroDurationMs", (r ChapterInfo) -> r.BrandIntroDurationMs),
                SqliteColumn[ChapterInfo]("BrandOutroDurationMs", (r ChapterInfo) -> r.BrandOutroDurationMs),
                SqliteColumn[ChapterInfo]("ComponentId", (r ChapterInfo) -> r.Component?.Id ?? r.ComponentId),
                SqliteColumn[ChapterInfo]("IsAccurate", (r ChapterInfo) -> r.IsAccurate),
                SqliteColumn[ChapterInfo]("RuntimeLengthMs", (r ChapterInfo) -> r.RuntimeLengthMs)
            },
            (r SqliteDataReader) -> ChapterInfo{
                Id: r.GetInt32(0),
                BookId: if r.IsDBNull(1) { nil } else { r.GetInt32(1) },
                BrandIntroDurationMs: r.GetInt32(2),
                BrandOutroDurationMs: r.GetInt32(3),
                ComponentId: if r.IsDBNull(4) { nil } else { r.GetInt32(4) },
                IsAccurate: if r.IsDBNull(5) { nil } else { r.GetBoolean(5) },
                RuntimeLengthMs: r.GetInt32(6)
            },
            (r ChapterInfo, id int32) -> { r.Id = id }
        )

        func Codecs(connect Func[SqliteConnection]) SqliteTable[Codec] -> SqliteTable[Codec](
            connect,
            "Codecs",
            []SqliteColumn[Codec]{
                SqliteColumn[Codec]("Id", (r Codec) -> r.Id)
            },
            []SqliteColumn[Codec]{
                SqliteColumn[Codec]("Name", (r Codec) -> int32(r.Name))
            },
            (r SqliteDataReader) -> Codec{
                Id: r.GetInt32(0),
                Name: cast[ECodec](r.GetInt32(1))
            },
            (r Codec, id int32) -> { r.Id = id }
        )

        func Components(connect Func[SqliteConnection]) SqliteTable[Component] -> SqliteTable[Component](
            connect,
            "Components",
            []SqliteColumn[Component]{
                SqliteColumn[Component]("Id", (r Component) -> r.Id)
            },
            []SqliteColumn[Component]{
                SqliteColumn[Component]("Asin", (r Component) -> r.Asin),
                SqliteColumn[Component]("BitRate", (r Component) -> r.BitRate),
                SqliteColumn[Component]("BookId", (r Component) -> r.Book?.Id ?? r.BookId),
                SqliteColumn[Component]("DownloadQuality", (r Component) -> if r.DownloadQuality == nil { nil } else { int32(r.DownloadQuality!!) }),
                SqliteColumn[Component]("FileCodec", (r Component) -> if r.FileCodec == nil { nil } else { int32(r.FileCodec!!) }),
                SqliteColumn[Component]("FileSizeBytes", (r Component) -> r.FileSizeBytes),
                SqliteColumn[Component]("LicenseIv", (r Component) -> r.LicenseIv),
                SqliteColumn[Component]("LicenseKey", (r Component) -> r.LicenseKey),
                SqliteColumn[Component]("PartNumber", (r Component) -> r.PartNumber),
                SqliteColumn[Component]("RunTimeLengthSeconds", (r Component) -> r.RunTimeLengthSeconds),
                SqliteColumn[Component]("SampleRate", (r Component) -> r.SampleRate),
                SqliteColumn[Component]("Sku", (r Component) -> r.Sku),
                SqliteColumn[Component]("SkuLite", (r Component) -> r.SkuLite),
                SqliteColumn[Component]("Title", (r Component) -> r.Title)
            },
            (r SqliteDataReader) -> Component{
                Id: r.GetInt32(0),
                Asin: if r.IsDBNull(1) { nil } else { r.GetString(1) },
                BitRate: if r.IsDBNull(2) { nil } else { r.GetInt32(2) },
                BookId: r.GetInt32(3),
                DownloadQuality: if r.IsDBNull(4) { nil } else { cast[EDownloadQuality](r.GetInt32(4)) },
                FileCodec: if r.IsDBNull(5) { nil } else { cast[ECodec](r.GetInt32(5)) },
                FileSizeBytes: if r.IsDBNull(6) { nil } else { r.GetInt64(6) },
                LicenseIv: if r.IsDBNull(7) { nil } else { r.GetString(7) },
                LicenseKey: if r.IsDBNull(8) { nil } else { r.GetString(8) },
                PartNumber: r.GetInt32(9),
                RunTimeLengthSeconds: if r.IsDBNull(10) { nil } else { r.GetInt32(10) },
                SampleRate: if r.IsDBNull(11) { nil } else { r.GetInt32(11) },
                Sku: if r.IsDBNull(12) { nil } else { r.GetString(12) },
                SkuLite: if r.IsDBNull(13) { nil } else { r.GetString(13) },
                Title: if r.IsDBNull(14) { nil } else { r.GetString(14) }
            },
            (r Component, id int32) -> { r.Id = id }
        )

        func Conversions(connect Func[SqliteConnection]) SqliteTable[Conversion] -> SqliteTable[Conversion](
            connect,
            "Conversions",
            []SqliteColumn[Conversion]{
                SqliteColumn[Conversion]("Id", (r Conversion) -> r.Id)
            },
            []SqliteColumn[Conversion]{
                SqliteColumn[Conversion]("AccountId", (r Conversion) -> r.AccountId),
                SqliteColumn[Conversion]("AveTrackLengthMinutes", (r Conversion) -> r.AveTrackLengthMinutes),
                SqliteColumn[Conversion]("BookId", (r Conversion) -> r.Book?.Id ?? r.BookId),
                SqliteColumn[Conversion]("ChapterMarkAdjusting", (r Conversion) -> r.ChapterMarkAdjusting),
                SqliteColumn[Conversion]("ComponentId", (r Conversion) -> r.Component?.Id ?? r.ComponentId),
                SqliteColumn[Conversion]("ConvFormat", (r Conversion) -> r.ConvFormat),
                SqliteColumn[Conversion]("ConvMode", (r Conversion) -> r.ConvMode),
                SqliteColumn[Conversion]("DestDirectory", (r Conversion) -> r.DestDirectory),
                SqliteColumn[Conversion]("DownloadFileName", (r Conversion) -> r.DownloadFileName),
                SqliteColumn[Conversion]("LastUpdate", (r Conversion) -> r.LastUpdate),
                SqliteColumn[Conversion]("Mp4AAudio", (r Conversion) -> r.Mp4AAudio),
                SqliteColumn[Conversion]("NamedChapters", (r Conversion) -> r.NamedChapters),
                SqliteColumn[Conversion]("PreferEmbChapMarks", (r Conversion) -> r.PreferEmbChapMarks),
                SqliteColumn[Conversion]("ReducedBitRate", (r Conversion) -> r.ReducedBitRate),
                SqliteColumn[Conversion]("Region", (r Conversion) -> int32(r.Region)),
                SqliteColumn[Conversion]("ShortChapDurSeconds", (r Conversion) -> r.ShortChapDurSeconds),
                SqliteColumn[Conversion]("State", (r Conversion) -> int32(r.State)),
                SqliteColumn[Conversion]("VariableBitRate", (r Conversion) -> r.VariableBitRate),
                SqliteColumn[Conversion]("VeryShortChapDurSeconds", (r Conversion) -> r.VeryShortChapDurSeconds)
            },
            (r SqliteDataReader) -> Conversion{
                Id: r.GetInt32(0),
                AccountId: r.GetInt32(1),
                AveTrackLengthMinutes: if r.IsDBNull(2) { nil } else { r.GetInt32(2) },
                BookId: if r.IsDBNull(3) { nil } else { r.GetInt32(3) },
                ChapterMarkAdjusting: if r.IsDBNull(4) { nil } else { r.GetBoolean(4) },
                ComponentId: if r.IsDBNull(5) { nil } else { r.GetInt32(5) },
                ConvFormat: if r.IsDBNull(6) { nil } else { r.GetInt32(6) },
                ConvMode: if r.IsDBNull(7) { nil } else { r.GetInt32(7) },
                DestDirectory: if r.IsDBNull(8) { nil } else { r.GetString(8) },
                DownloadFileName: if r.IsDBNull(9) { nil } else { r.GetString(9) },
                LastUpdate: r.GetDateTime(10),
                Mp4AAudio: if r.IsDBNull(11) { nil } else { r.GetInt32(11) },
                NamedChapters: if r.IsDBNull(12) { nil } else { r.GetBoolean(12) },
                PreferEmbChapMarks: if r.IsDBNull(13) { nil } else { r.GetBoolean(13) },
                ReducedBitRate: if r.IsDBNull(14) { nil } else { r.GetInt32(14) },
                Region: cast[ERegion](r.GetInt32(15)),
                ShortChapDurSeconds: if r.IsDBNull(16) { nil } else { r.GetInt32(16) },
                State: cast[EConversionState](r.GetInt32(17)),
                VariableBitRate: if r.IsDBNull(18) { nil } else { r.GetBoolean(18) },
                VeryShortChapDurSeconds: if r.IsDBNull(19) { nil } else { r.GetInt32(19) }
            },
            (r Conversion, id int32) -> { r.Id = id }
        )

        func Genres(connect Func[SqliteConnection]) SqliteTable[Genre] -> SqliteTable[Genre](
            connect,
            "Genres",
            []SqliteColumn[Genre]{
                SqliteColumn[Genre]("Id", (r Genre) -> r.Id)
            },
            []SqliteColumn[Genre]{
                SqliteColumn[Genre]("ExternalId", (r Genre) -> r.ExternalId),
                SqliteColumn[Genre]("Name", (r Genre) -> r.Name)
            },
            (r SqliteDataReader) -> Genre{
                Id: r.GetInt32(0),
                ExternalId: r.GetInt64(1),
                Name: if r.IsDBNull(2) { nil } else { r.GetString(2) }
            },
            (r Genre, id int32) -> { r.Id = id }
        )

        func Ladders(connect Func[SqliteConnection]) SqliteTable[Ladder] -> SqliteTable[Ladder](
            connect,
            "Ladders",
            []SqliteColumn[Ladder]{
                SqliteColumn[Ladder]("Id", (r Ladder) -> r.Id)
            },
            []SqliteColumn[Ladder]{},
            (r SqliteDataReader) -> Ladder{
                Id: r.GetInt32(0)
            },
            (r Ladder, id int32) -> { r.Id = id }
        )

        func Narrators(connect Func[SqliteConnection]) SqliteTable[Narrator] -> SqliteTable[Narrator](
            connect,
            "Narrators",
            []SqliteColumn[Narrator]{
                SqliteColumn[Narrator]("Id", (r Narrator) -> r.Id)
            },
            []SqliteColumn[Narrator]{
                SqliteColumn[Narrator]("Asin", (r Narrator) -> r.Asin),
                SqliteColumn[Narrator]("Name", (r Narrator) -> r.Name)
            },
            (r SqliteDataReader) -> Narrator{
                Id: r.GetInt32(0),
                Asin: if r.IsDBNull(1) { nil } else { r.GetString(1) },
                Name: if r.IsDBNull(2) { nil } else { r.GetString(2) }
            },
            (r Narrator, id int32) -> { r.Id = id }
        )

        func PseudoAsins(connect Func[SqliteConnection]) SqliteTable[PseudoAsin] -> SqliteTable[PseudoAsin](
            connect,
            "PseudoAsins",
            []SqliteColumn[PseudoAsin]{
                SqliteColumn[PseudoAsin]("Id", (r PseudoAsin) -> int32(r.Id))
            },
            []SqliteColumn[PseudoAsin]{
                SqliteColumn[PseudoAsin]("LatestId", (r PseudoAsin) -> r.LatestId)
            },
            (r SqliteDataReader) -> PseudoAsin{
                Id: cast[EPseudoAsinId](r.GetInt32(0)),
                LatestId: r.GetInt32(1)
            },
            nil
        )

        func Rungs(connect Func[SqliteConnection]) SqliteTable[Rung] -> SqliteTable[Rung](
            connect,
            "Rungs",
            []SqliteColumn[Rung]{
                SqliteColumn[Rung]("OrderIdx", (r Rung) -> r.OrderIdx),
                SqliteColumn[Rung]("GenreId", (r Rung) -> r.Genre?.Id ?? r.GenreId)
            },
            []SqliteColumn[Rung]{},
            (r SqliteDataReader) -> Rung{
                OrderIdx: r.GetInt32(0),
                GenreId: r.GetInt32(1)
            },
            nil
        )

        func Series(connect Func[SqliteConnection]) SqliteTable[Series] -> SqliteTable[Series](
            connect,
            "Series",
            []SqliteColumn[Series]{
                SqliteColumn[Series]("Id", (r Series) -> r.Id)
            },
            []SqliteColumn[Series]{
                SqliteColumn[Series]("Asin", (r Series) -> r.Asin),
                SqliteColumn[Series]("Sku", (r Series) -> r.Sku),
                SqliteColumn[Series]("SkuLite", (r Series) -> r.SkuLite),
                SqliteColumn[Series]("Title", (r Series) -> r.Title)
            },
            (r SqliteDataReader) -> Series{
                Id: r.GetInt32(0),
                Asin: if r.IsDBNull(1) { nil } else { r.GetString(1) },
                Sku: if r.IsDBNull(2) { nil } else { r.GetString(2) },
                SkuLite: if r.IsDBNull(3) { nil } else { r.GetString(3) },
                Title: if r.IsDBNull(4) { nil } else { r.GetString(4) }
            },
            (r Series, id int32) -> { r.Id = id }
        )

        func SeriesBooks(connect Func[SqliteConnection]) SqliteTable[SeriesBook] -> SqliteTable[SeriesBook](
            connect,
            "SeriesBooks",
            []SqliteColumn[SeriesBook]{
                SqliteColumn[SeriesBook]("SeriesId", (r SeriesBook) -> r.Series?.Id ?? r.SeriesId),
                SqliteColumn[SeriesBook]("BookId", (r SeriesBook) -> r.Book?.Id ?? r.BookId)
            },
            []SqliteColumn[SeriesBook]{
                SqliteColumn[SeriesBook]("BookNumber", (r SeriesBook) -> r.BookNumber),
                SqliteColumn[SeriesBook]("Sequence", (r SeriesBook) -> r.Sequence),
                SqliteColumn[SeriesBook]("Sort", (r SeriesBook) -> r.Sort),
                SqliteColumn[SeriesBook]("SubNumber", (r SeriesBook) -> r.SubNumber)
            },
            (r SqliteDataReader) -> SeriesBook{
                SeriesId: r.GetInt32(0),
                BookId: r.GetInt32(1),
                BookNumber: r.GetInt32(2),
                Sequence: if r.IsDBNull(3) { nil } else { r.GetString(3) },
                Sort: if r.IsDBNull(4) { nil } else { r.GetInt32(4) },
                SubNumber: if r.IsDBNull(5) { nil } else { r.GetInt32(5) }
            },
            nil
        )
    }
}

data class AuthorBook(AuthorsId int32, BooksId int32) { }
data class BookCodec(BooksId int32, CodecsId int32) { }
data class BookGenre(BooksId int32, GenresId int32) { }
data class BookLadder(BooksId int32, LaddersId int32) { }
data class BookNarrator(BooksId int32, NarratorsId int32) { }
data class LadderRung(LaddersId int32, RungsOrderIdx int32, RungsGenreId int32) { }
