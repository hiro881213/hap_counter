package com.example.hapcounter.repository

import com.example.hapcounter.model.DbColumn
import org.jetbrains.exposed.v1.core.CustomFunction
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.TextColumnType
import org.jetbrains.exposed.v1.core.alias
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.neq
import org.jetbrains.exposed.v1.jdbc.select
import org.springframework.stereotype.Repository

@Repository
internal class DbTableRepository {
    /** Flyway の適用履歴は、アプリのデータではないため除く。 */
    private val isAppTable = (PgTables.schema eq currentSchema) and (PgTables.name neq "flyway_schema_history")

    /** アプリのテーブル名を名前順に返す。 */
    fun listNames(): List<String> =
        PgTables.select(PgTables.name)
            .where { isAppTable }
            .orderBy(PgTables.name)
            .map { it[PgTables.name] }

    /** 項目をテーブルでの定義順に返す。アプリのテーブルでなければ空になる。 */
    fun listColumns(tableName: String): List<DbColumn> {
        val enums = PgEnums.join(PgTypes, JoinType.INNER, PgEnums.typeId, PgTypes.id)
            .join(PgNamespaces, JoinType.INNER, PgTypes.namespaceId, PgNamespaces.id)
            .select(PgTypes.name, PgEnums.label, PgEnums.sortOrder)
            .where { PgNamespaces.name eq currentSchema }
            .alias("enums")
        val enumValue = enums[PgEnums.label]
        // Enum の項目は、値ごとに1行になる。
        return PgTables
            .join(ColumnDefinitions, JoinType.INNER) {
                (ColumnDefinitions.schema eq PgTables.schema) and (ColumnDefinitions.table eq PgTables.name)
            }
            .join(enums, JoinType.LEFT, ColumnDefinitions.typeName, enums[PgTypes.name])
            .select(ColumnDefinitions.columns + enumValue)
            .where { isAppTable and (PgTables.name eq tableName) }
            .orderBy(ColumnDefinitions.position to SortOrder.ASC, enums[PgEnums.sortOrder] to SortOrder.ASC)
            .groupBy { it[ColumnDefinitions.position] }
            .values.map { rows -> dbColumn(rows.first(), rows.mapNotNull { it.getOrNull(enumValue) }) }
    }

    private fun dbColumn(row: ResultRow, enumValues: List<String>): DbColumn {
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
            enumValues = enumValues,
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
