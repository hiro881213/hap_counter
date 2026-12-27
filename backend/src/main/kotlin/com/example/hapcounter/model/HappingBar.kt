package com.example.hapcounter.model

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.hibernate.validator.constraints.CodePointLength
import java.time.OffsetDateTime
import java.util.UUID

// PostgreSQL の text / varchar に保存できない NUL を除外する。
internal const val POSTGRES_TEXT = "[^\\x00]*"

internal data class HappingBar(
    val id: UUID,
    val name: String,
    val identifier: String?,
    val locationId: UUID?,
    val hpHomeUrl: String?,
    val hpBbsUrl: String?,
    val bbsAnalysisEnabled: Boolean,
    val postType: String,
    val createdAt: OffsetDateTime,
    val updatedAt: OffsetDateTime,
    val bbsAnalyticsStatus: BbsAnalyticsStatus? = null,
    val bbsAnalyticsLastExecutedAt: OffsetDateTime? = null,
    val hasBbsPosts: Boolean? = null,
)

internal data class HappingBarFields(
    @field:NotBlank @field:CodePointLength(max = 64) @field:Pattern(regexp = POSTGRES_TEXT)
    val name: String,
    @field:Pattern(regexp = "[A-Za-z0-9_-]{0,32}") val identifier: String?,
    val locationId: UUID?,
    @field:Size(max = 64) @field:Pattern(regexp = POSTGRES_TEXT) val hpHomeUrl: String?,
    @field:Size(max = 64) @field:Pattern(regexp = POSTGRES_TEXT) val hpBbsUrl: String?,
    /** 更新時は null なら現在の値を維持する。 */
    val bbsAnalysisEnabled: Boolean?,
    /** 更新時は null なら現在の値を維持する。 */
    val postType: String?,
)

internal enum class BbsAnalyticsStatus {
    SUCCESS,
    ERROR,
    PENDING,
}
