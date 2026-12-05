package com.example.hapcounter

import com.example.hapcounter.api.AdminLocationsApi
import com.example.hapcounter.api.model.CreateLocationDistrictRequest
import com.example.hapcounter.api.model.CreateLocationPrefectureRequest
import com.example.hapcounter.api.model.CreateLocationRequest
import com.example.hapcounter.api.model.LocationInfo
import java.sql.ResultSet
import java.time.OffsetDateTime
import java.util.UUID
import javax.sql.DataSource
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminLocationController(dataSource: DataSource) : AdminLocationsApi {
    private val jdbc = JdbcClient.create(dataSource)
    private val identifierPattern = Regex("[A-Za-z]{1,32}")

    override fun listLocations(): ResponseEntity<List<LocationInfo>> {
        val locations = jdbc.sql(
            """
            SELECT identifier_id, major_category_id, middle_category_id, minor_category_id,
                   name, identifier, created_at, updated_at
            FROM location_master
            ORDER BY major_category_id, middle_category_id NULLS FIRST, minor_category_id NULLS FIRST,
                     name, identifier
            """.trimIndent(),
        ).query { row, _ -> locationInfo(row) }.list()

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
