package com.example.hapcounter.repository

import com.example.hapcounter.model.BbsAnalyticsStatus
import com.example.hapcounter.model.HappingBar
import java.util.UUID
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.Op
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.alias
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insertReturning
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.updateReturning
import org.springframework.stereotype.Repository

@Repository
internal class HappingBarRepository {
    fun list(): List<HappingBar> {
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
        return Stores.join(latest, JoinType.LEFT, lateral = true, additionalConstraint = { Op.TRUE })
            .select(Stores.columns + listOf(status, executedAt))
            .orderBy(Stores.name to SortOrder.ASC, Stores.id to SortOrder.ASC)
            .map { row ->
                val analyticsStatus = row.getOrNull(status) ?: "PENDING"
                storeInfo(row).copy(
                    bbsAnalyticsStatus = BbsAnalyticsStatus.valueOf(analyticsStatus),
                    bbsAnalyticsLastExecutedAt = row.getOrNull(executedAt),
                )
            }
    }

    fun insert(name: String, identifier: String?, locationId: UUID?, homeUrl: String?, bbsUrl: String?): HappingBar =
        Stores.insertReturning {
            it[Stores.id] = UUID.randomUUID()
            it[Stores.name] = name
            it[Stores.identifier] = identifier
            it[Stores.locationId] = locationId
            it[Stores.hpHomeUrl] = homeUrl?.ifEmpty { null }
            it[Stores.hpBbsUrl] = bbsUrl?.ifEmpty { null }
        }.single().let(::storeInfo)

    fun update(
        id: UUID,
        name: String,
        identifier: String?,
        locationId: UUID?,
        homeUrl: String?,
        bbsUrl: String?,
    ): HappingBar? =
        Stores.updateReturning(where = { Stores.id eq id }) {
            it[Stores.name] = name
            if (identifier != null) it[Stores.identifier] = identifier.ifEmpty { null }
            if (locationId != null) it[Stores.locationId] = locationId
            if (homeUrl != null) it[Stores.hpHomeUrl] = homeUrl.ifEmpty { null }
            if (bbsUrl != null) it[Stores.hpBbsUrl] = bbsUrl.ifEmpty { null }
        }.singleOrNull()?.let(::storeInfo)

    fun exists(id: UUID): Boolean = !Stores.select(Stores.id).where { Stores.id eq id }.empty()

    fun delete(id: UUID): Boolean = Stores.deleteWhere { Stores.id eq id } != 0

    private fun storeInfo(row: ResultRow): HappingBar = HappingBar(
        id = row[Stores.id],
        name = row[Stores.name],
        identifier = row[Stores.identifier],
        locationId = row[Stores.locationId],
        hpHomeUrl = row[Stores.hpHomeUrl],
        hpBbsUrl = row[Stores.hpBbsUrl],
        createdAt = row[Stores.createdAt],
        updatedAt = row[Stores.updatedAt],
    )
}
