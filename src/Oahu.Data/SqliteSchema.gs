package Oahu.BooksDatabase

import Microsoft.Data.Sqlite
import System
import System.IO

class SqliteSchema {
    shared {
        private let MigrationIds[]string = []string{
            "20220107145340_InitialCreate",
            "20220119172449_SeriesSeq",
            "20220122181409_ChapterTree",
            "20220210175323_NullableDeleted",
            "20220219161122_DownloadQuality"
        }

        func Initialize(path string) void {
            let fullPath = Path.GetFullPath(path)
            Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!!)
            using let connection = Open(fullPath, SqliteOpenMode.ReadWriteCreate)
            // BEGIN IMMEDIATE serializes the history check, backup, and upgrade across processes.
            using let transaction = connection.BeginTransaction(deferred: false)
            let applied = GetAppliedCount(connection, transaction)
            if applied == MigrationIds.Length {
                transaction.Commit()
                return
            }

            if applied == 0 && HasUnversionedSchema(connection, transaction) {
                throw InvalidOperationException("The database has a schema but no Oahu migration history.")
            }
            if FileInfo(fullPath).Length > 0 {
                let version = if applied == 0 { "(no mig)" } else { MigrationIds[applied - 1] }
                Backup(fullPath, version)
            }
            var index = applied
            while index < MigrationIds.Length {
                let migration = MigrationIds[index]
                let resource = "Oahu.BooksDatabase.Migrations.$migration.sql"
                using let stream = typeof(SqliteSchema).Assembly.GetManifestResourceStream(resource)
                    ?? throw InvalidOperationException("Missing SQLite migration resource: $resource")
                using let script = StreamReader(stream)
                using let command = Command(connection, transaction, script.ReadToEnd())
                command.ExecuteNonQuery()
                index++
            }
            transaction.Commit()
        }

        private func GetAppliedCount(connection SqliteConnection, transaction SqliteTransaction) int32 {
            using let exists = Command(connection, transaction,
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = '__EFMigrationsHistory')")
            if Convert.ToInt64(exists.ExecuteScalar()) == 0 {
                return 0
            }
            using let history = Command(connection, transaction,
                "SELECT MigrationId FROM __EFMigrationsHistory ORDER BY MigrationId COLLATE BINARY")
            using let rows = history.ExecuteReader()
            var index = 0
            while rows.Read() {
                let migration = rows.GetString(0)
                if index == MigrationIds.Length || !string.Equals(migration, MigrationIds[index], StringComparison.Ordinal) {
                    throw InvalidOperationException("The database has an unsupported Oahu migration history: $migration")
                }
                index++
            }
            return index
        }

        private func HasUnversionedSchema(connection SqliteConnection, transaction SqliteTransaction) bool {
            using let command = Command(connection, transaction,
                "SELECT EXISTS(SELECT 1 FROM sqlite_schema WHERE substr(name, 1, 7) <> 'sqlite_' AND name NOT IN ('__EFMigrationsHistory', '__EFMigrationsLock'))")
            return Convert.ToInt64(command.ExecuteScalar()) != 0
        }

        private func Backup(path string, version string) {
            let directory = Path.GetDirectoryName(path)!!
            let stem = Path.GetFileNameWithoutExtension(path)
            let ext = Path.GetExtension(path)
            let staging = Path.Combine(directory, ".$stem.${Guid.NewGuid():N}.backup")
            try {
                let options = FileStreamOptions{Mode: FileMode.CreateNew, Access: FileAccess.Write}
                if !OperatingSystem.IsWindows() {
                    options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite
                }
                {
                    using let file = FileStream(staging, options)
                }
                {
                    // Copy committed pages (including WAL), not just the main database file.
                    using let source = Open(path, SqliteOpenMode.ReadOnly)
                    using let destination = Open(staging, SqliteOpenMode.ReadWrite)
                    source.BackupDatabase(destination)
                }
                var target = Path.Combine(directory, "$stem $version$ext")
                if File.Exists(target) {
                    target = Path.Combine(directory, "$stem $version ${Guid.NewGuid():N}$ext")
                }
                File.Move(staging, target)
            } finally {
                if File.Exists(staging) {
                    File.Delete(staging)
                }
            }
        }

        private func Open(path string, mode SqliteOpenMode) SqliteConnection {
            let options = SqliteConnectionStringBuilder{
                DataSource: path,
                Mode: mode,
                Pooling: false,
                // EF rebuilds tables with foreign keys disabled; keep that behavior in one transaction.
                ForeignKeys: false
            }
            let connection = SqliteConnection(options.ToString())
            try {
                connection.Open()
                return connection
            } catch {
                connection.Dispose()
                rethrow
            }
        }

        private func Command(connection SqliteConnection, transaction SqliteTransaction, sql string) SqliteCommand {
            let command = connection.CreateCommand()
            command.Transaction = transaction
            command.CommandText = sql
            return command
        }
    }
}
