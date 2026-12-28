package com.example.hapcounter.repository

import com.example.hapcounter.model.AnalysisErrorPost
import com.example.hapcounter.model.BbsAnalyticsStatus
import com.example.hapcounter.model.BbsPost
import com.example.hapcounter.model.BbsVisit
import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.model.HappingBarFields
import com.example.hapcounter.model.StoreVisitSummary
import com.example.hapcounter.model.StoreVisitor
import com.example.hapcounter.model.businessDayStart
import org.jetbrains.exposed.v1.core.Coalesce
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.Op
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.alias
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.between
import org.jetbrains.exposed.v1.core.booleanLiteral
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.exists
import org.jetbrains.exposed.v1.core.greaterEq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.core.less
import org.jetbrains.exposed.v1.core.notExists
import org.jetbrains.exposed.v1.core.or
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.core.sum
import org.jetbrains.exposed.v1.jdbc.Query
import org.jetbrains.exposed.v1.jdbc.batchInsert
import org.jetbrains.exposed.v1.jdbc.batchUpsert
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.insertIgnore
import org.jetbrains.exposed.v1.jdbc.insertReturning
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.transactions.TransactionManager
import org.jetbrains.exposed.v1.jdbc.unionAll
import org.jetbrains.exposed.v1.jdbc.update
import org.jetbrains.exposed.v1.jdbc.updateReturning
import org.springframework.stereotype.Repository
import java.time.LocalDate
import java.util.UUID

/** 名前を入力していない投稿に、掲示板が付ける投稿者名 */
private val anonymousAuthors = setOf("単独男性", "単独女性")

/** 来店履歴の1ページに登録する来店日の件数 */
private const val DATES_PER_PAGE = 10

/** PostgreSQL の1文で使えるパラメーターの上限を超えないよう、一度に指定する件数 */
private const val MAX_LIST_SIZE = 10_000

@Repository
internal class HappingBarRepository {
    fun list(): List<HappingBar> {
        val latest = AnalyticsResults
            .select(AnalyticsResults.status, AnalyticsResults.executedAt)
            .where { AnalyticsResults.storeId eq Stores.id }
            .orderBy(
                AnalyticsResults.executedAt to SortOrder.DESC_NULLS_LAST,
                AnalyticsResults.createdAt to SortOrder.DESC,
                AnalyticsResults.id to SortOrder.DESC,
            )
            .limit(1)
            .alias("latest")
        val status = latest[AnalyticsResults.status]
        val executedAt = latest[AnalyticsResults.executedAt]
        // 来店履歴に登録して削除した投稿も、BBS解析を続きから始める目印になる。
        val hasPosts = exists(BbsPosts.select(BbsPosts.postId).where { BbsPosts.storeId eq Stores.id }) or
            exists(ReplyPosts.select(ReplyPosts.storeId).where { ReplyPosts.storeId eq Stores.id }) or
            exists(ProcessedVisits.select(ProcessedVisits.storeId).where { ProcessedVisits.storeId eq Stores.id })
        return Stores.join(latest, JoinType.LEFT, lateral = true, additionalConstraint = { Op.TRUE })
            .select(Stores.columns + listOf(status, executedAt, hasPosts))
            .orderBy(Stores.name to SortOrder.ASC, Stores.id to SortOrder.ASC)
            .map { row ->
                val analyticsStatus = row.getOrNull(status) ?: "PENDING"
                storeInfo(row).copy(
                    bbsAnalyticsStatus = BbsAnalyticsStatus.valueOf(analyticsStatus),
                    bbsAnalyticsLastExecutedAt = row.getOrNull(executedAt),
                    hasBbsPosts = row[hasPosts],
                )
            }
    }

    fun insert(fields: HappingBarFields): HappingBar =
        Stores.insertReturning {
            it[Stores.id] = UUID.randomUUID()
            it[Stores.name] = fields.name
            it[Stores.identifier] = fields.identifier
            it[Stores.locationId] = fields.locationId
            it[Stores.hpHomeUrl] = fields.hpHomeUrl?.ifEmpty { null }
            it[Stores.hpBbsUrl] = fields.hpBbsUrl?.ifEmpty { null }
            it[Stores.bbsAnalysisEnabled] = fields.bbsAnalysisEnabled ?: false
            it[Stores.postType] = fields.postType ?: "INDIVIDUAL"
        }.single().let(::storeInfo)

