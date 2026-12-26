package com.example.hapcounter.repository

import org.jetbrains.exposed.v1.core.CustomFunction
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.TextColumnType
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.neq
import org.jetbrains.exposed.v1.jdbc.select
import org.springframework.stereotype.Repository

@Repository
internal class DbTableRepository {
    /** アプリのテーブル名を名前順に返す。Flyway の適用履歴はアプリのデータではないため除く。 */
    fun listNames(): List<String> =
        PgTables.select(PgTables.name)
            .where { (PgTables.schema eq currentSchema) and (PgTables.name neq "flyway_schema_history") }
            .orderBy(PgTables.name)
            .map { it[PgTables.name] }
}

private val currentSchema = CustomFunction<String>("current_schema", TextColumnType())

/** PostgreSQL が提供する、テーブルの一覧のビュー */
private object PgTables : Table("pg_catalog.pg_tables") {
    val schema = text("schemaname")
    val name = text("tablename")
}
