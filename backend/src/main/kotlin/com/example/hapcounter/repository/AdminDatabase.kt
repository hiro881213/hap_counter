package com.example.hapcounter.repository

import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.transactions.TransactionManager
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import java.sql.SQLException
import javax.sql.DataSource

internal class AdminDatabase(dataSource: DataSource) {
    // 分離レベルは PostgreSQL の既定値（READ COMMITTED）を使う。トランザクションごとに設定すると往復が増え、
    // Neon のプーラー経由では、ほかの処理が使う接続にも設定が残る可能性がある。
    private val database = Database.connect(
        dataSource,
        manager = { TransactionManager(it) { connection, _ -> connection.autoCommit = false } },
    )

    fun <T> transaction(block: () -> T): T = transaction(db = database) {
        maxAttempts = 1
        block()
    }

    /**
     * 読み取りだけの処理を、トランザクションを開始せずに実行し、COMMIT の往復を省く。
     * READ COMMITTED では問い合わせごとに最新の状態を読むため、トランザクションの有無で結果は変わらない。
     * 書き込みは1文ごとに確定し、失敗しても元に戻らないため、transaction を使う。
     */
    fun <T> read(block: () -> T): T = transaction(db = database) {
        maxAttempts = 1
        connection.autoCommit = true
        try {
            block()
        } finally {
            // 処理の後に Exposed が行うコミットやロールバックは、自動コミットのままでは失敗する。
            if (!connection.isClosed) connection.autoCommit = false
        }
    }
}

internal fun SQLException.isUniqueViolation(): Boolean = sqlState == "23505"
