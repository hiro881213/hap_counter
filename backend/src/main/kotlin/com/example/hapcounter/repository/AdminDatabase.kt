package com.example.hapcounter.repository

import java.sql.Connection
import java.sql.SQLException
import javax.sql.DataSource
import org.jetbrains.exposed.v1.jdbc.Database
import org.jetbrains.exposed.v1.jdbc.JdbcTransaction
import org.jetbrains.exposed.v1.jdbc.transactions.transaction

internal class AdminDatabase(dataSource: DataSource) {
    private val database = Database.connect(dataSource)

    fun <T> transaction(
        isolation: Int = Connection.TRANSACTION_READ_COMMITTED,
        block: JdbcTransaction.() -> T,
    ): T = transaction(transactionIsolation = isolation, db = database) {
        maxAttempts = 1
        block()
    }
}

internal fun SQLException.isUniqueViolation(): Boolean = sqlState == "23505"
