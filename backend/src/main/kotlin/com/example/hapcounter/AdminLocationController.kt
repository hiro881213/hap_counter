package com.example.hapcounter

import com.example.hapcounter.api.AdminLocationsApi
import com.example.hapcounter.api.model.CreateLocationDistrictRequest
import com.example.hapcounter.api.model.CreateLocationPrefectureRequest
import com.example.hapcounter.api.model.CreateLocationRequest
import com.example.hapcounter.api.model.LocationInfo
import com.example.hapcounter.api.model.UpdateLocationRequest
import java.sql.Connection
import java.sql.SQLException
import java.util.UUID
import javax.sql.DataSource
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.count
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.isNotNull
import org.jetbrains.exposed.v1.core.isNull
import org.jetbrains.exposed.v1.core.or
import org.jetbrains.exposed.v1.core.vendors.ForUpdateOption
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insertReturning
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminLocationController(dataSource: DataSource) : AdminLocationsApi {
    private val database = AdminDatabase(dataSource)
    private val identifierPattern = Regex("[A-Za-z]{1,32}")

    override fun listLocations(): ResponseEntity<List<LocationInfo>> =
        database.transaction(Connection.TRANSACTION_REPEATABLE_READ) {
            val storeCount = Stores.id.count()
            val counts = mutableMapOf<List<UUID?>, Long>()
            Stores.join(Locations, JoinType.INNER, Stores.locationId, Locations.id)
                .select(Locations.majorId, Locations.middleId, Locations.id, storeCount)
                .where { Locations.minorId.isNotNull() }
                .groupBy(Locations.majorId, Locations.middleId, Locations.id)
                .forEach { row ->
                    val major = row[Locations.majorId]
                    val middle = row[Locations.middleId]
                    val count = row[storeCount]
                    counts[listOf(major, middle, row[Locations.id])] = count
                    counts.merge(listOf(major, middle), count, Long::plus)
                    counts.merge(listOf(major), count, Long::plus)
                }

            val locations = Locations.selectAll()
                .orderBy(
                    Locations.majorId to SortOrder.ASC,
                    Locations.middleId to SortOrder.ASC_NULLS_FIRST,
                    Locations.minorId to SortOrder.ASC_NULLS_FIRST,
                    Locations.name to SortOrder.ASC,
                    Locations.identifier to SortOrder.ASC,
                )
                .map { row ->
                    val major = row[Locations.majorId]
                    val middle = row[Locations.middleId]
                    val path = when {
                        row[Locations.minorId] != null -> listOf(major, middle, row[Locations.id])
                        middle != null -> listOf(major, middle)
                        else -> listOf(major)
                    }
                    locationInfo(row).storeCount(counts[path] ?: 0L)
                }
            ResponseEntity.ok(locations)
        }

    override fun createLocation(request: CreateLocationRequest): ResponseEntity<LocationInfo> = insertLocation(
        request.majorCategoryId, request.middleCategoryId, request.name.orEmpty(), request.identifier.orEmpty(),
    )

    override fun createLocationPrefecture(request: CreateLocationPrefectureRequest): ResponseEntity<LocationInfo> {
        val majorCategoryId = request.majorCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required")
        return insertLocation(majorCategoryId, null, request.name.orEmpty(), request.identifier.orEmpty())
    }

    override fun createLocationDistrict(request: CreateLocationDistrictRequest): ResponseEntity<LocationInfo> {
        val majorCategoryId = request.majorCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required")
        val middleCategoryId = request.middleCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Prefecture ID is required")
        return insertLocation(majorCategoryId, middleCategoryId, request.name.orEmpty(), request.identifier.orEmpty())
    }

    override fun updateLocation(identifierId: UUID, request: UpdateLocationRequest): ResponseEntity<Void> {
        val name = request.name.orEmpty()
        val identifier = request.identifier.orEmpty()
        validateLocationFields(name, identifier)

        val updated = try {
            database.transaction {
                Locations.update({ Locations.id eq identifierId }) {
                    it[Locations.name] = name
                    it[Locations.identifier] = identifier
                }
            }
        } catch (error: SQLException) {
            if (!error.isUniqueViolation()) throw error
            return ResponseEntity.status(HttpStatus.CONFLICT).build()
        }

        return if (updated == 0) ResponseEntity.notFound().build()
        else ResponseEntity.noContent().build()
    }

    override fun deleteLocation(identifierId: UUID): ResponseEntity<Void> = database.transaction {
        // Child and store registration take a shared lock on this row before writing.
        val location = Locations.selectAll()
            .where { Locations.id eq identifierId }
            .forUpdate()
            .singleOrNull() ?: return@transaction ResponseEntity.notFound().build()

        val hasStores = !Stores.select(Stores.id).where { Stores.locationId eq identifierId }.empty()
        val middle = location[Locations.middleId]
        val hasChildren = location[Locations.minorId] == null &&
            !Locations.select(Locations.id).where {
                (Locations.majorId eq location[Locations.majorId]) and if (middle == null) {
                    Locations.middleId.isNotNull() or Locations.minorId.isNotNull()
                } else {
                    (Locations.middleId eq middle) and Locations.minorId.isNotNull()
                }
            }.empty()

        if (hasStores || hasChildren) return@transaction ResponseEntity.status(HttpStatus.CONFLICT).build()
        Locations.deleteWhere { Locations.id eq identifierId }
        ResponseEntity.noContent().build()
    }

    private fun insertLocation(
        parentMajorCategoryId: UUID?,
        parentMiddleCategoryId: UUID?,
        name: String,
        identifier: String,
    ): ResponseEntity<LocationInfo> {
        if (parentMajorCategoryId == null && parentMiddleCategoryId != null) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required when a prefecture ID is supplied")
        }
        validateLocationFields(name, identifier)
        val categoryId = UUID.randomUUID()
        val majorCategoryId = parentMajorCategoryId ?: categoryId
        val middleCategoryId = if (parentMajorCategoryId == null) null else parentMiddleCategoryId ?: categoryId
        val minorCategoryId = if (parentMiddleCategoryId == null) null else categoryId

        val created = try {
            database.transaction {
                if (parentMajorCategoryId != null) {
                    val parent = Locations.select(Locations.id)
                        .where {
                            (Locations.majorId eq parentMajorCategoryId) and
                                (Locations.middleId eq parentMiddleCategoryId) and
                                Locations.minorId.isNull()
                        }
                        .limit(1)
                        .forUpdate(ForUpdateOption.PostgreSQL.ForKeyShare())
                    if (parent.empty()) return@transaction null
                }

                Locations.insertReturning {
                    it[Locations.majorId] = majorCategoryId
                    it[Locations.middleId] = middleCategoryId
                    it[Locations.minorId] = minorCategoryId
                    it[Locations.name] = name
                    it[Locations.identifier] = identifier
                }.single().let(::locationInfo)
            }
        } catch (error: SQLException) {
            if (!error.isUniqueViolation()) throw error
            return ResponseEntity.status(HttpStatus.CONFLICT).build()
        }

        if (created == null) return ResponseEntity.notFound().build()
        return ResponseEntity.status(HttpStatus.CREATED).body(created)
    }

    private fun validateLocationFields(name: String, identifier: String) {
        if (name.isBlank() || name.codePointCount(0, name.length) > 64 || '\u0000' in name) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Location name must contain 1 to 64 characters")
        }
        if (!identifierPattern.matches(identifier)) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Identifier must contain 1 to 32 ASCII letters")
        }
    }

    private fun locationInfo(row: ResultRow): LocationInfo = LocationInfo()
        .identifierId(row[Locations.id])
        .majorCategoryId(row[Locations.majorId])
        .middleCategoryId(row[Locations.middleId])
        .minorCategoryId(row[Locations.minorId])
        .name(row[Locations.name])
        .identifier(row[Locations.identifier])
        .createdAt(row[Locations.createdAt])
        .updatedAt(row[Locations.updatedAt])
}