    fun update(id: UUID, fields: HappingBarFields): HappingBar? =
        Stores.updateReturning(where = { Stores.id eq id }) {
            it[Stores.name] = fields.name
            fields.identifier?.let { value -> it[Stores.identifier] = value.ifEmpty { null } }
            fields.locationId?.let { value -> it[Stores.locationId] = value }
            fields.hpHomeUrl?.let { value -> it[Stores.hpHomeUrl] = value.ifEmpty { null } }
            fields.hpBbsUrl?.let { value -> it[Stores.hpBbsUrl] = value.ifEmpty { null } }
            fields.bbsAnalysisEnabled?.let { value -> it[Stores.bbsAnalysisEnabled] = value }
            fields.postType?.let { value -> it[Stores.postType] = value }
        }.singleOrNull()?.let(::storeInfo)

    /** 除外投稿者名と、店舗の投稿の投稿者名を、それぞれ名前順に返す。 */
    fun authorOptions(id: UUID): Pair<List<String>, List<String>> {
        val excluded = booleanLiteral(true).alias("excluded")
        val authors = ExcludedAuthors.select(ExcludedAuthors.name, excluded).where { ExcludedAuthors.storeId eq id }
            .unionAll(
                BbsPosts.select(BbsPosts.author, booleanLiteral(false).alias("excluded")).withDistinct()
                    .where { BbsPosts.storeId eq id },
            )
            .alias("authors")
        val name = authors[ExcludedAuthors.name]
        val isExcluded = authors[excluded]
        val (excludedRows, postRows) = authors.select(name, isExcluded).orderBy(name).partition { it[isExcluded] }
        return excludedRows.map { it[name] } to postRows.map { it[name] }
    }

    private val postTables = listOf(BbsPosts, ReplyPosts)

    /**
     * 個別投稿型と返信投稿型の投稿を、1回の問い合わせで合わせて読む。
     * 結果の列は先頭の問い合わせの列で読むため、どちらの投稿も ReplyPosts と EventThreads の列で読める。
     */
    private fun allPosts(query: (PostTable) -> Query) = query(ReplyPosts).unionAll(query(BbsPosts))

    /** 投稿日時が不明な投稿は、取得した日時で並べ替えと絞り込みをする。 */
    private fun postTime(table: PostTable) = Coalesce(table.postedAt, table.createdAt)

    private fun postedOn(table: PostTable, date: LocalDate): Op<Boolean> {
        val start = businessDayStart(date)
        return (postTime(table) greaterEq start) and (postTime(table) less start.plusDays(1))
    }

    fun postsByPostedDate(id: UUID, date: LocalDate): List<BbsPost> =
        posts(id) { postedOn(it, date) }.sortedWith(
            compareByDescending<BbsPost> { (it.postedAt ?: it.createdAt).toInstant() }
                .thenByDescending { it.internalNo.toBigDecimal() },
        )

    fun analysisErrorPosts(date: LocalDate): List<AnalysisErrorPost> =
        allPosts { table ->
            table.withEvent().join(Stores, JoinType.INNER, table.storeId, Stores.id)
                .select(table.commonColumns + listOf(Stores.name, Stores.locationId, table.eventDate))
                .where { (table.analysisStatus eq "ERROR") and postedOn(table, date) }
        }.map {
            AnalysisErrorPost(
                id = it[ReplyPosts.postId],
                storeId = it[ReplyPosts.storeId],
                storeName = it[Stores.name],
                storeLocationId = it[Stores.locationId],
                internalNo = it[ReplyPosts.internalNo].toPlainString(),
                authorName = it[ReplyPosts.author],
                authorType = it[ReplyPosts.authorType],
                title = it[ReplyPosts.title],
                content = it[ReplyPosts.content],
                createdAt = it[ReplyPosts.createdAt],
                postedAt = it[ReplyPosts.postedAt],
                eventDate = it.getOrNull(EventThreads.visitDate),
            )
        }.sortedWith(
            compareByDescending<AnalysisErrorPost> { (it.postedAt ?: it.createdAt).toInstant() }
                .thenBy { it.storeName }
                .thenByDescending { it.internalNo.toBigDecimal() },
        )

