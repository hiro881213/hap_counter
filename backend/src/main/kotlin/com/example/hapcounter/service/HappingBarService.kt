package com.example.hapcounter.service

import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.repository.AdminDatabase
import com.example.hapcounter.repository.HappingBarRepository
import com.example.hapcounter.repository.LocationRepository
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

    fun create(name: String, identifier: String?, locationId: UUID?, homeUrl: String?, bbsUrl: String?): HappingBar =
        database.transaction {
            if (locationId != null && !locations.lockDistrict(locationId)) throw AdminConflict()
            stores.insert(name, identifier, locationId, homeUrl, bbsUrl)
        }

    fun update(
        id: UUID,
        name: String,
        identifier: String?,
        locationId: UUID?,
        homeUrl: String?,
        bbsUrl: String?,
    ): HappingBar = database.transaction {
        if (locationId != null && !locations.lockDistrict(locationId)) {
            if (stores.exists(id)) throw AdminConflict()
            throw AdminNotFound()
        }

        stores.update(id, name, identifier, locationId, homeUrl, bbsUrl) ?: throw AdminNotFound()
    }

    fun delete(id: UUID) {
        database.transaction {
            if (!stores.delete(id)) throw AdminNotFound()
        }
    }
}
