package com.example.hapcounter.service

import com.example.hapcounter.model.BbsVisit
import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.model.HappingBarFields
import com.example.hapcounter.model.businessDate
import com.example.hapcounter.repository.AdminDatabase
import com.example.hapcounter.repository.HappingBarRepository
import com.example.hapcounter.repository.LocationRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

@Service
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class HappingBarService(
    private val database: AdminDatabase,
    private val stores: HappingBarRepository,
    private val locations: LocationRepository,
) {
    fun list(): List<HappingBar> = database.transaction { stores.list() }

    private fun requireStore(id: UUID) {
        if (!stores.exists(id)) throw AdminNotFound()
    }

    // 結果があれば店舗も存在するため、DBとの往復を減らせるよう、結果が空のときだけ店舗の有無を確認する。
    fun posts(id: UUID, date: LocalDate, byVisitDate: Boolean) = database.transaction {
        val posts = if (byVisitDate) stores.postsByVisitDate(id, date) else stores.postsByPostedDate(id, date)
        if (posts.isEmpty()) requireStore(id)
        posts
    }

    fun analysisErrorPosts(date: LocalDate) = database.transaction { stores.analysisErrorPosts(date) }

    fun visitSummary(id: UUID, date: LocalDate): BbsVisit = database.transaction {
        stores.visitSummary(id, date) ?: BbsVisit(date, 0, 0, 0).also { requireStore(id) }
    }

    fun visitors(id: UUID) = database.transaction { stores.visitors(id).also { if (it.isEmpty()) requireStore(id) } }

    fun visitSummaries(from: LocalDate, to: LocalDate) = database.transaction { stores.visitSummaries(from, to) }

    fun liveVisits(date: LocalDate) = database.transaction { stores.liveVisits(date) }

    /** 指定した店舗の来店人数を集計した後、前日までに来店した投稿を来店履歴に登録して削除する。途中で失敗したら、すべて元に戻す。 */
    fun aggregateVisits(
        from: LocalDate,
        to: LocalDate,
        storeIds: List<UUID>,
        now: Instant = Instant.now(),
    ) = database.transaction {
        stores.lockVisitHistories()
        stores.deleteProcessedPosts(storeIds)
        stores.aggregateVisits(from, to, storeIds)
        val today = businessDate(now)
        stores.moveVisitsToHistories(today, storeIds)
        stores.deletePastEventThreads(today, storeIds)
    }

    fun saveVisit(id: UUID, postId: UUID, visit: BbsVisit) {
        database.transaction {
            if (!stores.saveVisit(id, postId, visit)) throw AdminNotFound()
        }
    }

    fun deletePost(id: UUID, postId: UUID) {
        database.transaction {
            if (!stores.deletePost(id, postId)) throw AdminNotFound()
        }
    }

    fun authorOptions(id: UUID) = database.transaction {
        val candidates = stores.postAuthors(id).map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val excluded = stores.excludedAuthors(id)
        if (candidates.isEmpty() && excluded.isEmpty()) requireStore(id)
        excluded to candidates
    }

    fun setAuthorExclusion(id: UUID, added: Set<String>, removed: Set<String>) = database.transaction {
        requireStore(id)
        stores.updateExcludedAuthors(id, added, removed)
    }

    fun create(fields: HappingBarFields): HappingBar = database.transaction {
        if (!canAssignDistrict(fields.locationId)) throw AdminConflict()
        stores.insert(fields)
    }

    fun update(id: UUID, fields: HappingBarFields): HappingBar = database.transaction {
        if (!canAssignDistrict(fields.locationId)) {
            if (stores.exists(id)) throw AdminConflict()
            throw AdminNotFound()
        }
        stores.update(id, fields) ?: throw AdminNotFound()
    }

    private fun canAssignDistrict(locationId: UUID?): Boolean =
        locationId == null || locations.lockDistrict(locationId)

    fun delete(id: UUID) {
        database.transaction {
            if (!stores.delete(id)) throw AdminNotFound()
        }
    }
}