    fun postsByVisitDate(id: UUID, date: LocalDate): List<BbsPost> =
        posts(id) { table ->
            exists(
                BbsVisits.select(BbsVisits.visitDate)
                    .where { (table.visitPostId eq table.postId) and (BbsVisits.visitDate eq date) },
            )
        }.sortedByDescending { it.internalNo.toBigDecimal() }

    /** 保存中の投稿の来店情報と、来店履歴に登録して削除した投稿の来店情報を合わせたもの。 */
    private class AllVisits {
        private val visits = savedVisits(BbsPosts)
            .unionAll(savedVisits(ReplyPosts))
            .unionAll(
                with(ProcessedVisits) { select(storeId, visitDate, maleCount, femaleCount, unknownGenderCount) },
            )
            .alias("visits")
        val storeId = visits[BbsPosts.storeId]
        val visitDate = visits[BbsVisits.visitDate]
        val maleTotal = visits[BbsVisits.maleCount].sum()
        val femaleTotal = visits[BbsVisits.femaleCount].sum()
        val unknownGenderTotal = visits[BbsVisits.unknownGenderCount].sum()

        private fun savedVisits(table: PostTable) =
            BbsVisits.join(table, JoinType.INNER, table.visitPostId, table.postId).select(
                table.storeId,
                BbsVisits.visitDate,
                BbsVisits.maleCount,
                BbsVisits.femaleCount,
                BbsVisits.unknownGenderCount,
            )

        /** 条件に合う来店人数を、店舗と来店日ごとに合計する。来店情報がない店舗と日付は含めない。 */
        fun totals(condition: Op<Boolean>) =
            visits.select(storeId, visitDate, maleTotal, femaleTotal, unknownGenderTotal)
                .where { condition }
                .groupBy(storeId, visitDate)

        fun visit(row: ResultRow) = BbsVisit(
            row[visitDate],
            row[maleTotal] ?: 0,
            row[femaleTotal] ?: 0,
            row[unknownGenderTotal] ?: 0,
        )
    }

    /** 対象の来店情報がなければ null を返す。 */
    fun visitSummary(id: UUID, date: LocalDate): BbsVisit? = with(AllVisits()) {
        totals((visitDate eq date) and (storeId eq id)).singleOrNull()?.let(::visit)
    }

    /** 来店者集計テーブルへの集計を待たず、来店日の人数を全店舗分まとめて数える。来店情報がない店舗は含めない。 */
    fun liveVisits(date: LocalDate): List<StoreVisitSummary> = with(AllVisits()) {
        totals(visitDate eq date).map { StoreVisitSummary(it[storeId], visit(it)) }
    }

    /** 来店者集計テーブルに保存された全店舗の来店人数を、開始日から終了日まで返す。集計がない店舗と日付は含めない。 */
    fun visitSummaries(from: LocalDate, to: LocalDate): List<StoreVisitSummary> = with(StoreVisitorSummaries) {
        selectAll()
            .where { visitDate.between(from, to) }
            .orderBy(visitDate to SortOrder.ASC, storeId to SortOrder.ASC)
            .map {
                StoreVisitSummary(
                    it[storeId],
                    BbsVisit(it[visitDate], it[maleCount], it[femaleCount], it[unknownGenderCount]),
                )
            }
    }

