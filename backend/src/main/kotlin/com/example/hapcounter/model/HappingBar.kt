package com.example.hapcounter.model

import java.time.OffsetDateTime
import java.util.UUID

internal data class HappingBar(
    val id: UUID,
    val name: String,
    val identifier: String?,
    val locationId: UUID?,
    val hpHomeUrl: String?,
    val hpBbsUrl: String?,
    val createdAt: OffsetDateTime,
    val updatedAt: OffsetDateTime,
    val bbsAnalyticsStatus: BbsAnalyticsStatus? = null,
    val bbsAnalyticsLastExecutedAt: OffsetDateTime? = null,
)

internal data class HappingBarFields(
    val name: String,
    val identifier: String?,
    val locationId: UUID?,
    val hpHomeUrl: String?,
    val hpBbsUrl: String?,
)

internal enum class BbsAnalyticsStatus {
    SUCCESS,
    ERROR,
    PENDING,
}
