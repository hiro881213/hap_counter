package com.example.hapcounter.model

import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId

private val japan = ZoneId.of("Asia/Tokyo")

/** 深夜の投稿は前日の営業分として扱うため、営業日は日本時間の5:00に切り替わる。 */
private const val START_HOUR = 5

/** 日時が属する営業日を返す。 */
internal fun businessDate(at: Instant): LocalDate =
    at.atZone(japan).minusHours(START_HOUR.toLong()).toLocalDate()

/** 営業日が始まる日時を返す。 */
internal fun businessDayStart(date: LocalDate): OffsetDateTime =
    date.atTime(START_HOUR, 0).atZone(japan).toOffsetDateTime()
