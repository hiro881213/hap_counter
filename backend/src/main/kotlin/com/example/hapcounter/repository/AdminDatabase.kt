package com.example.hapcounter.repository

import java.sql.SQLException
import javax.sql.DataSource
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.transactions.TransactionManager
import org.jetbrains.exposed.v1.jdbc.transactions.transaction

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
}

internal fun SQLException.isUniqueViolation(): Boolean = sqlState == "23505"
