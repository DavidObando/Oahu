package Oahu.BooksDatabase

import Oahu.Aux
import System.IO
import System.Threading.Tasks

shared class LibraryDatabase {
    func PathFor(directory string? = nil, filename string? = nil) string ->
        Path.Combine(directory ?? Path.Combine(ApplEnv.LocalApplDirectory, "data"), filename ?? "audiobooks.db")

    func StartupAsync(directory string? = nil, filename string? = nil) Task[bool] ->
        Task.Run[bool](() -> {
            SqliteSchema.Initialize(PathFor(directory, filename))
            return true
        })
}