    /**
     * 指定した店舗の来店人数を、開始日から終了日まで店舗と来店日ごとに合計し、来店者集計テーブルに登録し直す。
     * 投稿の削除や来店日の変更で来店情報がなくなった日を残さないよう、期間内の集計を消してから登録する。
     * 来店履歴に登録して削除した投稿の人数は、処理済みの来店情報から数える。
     */
    fun aggregateVisits(from: LocalDate, to: LocalDate, storeIds: List<UUID>) {
        val visits = AllVisits()
        with(StoreVisitorSummaries) {
            deleteWhere { visitDate.between(from, to) and (storeId inList storeIds) }
            // 同時に実行された場合は、先に登録された集計を残す。
            insertIgnore(
                visits.totals(visits.visitDate.between(from, to) and (visits.storeId inList storeIds)),
                listOf(storeId, visitDate, maleCount, femaleCount, unknownGenderCount),
            )
        }
    }

    /** 同時に集計しても来店日を取りこぼさないよう、トランザクションが終わるまで来店履歴の更新を1つずつにする。 */
    fun lockVisitHistories() {
        TransactionManager.current()
            .exec("LOCK TABLE ${AuthorVisitHistories.tableName} IN SHARE ROW EXCLUSIVE MODE")
    }

    /** 集計と同時にBBS解析が動き、処理済みの投稿が再び登録されていた場合は、二重に数えないよう削除する。 */
    fun deleteProcessedPosts(storeIds: List<UUID>) {
        postTables.forEach { table ->
            table.deleteWhere {
                (table.storeId inList storeIds) and exists(
                    ProcessedVisits.select(ProcessedVisits.storeId).where {
                        (ProcessedVisits.storeId eq table.storeId) and (ProcessedVisits.internalNo eq table.internalNo)
                    },
                )
            }
        }
    }

    /**
     * 指定した店舗の、来店日がすべて today より前の投稿を、投稿者ごとの来店履歴に登録し、投稿を削除する。
     * 名前を入力していない投稿は誰の来店か分からないため、来店履歴には登録しない。
     */
    fun moveVisitsToHistories(today: LocalDate, storeIds: List<UUID>) =
        postTables.forEach { moveVisitsToHistories(it, today, storeIds) }

    private fun moveVisitsToHistories(table: PostTable, today: LocalDate, storeIds: List<UUID>) {
        fun visitsOf(condition: Op<Boolean>) =
            BbsVisits.select(table.visitPostId).where { (table.visitPostId eq table.postId) and condition }

        // 集計中に管理画面で保存された来店情報を失わないよう、投稿をロックしてから来店情報を読む。
        val lockedIds = table.select(table.postId)
            .where {
                (table.storeId inList storeIds) and
                    exists(visitsOf(BbsVisits.visitDate less today)) and
                    notExists(visitsOf(BbsVisits.visitDate greaterEq today))
            }
            .forUpdate()
            .map { it[table.postId] }
        val posts = lockedIds.chunked(MAX_LIST_SIZE).flatMap { ids ->
            table.join(BbsVisits, JoinType.INNER, table.postId, table.visitPostId)
                .select(
                    listOf(table.postId, table.storeId, table.internalNo, table.author, table.authorType) +
                        BbsVisits.columns,
                )
                .where { table.postId inList ids }
                .toList()
        }.groupBy { it[table.postId] }.filterValues { rows -> rows.all { it[BbsVisits.visitDate] < today } }
        if (posts.isEmpty()) return

        val rows = posts.values.flatten()
        saveHistories(
            rows.groupBy(
                { HistoryAuthor(it[table.storeId], it[table.author].trim(), it[table.authorType]) },
                { it[BbsVisits.visitDate] },
            ).filterKeys { it.name.isNotEmpty() && it.name !in anonymousAuthors },
        )
        ProcessedVisits.batchInsert(rows, shouldReturnGeneratedValues = false) { row ->
            this[ProcessedVisits.storeId] = row[table.storeId]
            this[ProcessedVisits.internalNo] = row[table.internalNo]
            this[ProcessedVisits.visitDate] = row[BbsVisits.visitDate]
            this[ProcessedVisits.maleCount] = row[BbsVisits.maleCount]
            this[ProcessedVisits.femaleCount] = row[BbsVisits.femaleCount]
            this[ProcessedVisits.unknownGenderCount] = row[BbsVisits.unknownGenderCount]
        }
        posts.keys.chunked(MAX_LIST_SIZE).forEach { ids -> table.deleteWhere { table.postId inList ids } }
    }

