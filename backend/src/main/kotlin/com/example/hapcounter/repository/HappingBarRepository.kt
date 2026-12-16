package com.example.hapcounter.repository

import com.example.hapcounter.model.BbsAnalyticsStatus
import com.example.hapcounter.model.BbsPost
import com.example.hapcounter.model.BbsVisit
import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.model.HappingBarFields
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
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.exists
import org.jetbrains.exposed.v1.core.greaterEq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.core.inSubQuery
import org.jetbrains.exposed.v1.core.less
import org.jetbrains.exposed.v1.core.statements.UpdateBuilder
import org.jetbrains.exposed.v1.core.sum
import org.jetbrains.exposed.v1.jdbc.batchInsert
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.insertReturning
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import org.jetbrains.exposed.v1.jdbc.updateReturning
import org.springframework.stereotype.Repository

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
        val hasPosts = exists(BbsPosts.select(BbsPosts.postId).where { BbsPosts.storeId eq Stores.id })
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
        }.single().let(::storeInfo)

    fun update(id: UUID, fields: HappingBarFields): HappingBar? =
        Stores.updateReturning(where = { Stores.id eq id }) {
            it[Stores.name] = fields.name
            fields.identifier?.let { value -> it[Stores.identifier] = value.ifEmpty { null } }
            fields.locationId?.let { value -> it[Stores.locationId] = value }
            fields.hpHomeUrl?.let { value -> it[Stores.hpHomeUrl] = value.ifEmpty { null } }
            fields.hpBbsUrl?.let { value -> it[Stores.hpBbsUrl] = value.ifEmpty { null } }
        }.singleOrNull()?.let(::storeInfo)

    fun excludedAuthors(id: UUID) = ExcludedAuthors.select(ExcludedAuthors.name)
        .where { ExcludedAuthors.storeId eq id }.orderBy(ExcludedAuthors.name).map { it[ExcludedAuthors.name] }

    fun postsByPostedDate(id: UUID, date: LocalDate): List<BbsPost> {
        // 深夜の投稿は前日の営業分として扱うため、投稿日付は5:00に切り替わる。
        val start = date.atTime(5, 0).atZone(ZoneId.of("Asia/Tokyo")).toOffsetDateTime()
        val sortTime = Coalesce(BbsPosts.postedAt, BbsPosts.createdAt)
        return posts(
            id,
            (sortTime greaterEq start) and (sortTime less start.plusDays(1)),
            sortTime to SortOrder.DESC,
            BbsPosts.internalNo to SortOrder.DESC,
        )
    }

    fun postsByVisitDate(id: UUID, date: LocalDate): List<BbsPost> = posts(
        id,
        BbsPosts.postId inSubQuery BbsVisits.select(BbsVisits.postId).where { BbsVisits.visitDate eq date },
        BbsPosts.internalNo to SortOrder.DESC,
    )

    fun visitSummary(id: UUID, date: LocalDate): BbsVisit = with(BbsVisits) {
        val male = maleCount.sum()
        val female = femaleCount.sum()
        val unknown = unknownGenderCount.sum()
        val storePosts = BbsPosts.select(BbsPosts.postId).where { BbsPosts.storeId eq id }
        val total = select(male, female, unknown)
            .where { (visitDate eq date) and (postId inSubQuery storePosts) }
            .single()
        BbsVisit(date, total[male] ?: 0, total[female] ?: 0, total[unknown] ?: 0)
    }

    private fun posts(
        id: UUID,
        condition: Op<Boolean>,
        vararg order: Pair<Expression<*>, SortOrder>,
    ): List<BbsPost> = with(BbsPosts) {
        val posts = select(postId, internalNo, author, authorType, title, content, createdAt, postedAt, analysisStatus)
            .where { (storeId eq id) and condition }
            .orderBy(*order)
            .toList()
        if (posts.isEmpty()) return emptyList()
        val visits = with(BbsVisits) {
            selectAll().where { postId inList posts.map { it[BbsPosts.postId] } }
                .orderBy(visitDate to SortOrder.DESC)
                .groupBy({ it[postId] }) {
                    BbsVisit(it[visitDate], it[maleCount], it[femaleCount], it[unknownGenderCount])
                }
        }
        posts.map { row ->
            BbsPost(
                id = row[postId],
                internalNo = row[internalNo].toPlainString(),
                authorName = row[author],
                authorType = row[authorType],
                title = row[title],
                content = row[content],
                createdAt = row[createdAt],
                postedAt = row[postedAt],
                analysisStatus = row[analysisStatus],
                visits = visits[row[postId]].orEmpty(),
            )
        }
    }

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
        createdAt = row[Stores.createdAt],
        updatedAt = row[Stores.updatedAt],
    )
}
