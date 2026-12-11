package com.example.hapcounter

import com.example.hapcounter.api.AdminHappingBarsApi
import com.example.hapcounter.api.model.CreateBbsAnalyticsResultRequest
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
import org.springframework.jdbc.support.JdbcTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminHappingBarController(dataSource: DataSource) : AdminHappingBarsApi {
    private val jdbc = JdbcClient.create(dataSource)
    private val analyticsTransaction = TransactionTemplate(JdbcTransactionManager(dataSource))

    override fun listHappingBars(): ResponseEntity<List<HappingBarInfo>> {
        val bars = jdbc.sql(
            """
            SELECT $storeColumns,
                   COALESCE(latest.result_status, 'PENDING') AS bbs_analytics_status,
                   latest.last_executed_at
            FROM happing_bar_info
            LEFT JOIN LATERAL (
                SELECT result.result_status, result.last_executed_at
                FROM bbs_analytics_result AS result
                WHERE result.bar_id = happing_bar_info.id
                ORDER BY result.last_executed_at DESC NULLS LAST, result.created_at DESC, result.id DESC
                LIMIT 1
            ) AS latest ON TRUE
            ORDER BY name, id
            """.trimIndent(),
        ).query { row, _ ->
            val status = HappingBarInfo.BbsAnalyticsStatusEnum.valueOf(row.getString("bbs_analytics_status"))
            val executedAt = row.getObject("last_executed_at", OffsetDateTime::class.java)
            storeInfo(row).bbsAnalyticsStatus(status).bbsAnalyticsLastExecutedAt(executedAt)
        }.list()
        return ResponseEntity.ok(bars)
    }

    override fun createHappingBar(request: CreateHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request.name)
        val identifier = validatedIdentifier(request.identifier)
        val created = jdbc.sql(
            """
            INSERT INTO happing_bar_info (id, name, identifier, location_id, hp_home_url, hp_bbs_url)
            SELECT :id, :name, :identifier, CAST(:locationId AS UUID), NULLIF(:hpHomeUrl, ''), NULLIF(:hpBbsUrl, '')
            WHERE $validDistrictOrOmitted
            RETURNING $storeColumns
            """.trimIndent(),
        ).param("id", UUID.randomUUID())
            .param("name", name)
            .param("identifier", identifier)
            .param("locationId", request.locationId)
            .param("hpHomeUrl", validatedUrl(request.hpHomeUrl))
            .param("hpBbsUrl", validatedUrl(request.hpBbsUrl))
            .query { row, _ -> storeInfo(row) }
            .optional()

        if (created.isEmpty) return ResponseEntity.status(HttpStatus.CONFLICT).build()
        return ResponseEntity.status(HttpStatus.CREATED).body(created.get())
    }

    override fun updateHappingBar(id: UUID, request: SaveHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request.name)
        val identifier = request.identifier
        if (!identifier.isNullOrEmpty()) validatedIdentifier(identifier)
        val updated = jdbc.sql(
            """
            UPDATE happing_bar_info
            SET name = :name,
                identifier = CASE WHEN CAST(:identifier AS VARCHAR) IS NULL THEN identifier
                                  ELSE NULLIF(:identifier, '') END,
                location_id = COALESCE(CAST(:locationId AS UUID), location_id),
                hp_home_url = CASE WHEN CAST(:hpHomeUrl AS VARCHAR) IS NULL THEN hp_home_url
                                   ELSE NULLIF(:hpHomeUrl, '') END,
                hp_bbs_url = CASE WHEN CAST(:hpBbsUrl AS VARCHAR) IS NULL THEN hp_bbs_url
                                  ELSE NULLIF(:hpBbsUrl, '') END
            WHERE id = :id AND $validDistrictOrOmitted
            RETURNING $storeColumns
            """.trimIndent(),
        ).param("id", id)
            .param("name", name)
            .param("identifier", identifier)
            .param("locationId", request.locationId)
            .param("hpHomeUrl", validatedUrl(request.hpHomeUrl))
            .param("hpBbsUrl", validatedUrl(request.hpBbsUrl))
            .query { row, _ -> storeInfo(row) }
            .optional()

        if (updated.isPresent || request.locationId == null) return ResponseEntity.of(updated)

        val storeExists = jdbc.sql("SELECT EXISTS (SELECT 1 FROM happing_bar_info WHERE id = :id)")
            .param("id", id)
            .query(Boolean::class.java)
            .single()
        return if (storeExists) ResponseEntity.status(HttpStatus.CONFLICT).build() else ResponseEntity.notFound().build()
    }

    override fun createBbsAnalyticsResult(id: UUID, request: CreateBbsAnalyticsResultRequest): ResponseEntity<Void> {
        val status = request.resultStatus ?: return ResponseEntity.badRequest().build()
        val saved = analyticsTransaction.execute {
            // Serialize result writes for the same store until the cleanup commits.
            val store = jdbc.sql(
                """
                SELECT id FROM happing_bar_info
                WHERE id = :barId AND identifier = 'RED_DRAGON_HONTEN'
                FOR NO KEY UPDATE
                """.trimIndent(),
            ).param("barId", id).query(UUID::class.java).optional()
            if (store.isEmpty) return@execute false

            val resultId = UUID.randomUUID()
            jdbc.sql(
                """
                INSERT INTO bbs_analytics_result (id, bar_id, last_executed_at, result_status, created_at)
                VALUES (:resultId, :barId, statement_timestamp(), CAST(:status AS bbs_analytics_result_status),
                        statement_timestamp())
                """.trimIndent(),
            ).param("resultId", resultId)
                .param("barId", id)
                .param("status", status.name)
                .update()

            if (status == CreateBbsAnalyticsResultRequest.ResultStatusEnum.SUCCESS) {
                jdbc.sql("DELETE FROM bbs_analytics_result WHERE bar_id = :barId AND id <> :resultId")
                    .param("barId", id)
                    .param("resultId", resultId)
                    .update()
            }
            true
        }

        return if (saved != true) ResponseEntity.notFound().build()
        else ResponseEntity.status(HttpStatus.CREATED).build()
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
        .identifier(row.getString("identifier"))
        .locationId(row.getObject("location_id", UUID::class.java))
        .hpHomeUrl(row.getString("hp_home_url"))
        .hpBbsUrl(row.getString("hp_bbs_url"))
        .createdAt(row.getObject("created_at", OffsetDateTime::class.java))
        .updatedAt(row.getObject("updated_at", OffsetDateTime::class.java))

    private fun validatedName(value: String?): String {
        val name = value?.trim().orEmpty()
        if (name.isBlank() || name.codePointCount(0, name.length) > 64) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store name must contain 1 to 64 characters")
        }
        return name
    }

    private fun validatedIdentifier(value: String?): String? {
        if (value != null && !storeIdentifierPattern.matches(value)) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store identifier must contain 1 to 32 ASCII letters, digits, underscores, or hyphens")
        }
        return value
    }

    private fun validatedUrl(value: String?): String? {
        val url = value?.trim() ?: return null
        if (url.length > 64) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store URLs must contain at most 64 characters")
        }
        return url
    }
}

private const val storeColumns = "id, name, identifier, location_id, hp_home_url, hp_bbs_url, created_at, updated_at"
private val storeIdentifierPattern = Regex("[A-Za-z0-9_-]{1,32}")

private val validDistrictOrOmitted = """
    (CAST(:locationId AS UUID) IS NULL OR EXISTS (
        SELECT 1 FROM location_master
        WHERE identifier_id = :locationId AND minor_category_id IS NOT NULL
        FOR KEY SHARE
    ))
""".trimIndent()
