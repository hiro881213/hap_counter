package com.example.hapcounter.model

internal data class DbColumn(
    val name: String,
    val type: String,
    val length: Int?,
    val nullable: Boolean,
)