    /**
     * 指定した店舗の、来店日が today より前のイベントスレッドを削除する。
     * 要確認などで返信が残っているスレッドは、その返信の来店日が分からなくならないよう残す。
     */
    fun deletePastEventThreads(today: LocalDate, storeIds: List<UUID>) {
        // BBS解析が返信を登録している間は待ち、登録された返信を確認してから削除できるよう、先にロックする。
        val pastIds = EventThreads.select(EventThreads.threadId)
            .where { (EventThreads.storeId inList storeIds) and (EventThreads.visitDate less today) }
            .forUpdate()
            .map { it[EventThreads.threadId] }
        pastIds.chunked(MAX_LIST_SIZE).forEach { ids ->
            EventThreads.deleteWhere {
                (threadId inList ids) and notExists(
                    ReplyPosts.select(ReplyPosts.postId).where { ReplyPosts.parentThreadId eq threadId },
                )
            }
        }
    }

    /** 来店履歴で同じ人とみなす単位。投稿者名が同じでも、性別が違えば別の人とする。 */
    private data class HistoryAuthor(val storeId: UUID, val name: String, val type: String)

    /** 投稿者ごとの来店日を、最後のページに追記する。10件を超える分は次のページに登録する。 */
    private fun saveHistories(visits: Map<HistoryAuthor, List<LocalDate>>) = with(AuthorVisitHistories) {
        val storeIds = visits.keys.map { it.storeId }.distinct()
        val saved = selectAll().where { storeId inList storeIds }.orderBy(page)
            .groupBy(
                { HistoryAuthor(it[storeId], it[author], it[authorType]) },
                { it[page].toInt() to it[visitDates] },
            )
        val pages = visits.flatMap { (key, dates) ->
            val savedPages = saved[key].orEmpty()
            // どのページにある来店日も、重ねて登録しない。
            val added = dates.distinct().sorted() - savedPages.flatMap { (_, saved) -> saved }.toSet()
            val (lastPage, lastDates) = savedPages.lastOrNull() ?: (1 to emptyList())
            if (added.isEmpty()) {
                emptyList()
            } else {
                (lastDates + added).chunked(DATES_PER_PAGE).mapIndexed { index, chunk ->
                    Triple(key, lastPage + index, chunk)
                }.filter { (_, _, chunk) -> chunk != lastDates }
            }
        }
        batchUpsert(
            pages,
            storeId,
            author,
            authorType,
            page,
            shouldReturnGeneratedValues = false,
        ) { (key, number, dates) ->
            this[storeId] = key.storeId
            this[author] = key.name
            this[authorType] = key.type
            this[page] = number.toBigDecimal()
            this[visitDates] = dates
        }
    }

    /**
     * 来店履歴テーブルに保存された来店者を、最後に来店した日が新しい順に返す。
     * 複数ページの来店日は1人分にまとめ、性別が違えば別の人とする。
     */
    fun visitors(id: UUID): List<StoreVisitor> = with(AuthorVisitHistories) {
        select(author, authorType, visitDates)
            .where { storeId eq id }
            .orderBy(author to SortOrder.ASC, authorType to SortOrder.ASC)
            .groupBy({ it[author] to it[authorType] }, { it[visitDates] })
            .map { (visitor, pages) ->
                val (name, type) = visitor
                StoreVisitor(name, type, pages.flatten().distinct().sortedDescending())
            }
            .sortedByDescending { it.visitDates.firstOrNull() ?: LocalDate.MIN }
    }

