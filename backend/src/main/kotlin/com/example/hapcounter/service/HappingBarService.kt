package com.example.hapcounter.service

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

    fun posts(id: UUID, date: LocalDate) = database.transaction {
        if (!stores.exists(id)) throw AdminNotFound()
        stores.posts(id, date)
    }

    fun authorOptions(id: UUID) = database.transaction {
        if (!stores.exists(id)) throw AdminNotFound()
        val candidates = stores.postAuthors(id).map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        stores.excludedAuthors(id) to candidates
    }

    fun setAuthorExclusion(id: UUID, added: Set<String>, removed: Set<String>) = database.transaction {
        if (!stores.exists(id)) throw AdminNotFound()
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
