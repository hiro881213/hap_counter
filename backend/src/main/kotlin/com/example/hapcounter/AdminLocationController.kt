package com.example.hapcounter

import com.example.hapcounter.api.AdminLocationsApi
import com.example.hapcounter.api.model.LocationInfo
import java.time.OffsetDateTime
import java.util.UUID
import javax.sql.DataSource
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.bind.annotation.RestController

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminLocationController(dataSource: DataSource) : AdminLocationsApi {
    private val jdbc = JdbcClient.create(dataSource)

    override fun listLocations(): ResponseEntity<List<LocationInfo>> {
        val locations = jdbc.sql(
            """
            SELECT identifier_id, major_category_id, middle_category_id, minor_category_id,
                   name, identifier, created_at, updated_at
            FROM location_master
            ORDER BY name, identifier
            """.trimIndent(),
        ).query { row, _ ->
            LocationInfo()
                .identifierId(row.getObject("identifier_id", UUID::class.java))
                .majorCategoryId(row.getObject("major_category_id", UUID::class.java))
                .middleCategoryId(row.getObject("middle_category_id", UUID::class.java))
                .minorCategoryId(row.getObject("minor_category_id", UUID::class.java))
                .name(row.getString("name"))
                .identifier(row.getString("identifier"))
                .createdAt(row.getObject("created_at", OffsetDateTime::class.java))
                .updatedAt(row.getObject("updated_at", OffsetDateTime::class.java))
        }.list()

        return ResponseEntity.ok(locations)
    }
}
