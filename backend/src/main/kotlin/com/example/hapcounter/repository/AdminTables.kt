package com.example.hapcounter.repository

import org.jetbrains.exposed.v1.core.Column
import org.jetbrains.exposed.v1.core.ColumnSet
import org.jetbrains.exposed.v1.core.ColumnType
import org.jetbrains.exposed.v1.core.Expression
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.Op
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.java.javaUUID
import org.jetbrains.exposed.v1.javatime.JavaLocalDateColumnType
import org.jetbrains.exposed.v1.javatime.date
import org.jetbrains.exposed.v1.javatime.timestampWithTimeZone
import org.postgresql.util.PGobject
import java.time.LocalDate
import java.util.UUID

internal object Stores : Table("happing_bar_info") {
    val id = javaUUID("id")
    val name = varchar("name", 64)
    val identifier = varchar("identifier", 32).nullable()
    val locationId = javaUUID("location_id").nullable()
    val hpHomeUrl = varchar("hp_home_url", 64).nullable()
    val hpBbsUrl = varchar("hp_bbs_url", 64).nullable()
    val bbsAnalysisEnabled = bool("bbs_analysis_enabled")
    val postType = registerColumn("post_type", PostgresEnumColumnType("bbs_post_type"))
    val createdAt = timestampWithTimeZone("created_at").databaseGenerated()
    val updatedAt = timestampWithTimeZone("updated_at").databaseGenerated()
    override val primaryKey = PrimaryKey(id)
}

internal object Locations : Table("location_master") {
    val id = javaUUID("identifier_id").databaseGenerated()
    val majorId = javaUUID("major_category_id")
    val middleId = javaUUID("middle_category_id").nullable()
    val minorId = javaUUID("minor_category_id").nullable()
    val name = varchar("name", 64)
    val identifier = varchar("identifier", 32)
    val createdAt = timestampWithTimeZone("created_at").databaseGenerated()
    val updatedAt = timestampWithTimeZone("updated_at").databaseGenerated()
    override val primaryKey = PrimaryKey(identifier)
}

internal object AnalyticsResults : Table("bbs_analytics_result") {
    val id = javaUUID("id")
    val storeId = javaUUID("bar_id")
    val status = registerColumn("result_status", PostgresEnumColumnType("bbs_analytics_result_status"))
    val executedAt = timestampWithTimeZone("last_executed_at").nullable()
    val createdAt = timestampWithTimeZone("created_at").databaseGenerated()
    override val primaryKey = PrimaryKey(id)
}

private class PostgresEnumColumnType(private val typeName: String) : ColumnType<String>() {
    override fun sqlType(): String = typeName

    override fun valueFromDB(value: Any): String = value.toString()

    override fun notNullValueToDB(value: String): Any = PGobject().apply {
        type = sqlType()
        this.value = value
    }
}

internal object ExcludedAuthors : Table("bbs_excluded_author") {
    val storeId = javaUUID("bar_id")
    val name = varchar("author_name", 32)
}

/** 個別投稿型と返信投稿型の投稿に共通する列。visitPostId は、来店情報を投稿に紐付ける BbsVisits の列。 */
internal sealed class PostTable(name: String, val visitPostId: Column<UUID?>) : Table(name) {
    val postId = javaUUID("bbs_id")
    val internalNo = decimal("bbs_internal_no", 16, 0)
    val title = varchar("title", 126)
    val content = varchar("content", 300)
    val createdAt = timestampWithTimeZone("created_at")
    val postedAt = timestampWithTimeZone("posted_at").nullable()
    val storeId = javaUUID("bar_id")
    val author = varchar("author_name", 32)
    val analysisStatus = registerColumn("analysis_status", PostgresEnumColumnType("bbs_analysis_status")).nullable()
    val authorType = registerColumn("author_type", PostgresEnumColumnType("bbs_author_type"))

    /** どちらの投稿の表にもある列。並び順がそろうため、UNION ALL で合わせて読める。 */
    val commonColumns: List<Column<*>> = columns.toList()

    /** 投稿が返信したイベントの来店日。withEvent で結合した場合だけ読める。イベントがない投稿の表では null になる。 */
    open val eventDate: Expression<*> get() = Op.nullOp<LocalDate>()

    /** 投稿に、返信したイベントを結合する。イベントがない投稿の表では何も結合しない。 */
    open fun withEvent(): ColumnSet = this
}

/** 個別投稿型の掲示板の投稿 */
internal object BbsPosts : PostTable("single_bbs_info", BbsVisits.postId)

/** 返信投稿型の掲示板の投稿 */
internal object ReplyPosts : PostTable("reply_bbs_info", BbsVisits.replyPostId) {
    val parentThreadId = javaUUID("parent_thread_id").nullable()

    override val eventDate: Column<LocalDate> get() = EventThreads.visitDate

    override fun withEvent() = join(EventThreads, JoinType.LEFT, parentThreadId, EventThreads.threadId)
}

/** 返信投稿型の掲示板で、店舗が投稿したイベントのスレッド */
internal object EventThreads : Table("event_thread") {
    val threadId = javaUUID("thread_id")
    val storeId = javaUUID("bar_id")
    val visitDate = date("visit_date")
}

internal object StoreVisitorSummaries : Table("store_visitor_summary") {
    val storeId = javaUUID("bar_id")
    val visitDate = date("visit_date")
    val maleCount = integer("male_count")
    val femaleCount = integer("female_count")
    val unknownGenderCount = integer("unknown_gender_count")
}

internal object AuthorVisitHistories : Table("bbs_author_visit_history") {
    val storeId = javaUUID("bar_id")
    val author = varchar("author_name", 32)
    val page = decimal("page", 4, 0)
    val visitDates = array<LocalDate>("visit_dates", JavaLocalDateColumnType())
    val authorType = registerColumn("author_type", PostgresEnumColumnType("bbs_author_type"))
}

/** 来店履歴に登録して削除した投稿の来店情報 */
internal object ProcessedVisits : Table("bbs_processed_visit") {
    val storeId = javaUUID("bar_id")
    val internalNo = decimal("bbs_internal_no", 16, 0)
    val visitDate = date("visit_date")
    val maleCount = integer("male_count")
    val femaleCount = integer("female_count")
    val unknownGenderCount = integer("unknown_gender_count")
}

internal object BbsVisits : Table("bbs_visit_info") {
    val postId = javaUUID("bbs_id").nullable()
    val replyPostId = javaUUID("reply_bbs_id").nullable()
    val visitDate = date("visit_date")
    val maleCount = integer("male_count")
    val femaleCount = integer("female_count")
    val unknownGenderCount = integer("unknown_gender_count")
}
