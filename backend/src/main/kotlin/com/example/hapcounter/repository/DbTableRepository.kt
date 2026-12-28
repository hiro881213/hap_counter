package com.example.hapcounter.repository

import com.example.hapcounter.model.DbColumn
import org.jetbrains.exposed.v1.core.CustomFunction
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.TextColumnType
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.neq
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.springframework.stereotype.Repository

@Repository
internal class DbTableRepository {
    /** アプリのテーブル名を名前順に返す。Flyway の適用履歴はアプリのデータではないため除く。 */
    fun listNames(): List<String> =
        PgTables.select(PgTables.name)
            .where { (PgTables.schema eq currentSchema) and (PgTables.name neq "flyway_schema_history") }
            .orderBy(PgTables.name)
            .map { it[PgTables.name] }

    /** 項目をテーブルでの定義順に返す。 */
    fun listColumns(tableName: String): List<DbColumn> {
        val enumValues = enumValuesByType()
        return ColumnDefinitions.selectAll()
            .where { (ColumnDefinitions.schema eq currentSchema) and (ColumnDefinitions.table eq tableName) }
            .orderBy(ColumnDefinitions.position)
            .map { dbColumn(it, enumValues) }
    }

    /** Enum の型名ごとに、値を定義順に返す。 */
    private fun enumValuesByType(): Map<String, List<String>> =
        PgEnums.join(PgTypes, JoinType.INNER, PgEnums.typeId, PgTypes.id)
            .join(PgNamespaces, JoinType.INNER, PgTypes.namespaceId, PgNamespaces.id)
            .select(PgTypes.name, PgEnums.label)
            .where { PgNamespaces.name eq currentSchema }
            .orderBy(PgEnums.sortOrder)
            .groupBy({ it[PgTypes.name] }, { it[PgEnums.label] })

    private fun dbColumn(row: ResultRow, enumValues: Map<String, List<String>>): DbColumn {
        val dataType = row[ColumnDefinitions.dataType]
        val typeName = row[ColumnDefinitions.typeName]
        return DbColumn(
            name = row[ColumnDefinitions.name],
            type = when (dataType) {
                // 配列の型名は、要素の型名の先頭に _ が付いた形で返る。
                "ARRAY" -> "${typeName.removePrefix("_")}[]"

                "USER-DEFINED" -> typeName

                else -> dataType
            },
            enumValues = if (dataType == "USER-DEFINED") enumValues[typeName].orEmpty() else emptyList(),
            // 整数型の精度は2進数の桁数なので、桁数を指定して定義する numeric だけを対象にする。
            length = row[ColumnDefinitions.characterLength]
                ?: row[ColumnDefinitions.numericPrecision].takeIf { dataType == "numeric" },
            nullable = row[ColumnDefinitions.nullable] == "YES",
        )
    }
}

private val currentSchema = CustomFunction<String>("current_schema", TextColumnType())

/** PostgreSQL が提供する、テーブルの一覧のビュー */
private object PgTables : Table("pg_catalog.pg_tables") {
    val schema = text("schemaname")
    val name = text("tablename")
}

/** PostgreSQL が提供する、項目の定義のビュー */
private object ColumnDefinitions : Table("information_schema.columns") {
    val schema = text("table_schema")
    val table = text("table_name")
    val name = text("column_name")
    val position = integer("ordinal_position")
    val dataType = text("data_type")
    val typeName = text("udt_name")
    val characterLength = integer("character_maximum_length").nullable()
    val numericPrecision = integer("numeric_precision").nullable()
    val nullable = text("is_nullable")
}

/** PostgreSQL の Enum の値。型の名前とスキーマは PgTypes と PgNamespaces から取得する。 */
private object PgEnums : Table("pg_catalog.pg_enum") {
    val typeId = long("enumtypid")
    val sortOrder = float("enumsortorder")
    val label = text("enumlabel")
}

private object PgTypes : Table("pg_catalog.pg_type") {
    val id = long("oid")
    val name = text("typname")
    val namespaceId = long("typnamespace")
}

private object PgNamespaces : Table("pg_catalog.pg_namespace") {
    val id = long("oid")
    val name = text("nspname")
}