    /** 個別投稿型と返信投稿型の両方から、条件に合う店舗の投稿を返す。並び順は呼び出し側で決める。 */
    private fun posts(id: UUID, condition: (PostTable) -> Op<Boolean>): List<BbsPost> =
        allPosts { table ->
            table.withEvent().join(BbsVisits, JoinType.LEFT, table.postId, table.visitPostId)
                .select(table.commonColumns + visitColumns + table.eventDate)
                .where { (table.storeId eq id) and condition(table) }
        }.groupBy { it[ReplyPosts.postId] }.map { (postId, rows) ->
            val post = rows.first()
            BbsPost(
                id = postId,
                internalNo = post[ReplyPosts.internalNo].toPlainString(),
                authorName = post[ReplyPosts.author],
                authorType = post[ReplyPosts.authorType],
                title = post[ReplyPosts.title],
                content = post[ReplyPosts.content],
                createdAt = post[ReplyPosts.createdAt],
                postedAt = post[ReplyPosts.postedAt],
                analysisStatus = post[ReplyPosts.analysisStatus],
                // 来店情報がない投稿は、結合した列がすべて null の1行になる。
                visits = rows.filter { it.getOrNull(BbsVisits.visitDate) != null }.map(::visit)
                    .sortedByDescending { it.visitDate },
                eventDate = post.getOrNull(EventThreads.visitDate),
            )
        }

    private val visitColumns =
        with(BbsVisits) { listOf(visitDate, maleCount, femaleCount, unknownGenderCount) }

    private fun visit(row: ResultRow) = BbsVisit(
        row[BbsVisits.visitDate],
        row[BbsVisits.maleCount],
        row[BbsVisits.femaleCount],
        row[BbsVisits.unknownGenderCount],
    )

    fun saveVisit(id: UUID, postId: UUID, visit: BbsVisit): Boolean {
        val table = postTables.firstOrNull { table ->
            table.update({ (table.storeId eq id) and (table.postId eq postId) }) {
                it[table.analysisStatus] = "MANUAL"
            } != 0
        } ?: return false
        // 投稿の行ロックを取得した後で、同日を優先し、なければ最新の来店日を選ぶ。
        with(BbsVisits) {
            val targetDate = select(visitDate)
                .where { table.visitPostId eq postId }
                .orderBy((visitDate eq visit.visitDate) to SortOrder.DESC, visitDate to SortOrder.DESC)
                .limit(1).singleOrNull()?.get(visitDate)
            if (targetDate == null) {
                insert {
                    it[table.visitPostId] = postId
                    it.setVisit(visit)
                }
            } else {
                update({ (table.visitPostId eq postId) and (visitDate eq targetDate) }) { it.setVisit(visit) }
            }
        }
        return true
    }

    private fun UpdateBuilder<*>.setVisit(visit: BbsVisit) {
        this[BbsVisits.visitDate] = visit.visitDate
        this[BbsVisits.maleCount] = visit.maleCount
        this[BbsVisits.femaleCount] = visit.femaleCount
        this[BbsVisits.unknownGenderCount] = visit.unknownGenderCount
    }

    fun deletePost(id: UUID, postId: UUID): Boolean = postTables.any { table ->
        table.deleteWhere { (table.storeId eq id) and (table.postId eq postId) } != 0
    }

    fun updateExcludedAuthors(id: UUID, added: Set<String>, removed: Set<String>) {
        if (added.isNotEmpty()) {
            ExcludedAuthors.batchInsert(added, ignore = true, shouldReturnGeneratedValues = false) { author ->
                this[ExcludedAuthors.storeId] = id
                this[ExcludedAuthors.name] = author
            }
        }
        if (removed.isNotEmpty()) {
            ExcludedAuthors.deleteWhere { (storeId eq id) and (name inList removed) }
        }
    }

    fun exists(id: UUID): Boolean = !Stores.select(Stores.id).where { Stores.id eq id }.empty()

    fun delete(id: UUID): Boolean = Stores.deleteWhere { Stores.id eq id } != 0

    private fun storeInfo(row: ResultRow): HappingBar = HappingBar(
        id = row[Stores.id],
        name = row[Stores.name],
        identifier = row[Stores.identifier],
        locationId = row[Stores.locationId],
        hpHomeUrl = row[Stores.hpHomeUrl],
        hpBbsUrl = row[Stores.hpBbsUrl],
        bbsAnalysisEnabled = row[Stores.bbsAnalysisEnabled],
        postType = row[Stores.postType],
        createdAt = row[Stores.createdAt],
        updatedAt = row[Stores.updatedAt],
    )
}
