package com.example.hapcounter.service

import com.example.hapcounter.model.Location
import com.example.hapcounter.repository.AdminDatabase
import com.example.hapcounter.repository.LocationRepository
import com.example.hapcounter.repository.isUniqueViolation
import java.sql.Connection
import java.sql.SQLException
import java.util.UUID
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.stereotype.Service

@Service
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class LocationService(
    private val database: AdminDatabase,
    private val locations: LocationRepository,
) {
    fun list(): List<Location> = database.transaction(Connection.TRANSACTION_REPEATABLE_READ) {
        locations.list()
    }

    fun create(
        parentMajorCategoryId: UUID?,
        parentMiddleCategoryId: UUID?,
        name: String,
        identifier: String,
    ): Location = writeLocation {
        if (parentMajorCategoryId != null && !locations.lockParent(parentMajorCategoryId, parentMiddleCategoryId)) {
            throw AdminNotFound()
        }

        val categoryId = UUID.randomUUID()
        val majorCategoryId = parentMajorCategoryId ?: categoryId
        val middleCategoryId = if (parentMajorCategoryId == null) null else parentMiddleCategoryId ?: categoryId
        val minorCategoryId = if (parentMiddleCategoryId == null) null else categoryId
        locations.insert(majorCategoryId, middleCategoryId, minorCategoryId, name, identifier)
    }

    fun update(identifierId: UUID, name: String, identifier: String) {
        writeLocation {
            if (!locations.update(identifierId, name, identifier)) throw AdminNotFound()
        }
    }

    fun delete(identifierId: UUID) {
        database.transaction {
            // Registration takes a shared lock on this row before writing.
            val location = locations.lock(identifierId) ?: throw AdminNotFound()
            if (locations.hasStores(identifierId) || locations.hasChildren(location)) throw AdminConflict()
            locations.delete(identifierId)
        }
    }

    private fun <T> writeLocation(block: () -> T): T = try {
        database.transaction(block = block)
    } catch (error: SQLException) {
        if (!error.isUniqueViolation()) throw error
        throw AdminConflict()
    }
}
