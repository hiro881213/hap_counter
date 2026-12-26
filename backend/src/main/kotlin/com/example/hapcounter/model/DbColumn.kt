package com.example.hapcounter.model

internal data class DbColumn(
    val name: String,
    val type: String,
    /** Enum に定義した値。Enum 以外の型では空にする。 */
    val enumValues: List<String>,
    val length: Int?,
    val nullable: Boolean,
)
