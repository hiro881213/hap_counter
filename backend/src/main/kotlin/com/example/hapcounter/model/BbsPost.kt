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
    /** 返信したイベントの来店日。イベントへの返信でなければ null になる。 */
    val eventDate: LocalDate?,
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

/** 来店履歴テーブルに保存された来店者1人分の来店日。新しい順に並べる。 */
internal data class StoreVisitor(
    val authorName: String,
    val authorType: String,
    val visitDates: List<LocalDate>,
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
    /** 返信したイベントの来店日。イベントへの返信でなければ null になる。 */
    val eventDate: LocalDate?,
)
