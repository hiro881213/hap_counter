package com.example.hapcounter

import com.example.hapcounter.api.AdminHappingBarsApi
import com.example.hapcounter.api.model.HappingBarInfo
import com.example.hapcounter.api.model.SaveHappingBarRequest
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
        val bars = jdbc.sql("SELECT id, name FROM happing_bar_info ORDER BY name, id")
            .query { row, _ -> HappingBarInfo(row.getObject("id", UUID::class.java), row.getString("name")) }
            .list()
        return ResponseEntity.ok(bars)
    }

    override fun createHappingBar(request: SaveHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request)
        val id = UUID.randomUUID()
        jdbc.sql("INSERT INTO happing_bar_info (id, name) VALUES (:id, :name)")
            .param("id", id)
            .param("name", name)
            .update()
        return ResponseEntity.status(HttpStatus.CREATED).body(HappingBarInfo(id, name))
    }

    override fun updateHappingBar(id: UUID, request: SaveHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request)
        val updated = jdbc.sql("UPDATE happing_bar_info SET name = :name WHERE id = :id")
            .param("id", id)
            .param("name", name)
            .update()

        return if (updated == 0) ResponseEntity.notFound().build() else ResponseEntity.ok(HappingBarInfo(id, name))
    }

    override fun deleteHappingBar(id: UUID): ResponseEntity<Void> {
        val deleted = jdbc.sql("DELETE FROM happing_bar_info WHERE id = :id")
            .param("id", id)
            .update()

        return if (deleted == 0) ResponseEntity.notFound().build() else ResponseEntity.noContent().build()
    }

    private fun validatedName(request: SaveHappingBarRequest): String {
        val name = request.name?.trim().orEmpty()
        if (name.isBlank() || name.codePointCount(0, name.length) > 64) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store name must contain 1 to 64 characters")
        }
        return name
    }
}
