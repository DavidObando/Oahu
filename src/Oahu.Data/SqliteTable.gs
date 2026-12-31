package Oahu.BooksDatabase

import Microsoft.Data.Sqlite
import System
import System.Collections.Generic
import System.Linq

internal data class SqliteColumn[T](Name string, Value Func[T, object?]) { }

class SqliteTable[T class] {
    private let connect Func[SqliteConnection]
    private let table string
    private let keys[]SqliteColumn[T]
    private let fields[]SqliteColumn[T]
    private let readRow Func[SqliteDataReader, T]
    private let setId Action[T, int32]?
    private let readSql string
    private let orderSql string
    private let keySql string

    internal init(
        connect Func[SqliteConnection],
        table string,
        keys[]SqliteColumn[T],
        fields[]SqliteColumn[T],
        readRow Func[SqliteDataReader, T],
        setId Action[T, int32]?
    ) {
        this.connect = connect
        this.table = "[$table]"
        this.keys = keys
        this.fields = fields
        this.readRow = readRow
        this.setId = setId
        let names = string.Join(", ", keys.Concat(fields).Select((column SqliteColumn[T]) -> "[${column.Name}]"))
        readSql = "SELECT $names FROM ${this.table}"
        orderSql = string.Join(", ", keys.Select((column SqliteColumn[T]) -> "[${column.Name}]"))
        keySql = string.Join(" AND ", keys.Select((column SqliteColumn[T]) -> Assignment(column)))
    }

    /// Reads all rows without loading navigation properties.
    func ReadAll(tx SqliteTransaction? = nil) IReadOnlyList[T] {
        using let cmd = Command("$readSql ORDER BY $orderSql", tx)
        return ReadRows(cmd)
    }

    /// Reads a row by its single integer key without loading navigation properties.
    func Get(id int32, tx SqliteTransaction? = nil) T? {
        if keys.Length != 1 {
            throw InvalidOperationException("$table has a composite key.")
        }
        using let cmd = Command("$readSql WHERE $keySql", tx)
        cmd.Parameters.AddWithValue("@${keys[0].Name}", id)
        return ReadOne(cmd)
    }

    internal func FindByText(name string, value string, tx SqliteTransaction?) T? {
        let column = fields.FirstOrDefault((field SqliteColumn[T]) -> field.Name == name)
        if column == nil {
            throw ArgumentException("'$name' is not a column of $table.", "name")
        }
        using let cmd = Command("$readSql WHERE ${Assignment(column)}", tx)
        cmd.Parameters.AddWithValue("@${column.Name}", value)
        return ReadOne(cmd)
    }

    internal func ReadWhere(
        predicateSql string, tx SqliteTransaction, bindParameters Action[SqliteParameterCollection]
    ) IReadOnlyList[T] {
        using let cmd = Command("$readSql WHERE $predicateSql ORDER BY $orderSql", tx)
        bindParameters(cmd.Parameters)
        return ReadRows(cmd)
    }

    func Insert(row T, tx SqliteTransaction) {
        let generated = setId != nil && object.Equals(keys[0].Value(row), 0)
        let columns = if generated { fields } else { keys.Concat(fields).ToArray() }
        let names = string.Join(", ", columns.Select((column SqliteColumn[T]) -> "[${column.Name}]"))
        let parameters = string.Join(", ", columns.Select((column SqliteColumn[T]) -> "@${column.Name}"))
        let sql = if columns.Length == 0 {
            "INSERT INTO $table DEFAULT VALUES"
        } else {
            "INSERT INTO $table ($names) VALUES ($parameters)"
        }
        using let cmd = Command(sql, tx)
        Bind(cmd, row, columns)
        cmd.ExecuteNonQuery()
        if generated {
            using let idCmd = Command("SELECT last_insert_rowid()", tx)
            setId!!(row, Convert.ToInt32(idCmd.ExecuteScalar()))
        }
    }

    /// Updates the selected non-key columns, or all non-key columns if none are supplied.
    func Update(row T, tx SqliteTransaction, columns ...string) {
        var updates[]SqliteColumn[T] = fields
        if columns.Length != 0 {
            let selected = List[SqliteColumn[T]]()
            for name in columns.Distinct(StringComparer.Ordinal) {
                let column = fields.FirstOrDefault((field SqliteColumn[T]) -> field.Name == name)
                if column == nil {
                    throw ArgumentException("'$name' is not a writable column of $table.", "columns")
                }
                selected.Add(column)
            }
            updates = selected.ToArray()
        }
        if updates.Length == 0 {
            return
        }
        let assignments = string.Join(", ", updates.Select((column SqliteColumn[T]) -> Assignment(column)))
        using let cmd = Command("UPDATE $table SET $assignments WHERE $keySql", tx)
        Bind(cmd, row, updates)
        Bind(cmd, row, keys)
        cmd.ExecuteNonQuery()
    }

    func Delete(row T, tx SqliteTransaction) {
        using let cmd = Command("DELETE FROM $table WHERE $keySql", tx)
        Bind(cmd, row, keys)
        cmd.ExecuteNonQuery()
    }

    private func Command(sql string, tx SqliteTransaction?) SqliteCommand {
        let cmd = connect().CreateCommand()
        cmd.Transaction = tx
        cmd.CommandText = sql
        return cmd
    }

    private func ReadOne(cmd SqliteCommand) T? {
        using let reader = cmd.ExecuteReader()
        return if reader.Read() { readRow(reader) } else { nil }
    }

    private func ReadRows(cmd SqliteCommand) IReadOnlyList[T] {
        using let reader = cmd.ExecuteReader()
        let rows = List[T]()
        while reader.Read() {
            rows.Add(readRow(reader))
        }
        return rows
    }

    shared {
        private func Assignment(column SqliteColumn[T]) string -> "[${column.Name}] = @${column.Name}"

        private func Bind(cmd SqliteCommand, row T, columns[]SqliteColumn[T]) {
            for column in columns {
                cmd.Parameters.AddWithValue("@${column.Name}", column.Value(row) ?? DBNull.Value)
            }
        }
    }
}
