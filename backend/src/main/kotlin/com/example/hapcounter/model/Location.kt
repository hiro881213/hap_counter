package com.example.hapcounter.model

import java.time.OffsetDateTime
import java.util.UUID

internal data class Location(
    val identifierId: UUID,
    val majorCategoryId: UUID,
    val middleCategoryId: UUID?,
    val minorCategoryId: UUID?,
    val name: String,
    val identifier: String,
    val createdAt: OffsetDateTime,
    val updatedAt: OffsetDateTime,
    val storeCount: Long? = null,
)
