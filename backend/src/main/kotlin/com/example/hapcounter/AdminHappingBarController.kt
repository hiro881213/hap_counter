package com.example.hapcounter

import com.example.hapcounter.api.AdminHappingBarsApi
import com.example.hapcounter.api.model.CreateHappingBarRequest
import com.example.hapcounter.api.model.HappingBarInfo
import com.example.hapcounter.api.model.SaveHappingBarRequest
import java.sql.ResultSet
import java.time.OffsetDateTime
import java.util.UUID
import javax.sql.DataSource
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminHappingBarController(dataSource: DataSource) : AdminHappingBarsApi {
    private val jdbc = JdbcClient.create(dataSource)

    override fun listHappingBars(): ResponseEntity<List<HappingBarInfo>> {
        val bars = jdbc.sql("SELECT id, name, location_id, created_at, updated_at FROM happing_bar_info ORDER BY name, id")
            .query { row, _ -> storeInfo(row) }
            .list()
        return ResponseEntity.ok(bars)
    }

    override fun createHappingBar(request: CreateHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request.name)
        val created = jdbc.sql(
            """
            INSERT INTO happing_bar_info (id, name, location_id)
            SELECT :id, :name, CAST(:locationId AS UUID)
            WHERE CAST(:locationId AS UUID) IS NULL OR EXISTS (
                SELECT 1 FROM location_master
                WHERE identifier_id = :locationId AND minor_category_id IS NOT NULL
                FOR KEY SHARE
            )
            RETURNING id, name, location_id, created_at, updated_at
            """.trimIndent(),
        ).param("id", UUID.randomUUID())
            .param("name", name)
            .param("locationId", request.locationId)
            .query { row, _ -> storeInfo(row) }
            .optional()

        if (created.isEmpty) return ResponseEntity.status(HttpStatus.CONFLICT).build()
        return ResponseEntity.status(HttpStatus.CREATED).body(created.get())
    }

    override fun updateHappingBar(id: UUID, request: SaveHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request.name)
        val updated = jdbc.sql(
            """
            UPDATE happing_bar_info
            SET name = :name, location_id = COALESCE(CAST(:locationId AS UUID), location_id)
            WHERE id = :id AND (CAST(:locationId AS UUID) IS NULL OR EXISTS (
                SELECT 1 FROM location_master
                WHERE identifier_id = :locationId AND minor_category_id IS NOT NULL
                FOR KEY SHARE
            ))
            RETURNING id, name, location_id, created_at, updated_at
            """.trimIndent(),
        ).param("id", id)
            .param("name", name)
            .param("locationId", request.locationId)
            .query { row, _ -> storeInfo(row) }
            .optional()

        if (updated.isPresent || request.locationId == null) return ResponseEntity.of(updated)

        val storeExists = jdbc.sql("SELECT EXISTS (SELECT 1 FROM happing_bar_info WHERE id = :id)")
            .param("id", id)
            .query(Boolean::class.java)
            .single()
        return if (storeExists) ResponseEntity.status(HttpStatus.CONFLICT).build() else ResponseEntity.notFound().build()
    }

    override fun deleteHappingBar(id: UUID): ResponseEntity<Void> {
        val deleted = jdbc.sql("DELETE FROM happing_bar_info WHERE id = :id")
            .param("id", id)
            .update()

        return if (deleted == 0) ResponseEntity.notFound().build() else ResponseEntity.noContent().build()
    }

    private fun storeInfo(row: ResultSet): HappingBarInfo = HappingBarInfo()
        .id(row.getObject("id", UUID::class.java))
        .name(row.getString("name"))
        .locationId(row.getObject("location_id", UUID::class.java))
        .createdAt(row.getObject("created_at", OffsetDateTime::class.java))
        .updatedAt(row.getObject("updated_at", OffsetDateTime::class.java))

    private fun validatedName(value: String?): String {
        val name = value?.trim().orEmpty()
        if (name.isBlank() || name.codePointCount(0, name.length) > 64) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store name must contain 1 to 64 characters")
        }
        return name
    }
}
