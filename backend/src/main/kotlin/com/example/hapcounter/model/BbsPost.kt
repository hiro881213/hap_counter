package com.example.hapcounter.model

import java.time.OffsetDateTime

internal data class BbsPost(
    val internalNo: String,
    val authorName: String,
    val title: String,
    val content: String,
    val createdAt: OffsetDateTime,
)
