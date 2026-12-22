package com.example.hapcounter.model

import java.time.LocalDate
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
    val analysisStatus: String?,
    val visits: List<BbsVisit>,
)

internal data class BbsVisit(
    val visitDate: LocalDate,
    val maleCount: Int,
    val femaleCount: Int,
    val unknownGenderCount: Int,
)

internal data class StoreVisitSummary(
    val storeId: UUID,
    val visit: BbsVisit,
)

internal data class AnalysisErrorPost(
    val id: UUID,
    val storeId: UUID,
    val storeName: String,
    val storeLocationId: UUID?,
    val internalNo: String,
    val authorName: String,
    val authorType: String,
    val title: String,
    val content: String,
    val createdAt: OffsetDateTime,
    val postedAt: OffsetDateTime?,
)
