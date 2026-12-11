package com.example.hapcounter

import com.example.hapcounter.api.AdminHappingBarsApi
import com.example.hapcounter.api.model.CreateHappingBarRequest
import com.example.hapcounter.api.model.HappingBarInfo
import com.example.hapcounter.api.model.SaveHappingBarRequest
import java.util.UUID
import javax.sql.DataSource
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.Op
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.alias
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.isNotNull
import org.jetbrains.exposed.v1.core.vendors.ForUpdateOption
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insertReturning
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.updateReturning
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminHappingBarController(dataSource: DataSource) : AdminHappingBarsApi {
    private val database = AdminDatabase(dataSource)

    override fun listHappingBars(): ResponseEntity<List<HappingBarInfo>> = database.transaction {
        val latest = AnalyticsResults
            .select(AnalyticsResults.status, AnalyticsResults.executedAt)
            .where { AnalyticsResults.storeId eq Stores.id }
            .orderBy(
                AnalyticsResults.executedAt to SortOrder.DESC_NULLS_LAST,
                AnalyticsResults.createdAt to SortOrder.DESC,
                AnalyticsResults.id to SortOrder.DESC,
            )
            .limit(1)
            .alias("latest")
        val status = latest[AnalyticsResults.status]
        val executedAt = latest[AnalyticsResults.executedAt]
        val bars = Stores.join(latest, JoinType.LEFT, lateral = true, additionalConstraint = { Op.TRUE })
            .select(Stores.columns + listOf(status, executedAt))
            .orderBy(Stores.name to SortOrder.ASC, Stores.id to SortOrder.ASC)
            .map { row ->
                val analyticsStatus = row.getOrNull(status) ?: "PENDING"
                storeInfo(row)
                    .bbsAnalyticsStatus(HappingBarInfo.BbsAnalyticsStatusEnum.valueOf(analyticsStatus))
                    .bbsAnalyticsLastExecutedAt(row.getOrNull(executedAt))
            }
        ResponseEntity.ok(bars)
    }

    override fun createHappingBar(request: CreateHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request.name)
        val identifier = validatedIdentifier(request.identifier)
        val homeUrl = validatedUrl(request.hpHomeUrl)
        val bbsUrl = validatedUrl(request.hpBbsUrl)
        return database.transaction {
            if (!lockDistrict(request.locationId)) {
                return@transaction ResponseEntity.status(HttpStatus.CONFLICT).build()
            }

            val created = Stores.insertReturning {
                it[Stores.id] = UUID.randomUUID()
                it[Stores.name] = name
                it[Stores.identifier] = identifier
                it[Stores.locationId] = request.locationId
                it[Stores.hpHomeUrl] = homeUrl?.ifEmpty { null }
                it[Stores.hpBbsUrl] = bbsUrl?.ifEmpty { null }
            }.single()
            ResponseEntity.status(HttpStatus.CREATED).body(storeInfo(created))
        }
    }

    override fun updateHappingBar(id: UUID, request: SaveHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val name = validatedName(request.name)
        val identifier = request.identifier
        if (!identifier.isNullOrEmpty()) validatedIdentifier(identifier)
        val homeUrl = validatedUrl(request.hpHomeUrl)
        val bbsUrl = validatedUrl(request.hpBbsUrl)
        val locationId = request.locationId

        return database.transaction {
            if (!lockDistrict(locationId)) {
                val exists = !Stores.select(Stores.id).where { Stores.id eq id }.empty()
                return@transaction if (exists) ResponseEntity.status(HttpStatus.CONFLICT).build()
                else ResponseEntity.notFound().build()
            }

            val updated = Stores.updateReturning(where = { Stores.id eq id }) {
                it[Stores.name] = name
                if (identifier != null) it[Stores.identifier] = identifier.ifEmpty { null }
                if (locationId != null) it[Stores.locationId] = locationId
                if (homeUrl != null) it[Stores.hpHomeUrl] = homeUrl.ifEmpty { null }
                if (bbsUrl != null) it[Stores.hpBbsUrl] = bbsUrl.ifEmpty { null }
            }.singleOrNull()
            if (updated == null) ResponseEntity.notFound().build() else ResponseEntity.ok(storeInfo(updated))
        }
    }

    override fun deleteHappingBar(id: UUID): ResponseEntity<Void> = database.transaction {
        val deleted = Stores.deleteWhere { Stores.id eq id }
        if (deleted == 0) ResponseEntity.notFound().build() else ResponseEntity.noContent().build()
    }

    private fun lockDistrict(id: UUID?): Boolean = id == null ||
        Locations.select(Locations.id)
            .where { (Locations.id eq id) and Locations.minorId.isNotNull() }
            .forUpdate(ForUpdateOption.PostgreSQL.ForKeyShare())
            .singleOrNull() != null

    private fun storeInfo(row: ResultRow): HappingBarInfo = HappingBarInfo()
        .id(row[Stores.id])
        .name(row[Stores.name])
        .identifier(row[Stores.identifier])
        .locationId(row[Stores.locationId])
        .hpHomeUrl(row[Stores.hpHomeUrl])
        .hpBbsUrl(row[Stores.hpBbsUrl])
        .createdAt(row[Stores.createdAt])
        .updatedAt(row[Stores.updatedAt])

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

private val storeIdentifierPattern = Regex("[A-Za-z0-9_-]{1,32}")
