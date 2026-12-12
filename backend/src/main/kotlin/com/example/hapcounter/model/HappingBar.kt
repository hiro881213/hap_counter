package com.example.hapcounter.model

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.hibernate.validator.constraints.CodePointLength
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
    @field:NotBlank @field:CodePointLength(max = 64) val name: String,
    @field:Pattern(regexp = "[A-Za-z0-9_-]{0,32}") val identifier: String?,
    val locationId: UUID?,
    @field:Size(max = 64) val hpHomeUrl: String?,
    @field:Size(max = 64) val hpBbsUrl: String?,
)

internal enum class BbsAnalyticsStatus {
    SUCCESS,
    ERROR,
    PENDING,
}
