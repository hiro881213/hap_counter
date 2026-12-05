package com.example.hapcounter

import com.example.hapcounter.api.AdminLocationsApi
import com.example.hapcounter.api.model.CreateLocationPrefectureRequest
import com.example.hapcounter.api.model.CreateLocationRegionRequest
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

    override fun createLocationRegion(request: CreateLocationRegionRequest): ResponseEntity<LocationInfo> {
        val name = request.name.orEmpty()
        val identifier = request.identifier.orEmpty()
        validateLocationFields(name, identifier)

        val created = jdbc.sql(
            """
            INSERT INTO location_master (major_category_id, middle_category_id, minor_category_id, name, identifier)
            VALUES (:majorCategoryId, NULL, NULL, :name, :identifier)
            ON CONFLICT (identifier) DO NOTHING
            RETURNING identifier_id, major_category_id, middle_category_id, minor_category_id,
                      name, identifier, created_at, updated_at
            """.trimIndent(),
        ).param("majorCategoryId", UUID.randomUUID())
            .param("name", name)
            .param("identifier", identifier)
            .query { row, _ -> locationInfo(row) }
            .optional()

        if (created.isEmpty) return ResponseEntity.status(HttpStatus.CONFLICT).build()
        return ResponseEntity.status(HttpStatus.CREATED).body(created.get())
    }

    override fun createLocationPrefecture(request: CreateLocationPrefectureRequest): ResponseEntity<LocationInfo> {
        val majorCategoryId = request.majorCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required")
        val name = request.name.orEmpty()
        val identifier = request.identifier.orEmpty()
        validateLocationFields(name, identifier)

        val created = try {
            jdbc.sql(
                """
                INSERT INTO location_master (major_category_id, middle_category_id, minor_category_id, name, identifier)
                SELECT :majorCategoryId, :middleCategoryId, NULL, :name, :identifier
                WHERE EXISTS (
                    SELECT 1 FROM location_master
                    WHERE major_category_id = :majorCategoryId
                      AND middle_category_id IS NULL AND minor_category_id IS NULL
                )
                RETURNING identifier_id, major_category_id, middle_category_id, minor_category_id,
                          name, identifier, created_at, updated_at
                """.trimIndent(),
            ).param("majorCategoryId", majorCategoryId)
                .param("middleCategoryId", UUID.randomUUID())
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
