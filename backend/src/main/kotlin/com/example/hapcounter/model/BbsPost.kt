package com.example.hapcounter.model

import java.time.OffsetDateTime
import java.util.UUID

internal data class BbsPost(
    val id: UUID,
    val internalNo: String,
    val authorName: String,
    val authorType: String,
    val title: String,
    val content: String,
    val createdAt: OffsetDateTime,
    val postedAt: OffsetDateTime?,
)
