package com.example.hapcounter.service

import com.example.hapcounter.model.BbsVisit
import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.model.HappingBarFields
import com.example.hapcounter.repository.AdminDatabase
import com.example.hapcounter.repository.HappingBarRepository
import com.example.hapcounter.repository.LocationRepository
import java.time.LocalDate
import java.util.UUID
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service

@Service
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class HappingBarService(
    private val database: AdminDatabase,
    private val stores: HappingBarRepository,
    private val locations: LocationRepository,
) {
    fun list(): List<HappingBar> = database.transaction { stores.list() }

    private fun <T> withStore(id: UUID, block: () -> T): T = database.transaction {
        if (!stores.exists(id)) throw AdminNotFound()
        block()
    }

    fun posts(id: UUID, date: LocalDate, byVisitDate: Boolean) = withStore(id) {
        if (byVisitDate) stores.postsByVisitDate(id, date) else stores.postsByPostedDate(id, date)
    }

    fun visitSummary(id: UUID, date: LocalDate): BbsVisit = withStore(id) { stores.visitSummary(id, date) }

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

    fun authorOptions(id: UUID) = withStore(id) {
        val candidates = stores.postAuthors(id).map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        stores.excludedAuthors(id) to candidates
    }

    fun setAuthorExclusion(id: UUID, added: Set<String>, removed: Set<String>) = withStore(id) {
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
