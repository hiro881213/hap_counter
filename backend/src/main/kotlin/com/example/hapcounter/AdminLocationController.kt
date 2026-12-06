package com.example.hapcounter

import com.example.hapcounter.api.AdminLocationsApi
import com.example.hapcounter.api.model.CreateLocationDistrictRequest
import com.example.hapcounter.api.model.CreateLocationPrefectureRequest
import com.example.hapcounter.api.model.CreateLocationRequest
import com.example.hapcounter.api.model.LocationInfo
import com.example.hapcounter.api.model.UpdateLocationRequest
import java.sql.ResultSet
import java.time.OffsetDateTime
import java.util.UUID
import javax.sql.DataSource
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.support.JdbcTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminLocationController(dataSource: DataSource) : AdminLocationsApi {
    private val jdbc = JdbcClient.create(dataSource)
    private val deleteTransaction = TransactionTemplate(JdbcTransactionManager(dataSource)).apply {
        isolationLevel = TransactionDefinition.ISOLATION_READ_COMMITTED
    }
    private val identifierPattern = Regex("[A-Za-z]{1,32}")

    override fun listLocations(): ResponseEntity<List<LocationInfo>> {
        val locations = jdbc.sql(
            """
            WITH store_counts AS (
                SELECT CASE
                           WHEN GROUPING(district.identifier_id) = 0
                               THEN ARRAY[district.major_category_id, district.middle_category_id, district.identifier_id]
                           WHEN GROUPING(district.middle_category_id) = 0
                               THEN ARRAY[district.major_category_id, district.middle_category_id]
                           ELSE ARRAY[district.major_category_id]
                       END AS category_path,
                       COUNT(*) AS store_count
                FROM happing_bar_info AS store
                JOIN location_master AS district ON district.identifier_id = store.location_id
                WHERE district.minor_category_id IS NOT NULL
                GROUP BY district.major_category_id, ROLLUP (district.middle_category_id, district.identifier_id)
            )
            SELECT location.identifier_id, location.major_category_id, location.middle_category_id,
                   location.minor_category_id, location.name, location.identifier,
                   location.created_at, location.updated_at,
                   COALESCE(store_counts.store_count, 0) AS store_count
            FROM location_master AS location
            LEFT JOIN store_counts ON store_counts.category_path = CASE
                WHEN location.minor_category_id IS NOT NULL
                    THEN ARRAY[location.major_category_id, location.middle_category_id, location.identifier_id]
                WHEN location.middle_category_id IS NOT NULL
                    THEN ARRAY[location.major_category_id, location.middle_category_id]
                ELSE ARRAY[location.major_category_id]
            END
            ORDER BY location.major_category_id, location.middle_category_id NULLS FIRST,
                     location.minor_category_id NULLS FIRST, location.name, location.identifier
            """.trimIndent(),
        ).query { row, _ -> locationInfo(row).storeCount(row.getLong("store_count")) }.list()

        return ResponseEntity.ok(locations)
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
            jdbc.sql(
                """
                UPDATE location_master
                SET name = :name, identifier = :identifier
                WHERE identifier_id = :id
                """.trimIndent(),
            ).param("name", name)
                .param("identifier", identifier)
                .param("id", identifierId)
                .update()
        } catch (_: DuplicateKeyException) {
            return ResponseEntity.status(HttpStatus.CONFLICT).build()
        }

        return if (updated == 0) ResponseEntity.notFound().build()
        else ResponseEntity.noContent().build()
    }

    override fun deleteLocation(identifierId: UUID): ResponseEntity<Void> = checkNotNull(
        deleteTransaction.execute<ResponseEntity<Void>> {
            // Lock the same row that a child registration locks, then check children with a fresh snapshot.
            val location = jdbc.sql("SELECT identifier_id FROM location_master WHERE identifier_id = :id FOR UPDATE")
                .param("id", identifierId)
                .query(UUID::class.java)
                .optional()
            if (location.isEmpty) return@execute ResponseEntity.notFound().build()

            val deleted = jdbc.sql(
                """
                DELETE FROM location_master AS target
                WHERE target.identifier_id = :id
                  AND NOT EXISTS (
                      SELECT 1 FROM happing_bar_info WHERE location_id = target.identifier_id
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM location_master AS child
                      WHERE child.major_category_id = target.major_category_id
                        AND target.minor_category_id IS NULL
                        AND (
                            (target.middle_category_id IS NULL
                             AND (child.middle_category_id IS NOT NULL OR child.minor_category_id IS NOT NULL))
                            OR (child.middle_category_id = target.middle_category_id
                                AND child.minor_category_id IS NOT NULL)
                        )
                  )
                """.trimIndent(),
            ).param("id", identifierId).update()

            if (deleted == 0) ResponseEntity.status(HttpStatus.CONFLICT).build()
            else ResponseEntity.noContent().build()
        },
    )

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
            jdbc.sql(
                """
                INSERT INTO location_master (major_category_id, middle_category_id, minor_category_id, name, identifier)
                SELECT :majorCategoryId, CAST(:middleCategoryId AS UUID), CAST(:minorCategoryId AS UUID), :name, :identifier
                WHERE :isRegion OR EXISTS (
                    SELECT 1 FROM location_master
                    WHERE major_category_id = :majorCategoryId
                      AND middle_category_id IS NOT DISTINCT FROM CAST(:parentMiddleCategoryId AS UUID)
                      AND minor_category_id IS NULL
                    FOR KEY SHARE
                )
                RETURNING identifier_id, major_category_id, middle_category_id, minor_category_id,
                          name, identifier, created_at, updated_at
                """.trimIndent(),
            ).param("majorCategoryId", majorCategoryId)
                .param("isRegion", parentMajorCategoryId == null)
                .param("middleCategoryId", middleCategoryId)
                .param("minorCategoryId", minorCategoryId)
                .param("parentMiddleCategoryId", parentMiddleCategoryId)
                .param("name", name)
                .param("identifier", identifier)
                .query { row, _ -> locationInfo(row) }
                .optional()
        } catch (_: DuplicateKeyException) {
            return ResponseEntity.status(HttpStatus.CONFLICT).build()
        }

        if (created.isEmpty) return ResponseEntity.notFound().build()
        return ResponseEntity.status(HttpStatus.CREATED).body(created.get())
    }

    private fun validateLocationFields(name: String, identifier: String) {
        if (name.isBlank() || name.codePointCount(0, name.length) > 64 || '\u0000' in name) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Location name must contain 1 to 64 characters")
        }
        if (!identifierPattern.matches(identifier)) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Identifier must contain 1 to 32 ASCII letters")
        }
    }

    private fun locationInfo(row: ResultSet): LocationInfo = LocationInfo()
        .identifierId(row.getObject("identifier_id", UUID::class.java))
        .majorCategoryId(row.getObject("major_category_id", UUID::class.java))
        .middleCategoryId(row.getObject("middle_category_id", UUID::class.java))
        .minorCategoryId(row.getObject("minor_category_id", UUID::class.java))
        .name(row.getString("name"))
        .identifier(row.getString("identifier"))
        .createdAt(row.getObject("created_at", OffsetDateTime::class.java))
        .updatedAt(row.getObject("updated_at", OffsetDateTime::class.java))
}
