package com.example.hapcounter.repository

import com.example.hapcounter.model.AnalysisErrorPost
import com.example.hapcounter.model.BbsAnalyticsStatus
import com.example.hapcounter.model.BbsPost
import com.example.hapcounter.model.BbsVisit
import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.model.HappingBarFields
import com.example.hapcounter.model.StoreVisitSummary
import com.example.hapcounter.model.StoreVisitor
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import org.jetbrains.exposed.v1.core.Coalesce
import org.jetbrains.exposed.v1.core.Expression
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.Op
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.alias
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.between
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.exists
import org.jetbrains.exposed.v1.core.greaterEq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.core.inSubQuery
import org.jetbrains.exposed.v1.core.less
import org.jetbrains.exposed.v1.core.notExists
import org.jetbrains.exposed.v1.core.or
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.core.sum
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

/** 名前を入力していない投稿に、掲示板が付ける投稿者名 */
private val anonymousAuthors = setOf("単独男性", "単独女性")

/** 性別が分からない投稿者の投稿者タイプ */
private const val unknownAuthorType = "OTHER"

/** 来店履歴の1ページに登録する来店日の件数 */
private const val datesPerPage = 10

/** PostgreSQL の1文で使えるパラメーターの上限を超えないよう、一度に指定する件数 */
private const val maxListSize = 10_000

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
        }.single().let(::storeInfo)

    fun update(id: UUID, fields: HappingBarFields): HappingBar? =
        Stores.updateReturning(where = { Stores.id eq id }) {
            it[Stores.name] = fields.name
            fields.identifier?.let { value -> it[Stores.identifier] = value.ifEmpty { null } }
            fields.locationId?.let { value -> it[Stores.locationId] = value }
            fields.hpHomeUrl?.let { value -> it[Stores.hpHomeUrl] = value.ifEmpty { null } }
            fields.hpBbsUrl?.let { value -> it[Stores.hpBbsUrl] = value.ifEmpty { null } }
            fields.bbsAnalysisEnabled?.let { value -> it[Stores.bbsAnalysisEnabled] = value }
        }.singleOrNull()?.let(::storeInfo)

    fun excludedAuthors(id: UUID) = ExcludedAuthors.select(ExcludedAuthors.name)
        .where { ExcludedAuthors.storeId eq id }.orderBy(ExcludedAuthors.name).map { it[ExcludedAuthors.name] }

    /** 投稿日時が不明な投稿は、取得した日時で並べ替えと絞り込みをする。 */
    private val postTime = Coalesce(BbsPosts.postedAt, BbsPosts.createdAt)

    private fun postedOn(date: LocalDate): Op<Boolean> {
        // 深夜の投稿は前日の営業分として扱うため、投稿日付は5:00に切り替わる。
        val start = date.atTime(5, 0).atZone(ZoneId.of("Asia/Tokyo")).toOffsetDateTime()
        return (postTime greaterEq start) and (postTime less start.plusDays(1))
    }

    fun postsByPostedDate(id: UUID, date: LocalDate): List<BbsPost> = posts(
        id,
        postedOn(date),
        postTime to SortOrder.DESC,
        BbsPosts.internalNo to SortOrder.DESC,
    )

    fun analysisErrorPosts(date: LocalDate): List<AnalysisErrorPost> =
        BbsPosts.join(Stores, JoinType.INNER, BbsPosts.storeId, Stores.id)
            .select(BbsPosts.columns + listOf(Stores.name, Stores.locationId))
            .where { (BbsPosts.analysisStatus eq "ERROR") and postedOn(date) }
            .orderBy(postTime to SortOrder.DESC, Stores.name to SortOrder.ASC, BbsPosts.internalNo to SortOrder.DESC)
            .map {
                AnalysisErrorPost(
                    id = it[BbsPosts.postId],
                    storeId = it[BbsPosts.storeId],
                    storeName = it[Stores.name],
                    storeLocationId = it[Stores.locationId],
                    internalNo = it[BbsPosts.internalNo].toPlainString(),
                    authorName = it[BbsPosts.author],
                    authorType = it[BbsPosts.authorType],
                    title = it[BbsPosts.title],
                    content = it[BbsPosts.content],
                    createdAt = it[BbsPosts.createdAt],
                    postedAt = it[BbsPosts.postedAt],
                )
            }

    fun postsByVisitDate(id: UUID, date: LocalDate): List<BbsPost> = posts(
        id,
        BbsPosts.postId inSubQuery BbsVisits.select(BbsVisits.postId).where { BbsVisits.visitDate eq date },
        BbsPosts.internalNo to SortOrder.DESC,
    )

    /** 保存中の投稿の来店情報と、来店履歴に登録して削除した投稿の来店情報を合わせたもの。 */
    private class AllVisits {
        private val visits = BbsVisits.join(BbsPosts, JoinType.INNER, BbsVisits.postId, BbsPosts.postId)
            .select(
                BbsPosts.storeId, BbsVisits.visitDate,
                BbsVisits.maleCount, BbsVisits.femaleCount, BbsVisits.unknownGenderCount,
            )
            .unionAll(
                with(ProcessedVisits) { select(storeId, visitDate, maleCount, femaleCount, unknownGenderCount) },
            )
            .alias("visits")
        val storeId = visits[BbsPosts.storeId]
        val visitDate = visits[BbsVisits.visitDate]
        val maleTotal = visits[BbsVisits.maleCount].sum()
        val femaleTotal = visits[BbsVisits.femaleCount].sum()
        val unknownGenderTotal = visits[BbsVisits.unknownGenderCount].sum()

        /** 条件に合う来店人数を、店舗と来店日ごとに合計する。来店情報がない店舗と日付は含めない。 */
        fun totals(condition: Op<Boolean>) =
            visits.select(storeId, visitDate, maleTotal, femaleTotal, unknownGenderTotal)
                .where { condition }
                .groupBy(storeId, visitDate)
    }

    /** 対象の来店情報がなければ null を返す。 */
    fun visitSummary(id: UUID, date: LocalDate): BbsVisit? = with(AllVisits()) {
        totals((visitDate eq date) and (storeId eq id)).singleOrNull()?.let {
            BbsVisit(date, it[maleTotal] ?: 0, it[femaleTotal] ?: 0, it[unknownGenderTotal] ?: 0)
        }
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
     * 全店舗の来店人数を、開始日から終了日まで店舗と来店日ごとに合計し、来店者集計テーブルに登録し直す。
     * 投稿の削除や来店日の変更で来店情報がなくなった日を残さないよう、期間内の集計を消してから登録する。
     * 来店履歴に登録して削除した投稿の人数は、処理済みの来店情報から数える。
     */
    fun aggregateVisits(from: LocalDate, to: LocalDate) {
        val visits = AllVisits()
        with(StoreVisitorSummaries) {
            deleteWhere { visitDate.between(from, to) }
            // 同時に実行された場合は、先に登録された集計を残す。
            insertIgnore(
                visits.totals(visits.visitDate.between(from, to)),
                listOf(storeId, visitDate, maleCount, femaleCount, unknownGenderCount),
            )
        }
    }

    /** 同時に集計しても来店日を取りこぼさないよう、トランザクションが終わるまで来店履歴の更新を1つずつにする。 */
    fun lockVisitHistories() {
        TransactionManager.current()
            .exec("LOCK TABLE ${AuthorVisitHistories.tableName} IN SHARE ROW EXCLUSIVE MODE")
    }

    /**
     * 来店日がすべて today より前の投稿を、投稿者ごとの来店履歴に登録し、投稿を削除する。
     * 名前を入力していない投稿は誰の来店か分からないため、来店履歴には登録しない。
     */
    fun moveVisitsToHistories(today: LocalDate) {
        fun visitsOf(condition: Op<Boolean>) =
            BbsVisits.select(BbsVisits.postId).where { (BbsVisits.postId eq BbsPosts.postId) and condition }

        // 集計中に管理画面で保存された来店情報を失わないよう、投稿をロックしてから来店情報を読む。
        val lockedIds = BbsPosts.select(BbsPosts.postId)
            .where {
                exists(visitsOf(BbsVisits.visitDate less today)) and
                    notExists(visitsOf(BbsVisits.visitDate greaterEq today))
            }
            .forUpdate()
            .map { it[BbsPosts.postId] }
        val posts = lockedIds.chunked(maxListSize).flatMap { ids ->
            BbsPosts.join(BbsVisits, JoinType.INNER, BbsPosts.postId, BbsVisits.postId)
                .select(
                    listOf(BbsPosts.postId, BbsPosts.storeId, BbsPosts.internalNo, BbsPosts.author, BbsPosts.authorType) +
                        BbsVisits.columns,
                )
                .where { BbsPosts.postId inList ids }
                .toList()
        }.groupBy { it[BbsPosts.postId] }.filterValues { rows -> rows.all { it[BbsVisits.visitDate] < today } }
        if (posts.isEmpty()) return

        val rows = posts.values.flatten()
        saveHistories(
            rows.groupBy { it[BbsPosts.storeId] to it[BbsPosts.author].trim() }
                .filterKeys { (_, name) -> name.isNotEmpty() && name !in anonymousAuthors },
        )
        ProcessedVisits.batchInsert(rows, shouldReturnGeneratedValues = false) { row ->
            this[ProcessedVisits.storeId] = row[BbsPosts.storeId]
            this[ProcessedVisits.internalNo] = row[BbsPosts.internalNo]
            this[ProcessedVisits.visitDate] = row[BbsVisits.visitDate]
            this[ProcessedVisits.maleCount] = row[BbsVisits.maleCount]
            this[ProcessedVisits.femaleCount] = row[BbsVisits.femaleCount]
            this[ProcessedVisits.unknownGenderCount] = row[BbsVisits.unknownGenderCount]
        }
        posts.keys.chunked(maxListSize).forEach { ids -> BbsPosts.deleteWhere { postId inList ids } }
    }

    private data class HistoryPage(val number: Int, val visitDates: List<LocalDate>, val authorType: String)

    /**
     * 店舗と投稿者ごとの来店日を、最後のページに追記する。10件を超える分は次のページに登録する。
     * 性別は、分かっている中で最後に来店した投稿の値を全ページにそろえて登録する。
     */
    private fun saveHistories(visits: Map<Pair<UUID, String>, List<ResultRow>>) = with(AuthorVisitHistories) {
        val storeIds = visits.keys.map { (id) -> id }.distinct()
        val saved = selectAll().where { storeId inList storeIds }.orderBy(page)
            .groupBy({ it[storeId] to it[author] }, { HistoryPage(it[page].toInt(), it[visitDates], it[authorType]) })
        val pages = visits.flatMap { (key, rows) ->
            val savedPages = saved[key].orEmpty()
            // どのページにある来店日も、重ねて登録しない。
            val added = rows.map { it[BbsVisits.visitDate] }.distinct().sorted() -
                savedPages.flatMap { it.visitDates }.toSet()
            val last = savedPages.lastOrNull() ?: HistoryPage(1, emptyList(), unknownAuthorType)
            val latestType = rows.filter { it[BbsPosts.authorType] != unknownAuthorType }
                .maxWithOrNull(compareBy({ it[BbsVisits.visitDate] }, { it[BbsPosts.internalNo] }))
                ?.get(BbsPosts.authorType) ?: last.authorType
            val lastPages = (last.visitDates + added).chunked(datesPerPage)
                .mapIndexed { index, dates -> HistoryPage(last.number + index, dates, latestType) }
            (savedPages.dropLast(1).map { it.copy(authorType = latestType) } + lastPages - savedPages.toSet())
                .map { key to it }
        }
        batchUpsert(pages, storeId, author, page, shouldReturnGeneratedValues = false) { (key, saved) ->
            this[storeId] = key.first
            this[author] = key.second
            this[page] = saved.number.toBigDecimal()
            this[visitDates] = saved.visitDates
            this[authorType] = saved.authorType
        }
    }

    /** 来店履歴テーブルに保存された来店者を、最後に来店した日が新しい順に返す。複数ページの来店日は1人分にまとめる。 */
    fun visitors(id: UUID): List<StoreVisitor> = with(AuthorVisitHistories) {
        select(author, authorType, visitDates)
            .where { storeId eq id }
            .orderBy(author to SortOrder.ASC, page to SortOrder.ASC)
            .groupBy { it[author] }
            .map { (name, pages) ->
                val dates = pages.flatMap { it[visitDates] }.distinct().sortedDescending()
                StoreVisitor(name, pages.last()[authorType], dates)
            }
            .sortedByDescending { it.visitDates.firstOrNull() ?: LocalDate.MIN }
    }

    private fun posts(
        id: UUID,
        condition: Op<Boolean>,
        vararg order: Pair<Expression<*>, SortOrder>,
    ): List<BbsPost> =
        BbsPosts.join(BbsVisits, JoinType.LEFT, BbsPosts.postId, BbsVisits.postId)
            .select(BbsPosts.columns + BbsVisits.columns)
            .where { (BbsPosts.storeId eq id) and condition }
            .orderBy(*order, BbsVisits.visitDate to SortOrder.DESC)
            .groupBy { it[BbsPosts.postId] }
            .map { (postId, rows) ->
                val post = rows.first()
                BbsPost(
                    id = postId,
                    internalNo = post[BbsPosts.internalNo].toPlainString(),
                    authorName = post[BbsPosts.author],
                    authorType = post[BbsPosts.authorType],
                    title = post[BbsPosts.title],
                    content = post[BbsPosts.content],
                    createdAt = post[BbsPosts.createdAt],
                    postedAt = post[BbsPosts.postedAt],
                    analysisStatus = post[BbsPosts.analysisStatus],
                    // 来店情報がない投稿は、結合した列がすべて null の1行になる。
                    visits = rows.filter { it.getOrNull(BbsVisits.postId) != null }.map(::visit),
                )
            }

    private fun visit(row: ResultRow) = BbsVisit(
        row[BbsVisits.visitDate],
        row[BbsVisits.maleCount],
        row[BbsVisits.femaleCount],
        row[BbsVisits.unknownGenderCount],
    )

    fun saveVisit(id: UUID, postId: UUID, visit: BbsVisit): Boolean {
        val updated = BbsPosts.update({ (BbsPosts.storeId eq id) and (BbsPosts.postId eq postId) }) {
            it[analysisStatus] = "MANUAL"
        }
        if (updated == 0) return false
        // 投稿の行ロックを取得した後で、同日を優先し、なければ最新の来店日を選ぶ。
        with(BbsVisits) {
            val targetDate = select(visitDate)
                .where { BbsVisits.postId eq postId }
                .orderBy((visitDate eq visit.visitDate) to SortOrder.DESC, visitDate to SortOrder.DESC)
                .limit(1).singleOrNull()?.get(visitDate)
            if (targetDate == null) {
                insert {
                    it[BbsVisits.postId] = postId
                    it.setVisit(visit)
                }
            } else {
                update({ (BbsVisits.postId eq postId) and (visitDate eq targetDate) }) { it.setVisit(visit) }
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

    fun deletePost(id: UUID, postId: UUID): Boolean = BbsPosts.deleteWhere {
        (BbsPosts.storeId eq id) and (BbsPosts.postId eq postId)
    } != 0

    fun postAuthors(id: UUID) = BbsPosts.select(BbsPosts.author).withDistinct()
        .where { BbsPosts.storeId eq id }.orderBy(BbsPosts.author).map { it[BbsPosts.author] }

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
        createdAt = row[Stores.createdAt],
        updatedAt = row[Stores.updatedAt],
    )
}
