package Oahu.BooksDatabase

import Microsoft.Data.Sqlite
import System
import System.Collections.Generic
import System.Linq

/// A detached, fully hydrated view of the persisted book catalog.
class BookSnapshot {
    prop Accounts IReadOnlyList[Account] { get; }
    prop Authors IReadOnlyList[Author] { get; }
    prop Books IReadOnlyList[Book] { get; }
    prop ChapterInfos IReadOnlyList[ChapterInfo] { get; }
    prop Chapters IReadOnlyList[Chapter] { get; }
    prop Codecs IReadOnlyList[Codec] { get; }
    prop Components IReadOnlyList[Component] { get; }
    prop Conversions IReadOnlyList[Conversion] { get; }
    prop Genres IReadOnlyList[Genre] { get; }
    prop Ladders IReadOnlyList[Ladder] { get; }
    prop Narrators IReadOnlyList[Narrator] { get; }
    prop PseudoAsins IReadOnlyList[PseudoAsin] { get; }
    prop Rungs IReadOnlyList[Rung] { get; }
    prop Series IReadOnlyList[Series] { get; }
    prop SeriesBooks IReadOnlyList[SeriesBook] { get; }
    prop AuthorBook IReadOnlyList[AuthorBook] { get; }
    prop BookCodec IReadOnlyList[BookCodec] { get; }
    prop BookGenre IReadOnlyList[BookGenre] { get; }
    prop BookLadder IReadOnlyList[BookLadder] { get; }
    prop BookNarrator IReadOnlyList[BookNarrator] { get; }
    prop LadderRung IReadOnlyList[LadderRung] { get; }

    internal init(store SqliteBookStore, tx SqliteTransaction, includeChapters bool) {
        Accounts = store.Accounts.ReadAll(tx)
        Authors = store.Authors.ReadAll(tx)
        Books = store.Books.ReadAll(tx)
        ChapterInfos = if includeChapters { store.ChapterInfos.ReadAll(tx) } else { Array.Empty[ChapterInfo]() }
        Chapters = if includeChapters { store.Chapters.ReadAll(tx) } else { Array.Empty[Chapter]() }
        Codecs = store.Codecs.ReadAll(tx)
        Components = store.Components.ReadAll(tx)
        Conversions = store.Conversions.ReadAll(tx)
        Genres = store.Genres.ReadAll(tx)
        Ladders = store.Ladders.ReadAll(tx)
        Narrators = store.Narrators.ReadAll(tx)
        PseudoAsins = store.PseudoAsins.ReadAll(tx)
        Rungs = store.Rungs.ReadAll(tx)
        Series = store.Series.ReadAll(tx)
        SeriesBooks = store.SeriesBooks.ReadAll(tx)
        AuthorBook = store.AuthorBook.ReadAll(tx)
        BookCodec = store.BookCodec.ReadAll(tx)
        BookGenre = store.BookGenre.ReadAll(tx)
        BookLadder = store.BookLadder.ReadAll(tx)
        BookNarrator = store.BookNarrator.ReadAll(tx)
        LadderRung = store.LadderRung.ReadAll(tx)
        Hydrate()
    }

    private func Hydrate() {
        let authors = Authors.ToDictionary((r Author) -> r.Id)
        let books = Books.ToDictionary((r Book) -> r.Id)
        let chapterInfos = ChapterInfos.ToDictionary((r ChapterInfo) -> r.Id)
        let chapters = Chapters.ToDictionary((r Chapter) -> r.Id)
        let codecs = Codecs.ToDictionary((r Codec) -> r.Id)
        let components = Components.ToDictionary((r Component) -> r.Id)
        let genres = Genres.ToDictionary((r Genre) -> r.Id)
        let ladders = Ladders.ToDictionary((r Ladder) -> r.Id)
        let narrators = Narrators.ToDictionary((r Narrator) -> r.Id)
        let rungs = Rungs.ToDictionary((r Rung) -> (r.OrderIdx, r.GenreId))
        let series = Series.ToDictionary((r Series) -> r.Id)

        for component in Components {
            if books.TryGetValue(component.BookId, out var book) {
                component.Book = book
                book.Components!!.Add(component)
            }
        }
        for conversion in Conversions {
            if conversion.BookId != nil && books.TryGetValue(conversion.BookId!!, out var book) {
                conversion.Book = book
                book.Conversion = conversion
            }
            if conversion.ComponentId != nil && components.TryGetValue(conversion.ComponentId!!, out var component) {
                conversion.Component = component
                component.Conversion = conversion
            }
        }
        for info in ChapterInfos {
            if info.BookId != nil && books.TryGetValue(info.BookId!!, out var book) {
                info.Book = book
                book.ChapterInfo = info
            }
            if info.ComponentId != nil && components.TryGetValue(info.ComponentId!!, out var component) {
                info.Component = component
                component.ChapterInfo = info
            }
        }
        for chapter in Chapters.OrderBy((r Chapter) -> r.StartOffsetMs) {
            if chapter.ChapterInfoId != nil && chapterInfos.TryGetValue(chapter.ChapterInfoId!!, out var info) {
                chapter.ChapterInfo = info
                info.Chapters!!.Add(chapter)
            }
            if chapter.ParentChapterId != nil && chapters.TryGetValue(chapter.ParentChapterId!!, out var parent) {
                chapter.ParentChapter = parent
                parent.Chapters!!.Add(chapter)
            }
        }
        for link in SeriesBooks {
            if books.TryGetValue(link.BookId, out var book) {
                link.Book = book
                book.Series!!.Add(link)
            }
            if series.TryGetValue(link.SeriesId, out var item) {
                link.Series = item
                item.Books!!.Add(link)
            }
        }
        for rung in Rungs {
            if genres.TryGetValue(rung.GenreId, out var genre) {
                rung.Genre = genre
            }
        }
        for link in AuthorBook {
            if books.TryGetValue(link.BooksId, out var book) && authors.TryGetValue(link.AuthorsId, out var author) {
                book.Authors!!.Add(author)
                author.Books!!.Add(book)
            }
        }
        for link in BookCodec {
            if books.TryGetValue(link.BooksId, out var book) && codecs.TryGetValue(link.CodecsId, out var codec) {
                book.Codecs!!.Add(codec)
                codec.Books!!.Add(book)
            }
        }
        for link in BookGenre {
            if books.TryGetValue(link.BooksId, out var book) && genres.TryGetValue(link.GenresId, out var genre) {
                book.Genres!!.Add(genre)
                genre.Books!!.Add(book)
            }
        }
        for link in BookLadder {
            if books.TryGetValue(link.BooksId, out var book) && ladders.TryGetValue(link.LaddersId, out var ladder) {
                book.Ladders!!.Add(ladder)
                ladder.Books!!.Add(book)
            }
        }
        for link in BookNarrator {
            if books.TryGetValue(link.BooksId, out var book) && narrators.TryGetValue(link.NarratorsId, out var narrator) {
                book.Narrators!!.Add(narrator)
                narrator.Books!!.Add(book)
            }
        }
        for link in LadderRung {
            if ladders.TryGetValue(link.LaddersId, out var ladder) &&
                rungs.TryGetValue((link.RungsOrderIdx, link.RungsGenreId), out var rung) {
                ladder.Rungs!!.Add(rung)
                rung.Ladders!!.Add(ladder)
            }
        }
    }
}
