package com.example.hapcounter.model

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** 日本時間の5:00に切り替わる営業日を返す。 */
internal fun businessDate(at: Instant): LocalDate =
    at.atZone(ZoneId.of("Asia/Tokyo")).minusHours(5).toLocalDate()
