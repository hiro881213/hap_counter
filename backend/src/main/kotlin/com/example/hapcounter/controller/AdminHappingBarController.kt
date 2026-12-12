package com.example.hapcounter.controller

import com.example.hapcounter.api.AdminHappingBarsApi
import com.example.hapcounter.api.model.AuthorExclusionRequest
import com.example.hapcounter.api.model.BbsAuthorOptions
import com.example.hapcounter.api.model.CreateHappingBarRequest
import com.example.hapcounter.api.model.HappingBarInfo
import com.example.hapcounter.api.model.SaveHappingBarRequest
import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.model.HappingBarFields
import com.example.hapcounter.service.HappingBarService
import java.util.UUID
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class AdminHappingBarController(private val service: HappingBarService) : AdminHappingBarsApi {
    override fun listHappingBars(): ResponseEntity<List<HappingBarInfo>> =
        ResponseEntity.ok(service.list().map(::storeInfo))

    override fun getExcludedAuthors(id: UUID): ResponseEntity<BbsAuthorOptions> {
        val (selected, candidates) = service.authorOptions(id)
        return ResponseEntity.ok(BbsAuthorOptions().selected(selected).candidates(candidates))
    }

    override fun setAuthorExclusion(id: UUID, request: AuthorExclusionRequest): ResponseEntity<Void> {
        fun names(values: List<String?>?): Set<String> {
            if (values == null) throw ResponseStatusException(HttpStatus.BAD_REQUEST)
            return values.map { value ->
                val name = value?.trim().orEmpty()
                if (name.isBlank() || name.codePointCount(0, name.length) > 32) {
                    throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid author name")
                }
                name
            }.toSet()
        }
        val added = names(request.added)
        val removed = names(request.removed)
        if (added.any { it in removed }) throw ResponseStatusException(HttpStatus.BAD_REQUEST)
        service.setAuthorExclusion(id, added, removed)
        return ResponseEntity.noContent().build()
    }

    override fun createHappingBar(request: CreateHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val fields = validatedFields(request.name, request.identifier, request.locationId, request.hpHomeUrl, request.hpBbsUrl)
        return ResponseEntity.status(HttpStatus.CREATED).body(storeInfo(service.create(fields)))
    }

    override fun updateHappingBar(id: UUID, request: SaveHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val fields = validatedFields(
            request.name, request.identifier, request.locationId, request.hpHomeUrl, request.hpBbsUrl,
            allowClearingIdentifier = true,
        )
        return ResponseEntity.ok(storeInfo(service.update(id, fields)))
    }

    override fun deleteHappingBar(id: UUID): ResponseEntity<Void> {
        service.delete(id)
        return ResponseEntity.noContent().build()
    }

    private fun validatedFields(
        name: String?,
        identifier: String?,
        locationId: UUID?,
        homeUrl: String?,
        bbsUrl: String?,
        allowClearingIdentifier: Boolean = false,
    ): HappingBarFields = HappingBarFields(
        validatedName(name),
        if (allowClearingIdentifier && identifier == "") identifier else validatedIdentifier(identifier),
        locationId,
        validatedUrl(homeUrl),
        validatedUrl(bbsUrl),
    )

    private fun validatedName(value: String?): String {
        val name = value?.trim().orEmpty()
        if (name.isBlank() || name.codePointCount(0, name.length) > 64) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store name must contain 1 to 64 characters")
        }
        return name
    }

    private fun validatedIdentifier(value: String?): String? {
        if (value != null && !storeIdentifierPattern.matches(value)) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store identifier must contain 1 to 32 ASCII letters, digits, underscores, or hyphens")
        }
        return value
    }

    private fun validatedUrl(value: String?): String? {
        val url = value?.trim() ?: return null
        if (url.length > 64) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Store URLs must contain at most 64 characters")
        }
        return url
    }

    private fun storeInfo(model: HappingBar): HappingBarInfo = HappingBarInfo()
        .id(model.id)
        .name(model.name)
        .identifier(model.identifier)
        .locationId(model.locationId)
        .hpHomeUrl(model.hpHomeUrl)
        .hpBbsUrl(model.hpBbsUrl)
        .createdAt(model.createdAt)
        .updatedAt(model.updatedAt)
        .bbsAnalyticsStatus(model.bbsAnalyticsStatus?.let { HappingBarInfo.BbsAnalyticsStatusEnum.valueOf(it.name) })
        .bbsAnalyticsLastExecutedAt(model.bbsAnalyticsLastExecutedAt)
}

private val storeIdentifierPattern = Regex("[A-Za-z0-9_-]{1,32}")
