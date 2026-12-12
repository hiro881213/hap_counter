package com.example.hapcounter.controller

import com.example.hapcounter.model.POSTGRES_TEXT
import jakarta.validation.Validator
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import org.hibernate.validator.constraints.CodePointLength
import org.springframework.http.HttpStatus
import org.springframework.web.server.ResponseStatusException

// Validate normalized input. Generated @Size constraints count UTF-16 units instead of code points.
internal fun <T : Any> Validator.checked(input: T): T {
    if (validate(input).isNotEmpty()) throw ResponseStatusException(HttpStatus.BAD_REQUEST)
    return input
}

internal data class LocationInput(
    @field:NotBlank @field:CodePointLength(max = 64) @field:Pattern(regexp = POSTGRES_TEXT)
    val name: String,
    @field:Pattern(regexp = "[A-Za-z]{1,32}") val identifier: String,
)

internal data class AuthorInput(
    @field:NotBlank @field:CodePointLength(max = 32) @field:Pattern(regexp = POSTGRES_TEXT)
    val name: String,
)
