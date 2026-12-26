package com.example.hapcounter.service

import com.example.hapcounter.model.DbColumn
import com.example.hapcounter.repository.AdminDatabase
import com.example.hapcounter.repository.DbTableRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service

@Service
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class DbTableService(
    private val database: AdminDatabase,
    private val tables: DbTableRepository,
) {
    fun listNames(): List<String> = database.transaction { tables.listNames() }

    fun listColumns(tableName: String): List<DbColumn> = database.transaction {
        if (tableName !in tables.listNames()) throw AdminNotFound()
        tables.listColumns(tableName)
    }
}
