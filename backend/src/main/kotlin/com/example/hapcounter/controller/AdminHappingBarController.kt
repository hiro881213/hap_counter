package com.example.hapcounter.controller

import com.example.hapcounter.api.AdminHappingBarsApi
import com.example.hapcounter.api.model.AnalysisErrorPostInfo
import com.example.hapcounter.api.model.AuthorExclusionRequest
import com.example.hapcounter.api.model.BbsAuthorOptions
import com.example.hapcounter.api.model.BbsPostDateType
import com.example.hapcounter.api.model.BbsPostInfo
import com.example.hapcounter.api.model.BbsPostType
import com.example.hapcounter.api.model.BbsVisitInfo
import com.example.hapcounter.api.model.CreateHappingBarRequest
import com.example.hapcounter.api.model.HappingBarInfo
import com.example.hapcounter.api.model.SaveHappingBarRequest
import com.example.hapcounter.api.model.StoreVisitSummaryInfo
import com.example.hapcounter.api.model.StoreVisitorInfo
import com.example.hapcounter.model.BbsVisit
import com.example.hapcounter.model.HappingBar
import com.example.hapcounter.model.HappingBarFields
import com.example.hapcounter.model.StoreVisitSummary
import com.example.hapcounter.service.HappingBarService
import jakarta.validation.Validator
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.time.LocalDate
import java.util.UUID

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class AdminHappingBarController(
    private val service: HappingBarService,
    private val validator: Validator,
) : AdminHappingBarsApi {
    override fun listHappingBars(): ResponseEntity<List<HappingBarInfo>> =
        ResponseEntity.ok(service.list().map(::storeInfo))

    override fun listBbsPosts(
        id: UUID,
        date: LocalDate,
        dateType: BbsPostDateType?,
    ): ResponseEntity<List<BbsPostInfo>> =
        ResponseEntity.ok(
            service.posts(id, date, byVisitDate = dateType == BbsPostDateType.VISITED).map {
                BbsPostInfo().id(it.id).internalNo(it.internalNo).authorName(it.authorName)
                    .authorType(BbsPostInfo.AuthorTypeEnum.valueOf(it.authorType))
                    .title(it.title).content(it.content).createdAt(it.createdAt).postedAt(it.postedAt)
                    .analysisStatus(it.analysisStatus?.let(BbsPostInfo.AnalysisStatusEnum::valueOf))
                    .visits(it.visits.map(::visitInfo)).eventDate(it.eventDate)
            },
        )

    override fun listAnalysisErrorPosts(date: LocalDate): ResponseEntity<List<AnalysisErrorPostInfo>> =
        ResponseEntity.ok(
            service.analysisErrorPosts(date).map {
                AnalysisErrorPostInfo().id(it.id).storeId(it.storeId).storeName(it.storeName)
                    .storeLocationId(it.storeLocationId).internalNo(it.internalNo).authorName(it.authorName)
                    .authorType(AnalysisErrorPostInfo.AuthorTypeEnum.valueOf(it.authorType))
                    .title(it.title).content(it.content).createdAt(it.createdAt).postedAt(it.postedAt)
                    .eventDate(it.eventDate)
            },
        )

    override fun getBbsVisitSummary(id: UUID, date: LocalDate): ResponseEntity<BbsVisitInfo> =
        ResponseEntity.ok(visitInfo(service.visitSummary(id, date)))

    override fun listStoreVisitors(id: UUID): ResponseEntity<List<StoreVisitorInfo>> =
        ResponseEntity.ok(
            service.visitors(id).map {
                StoreVisitorInfo().authorName(it.authorName)
                    .authorType(StoreVisitorInfo.AuthorTypeEnum.valueOf(it.authorType))
                    .visitDates(it.visitDates)
            },
        )

    override fun listStoreVisitSummaries(from: LocalDate, to: LocalDate): ResponseEntity<List<StoreVisitSummaryInfo>> =
        ResponseEntity.ok(service.visitSummaries(from, to).map(::storeVisitInfo))

    override fun listLiveStoreVisits(date: LocalDate): ResponseEntity<List<StoreVisitSummaryInfo>> =
        ResponseEntity.ok(service.liveVisits(date).map(::storeVisitInfo))

    override fun aggregateStoreVisits(from: LocalDate, to: LocalDate, storeId: List<UUID>): ResponseEntity<Void> {
        service.aggregateVisits(from, to, storeId)
        return ResponseEntity.noContent().build()
    }

    override fun saveBbsVisit(id: UUID, postId: UUID, request: BbsVisitInfo): ResponseEntity<Void> {
        fun count(value: Int?) = value?.takeIf { it >= 0 } ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST)
        val visit = BbsVisit(
            request.visitDate ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST),
            count(request.maleCount),
            count(request.femaleCount),
            count(request.unknownGenderCount),
        )
        service.saveVisit(id, postId, visit)
        return ResponseEntity.noContent().build()
    }

    override fun deleteBbsPost(id: UUID, postId: UUID): ResponseEntity<Void> {
        service.deletePost(id, postId)
        return ResponseEntity.noContent().build()
    }

    override fun getExcludedAuthors(id: UUID): ResponseEntity<BbsAuthorOptions> {
        val (selected, candidates) = service.authorOptions(id)
        return ResponseEntity.ok(BbsAuthorOptions().selected(selected).candidates(candidates))
    }

    override fun setAuthorExclusion(id: UUID, request: AuthorExclusionRequest): ResponseEntity<Void> {
        val added = validatedAuthorNames(request.added)
        val removed = validatedAuthorNames(request.removed)
        if (added.any { it in removed }) throw ResponseStatusException(HttpStatus.BAD_REQUEST)
        service.setAuthorExclusion(id, added, removed)
        return ResponseEntity.noContent().build()
    }

    override fun createHappingBar(request: CreateHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val fields = validatedFields(
            request.name,
            request.identifier,
            request.locationId,
            request.hpHomeUrl,
            request.hpBbsUrl,
            request.bbsAnalysisEnabled,
            request.postType,
        )
        return ResponseEntity.status(HttpStatus.CREATED).body(storeInfo(service.create(fields)))
    }

    override fun updateHappingBar(id: UUID, request: SaveHappingBarRequest): ResponseEntity<HappingBarInfo> {
        val fields = validatedFields(
            request.name,
            request.identifier,
            request.locationId,
            request.hpHomeUrl,
            request.hpBbsUrl,
            request.bbsAnalysisEnabled,
            request.postType,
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
        bbsAnalysisEnabled: Boolean?,
        postType: BbsPostType?,
        allowClearingIdentifier: Boolean = false,
    ): HappingBarFields {
        if (!allowClearingIdentifier && identifier == "") throw ResponseStatusException(HttpStatus.BAD_REQUEST)
        return validator.checked(
            HappingBarFields(
                name?.trim().orEmpty(),
                identifier,
                locationId,
                homeUrl?.trim(),
                bbsUrl?.trim(),
                bbsAnalysisEnabled,
                postType?.name,
            ),
        )
    }

    private fun validatedAuthorNames(values: List<String?>?): Set<String> {
        if (values == null) throw ResponseStatusException(HttpStatus.BAD_REQUEST)
        return values.mapTo(linkedSetOf()) { validator.checked(AuthorInput(it?.trim().orEmpty())).name }
    }

    private fun visitInfo(visit: BbsVisit): BbsVisitInfo = BbsVisitInfo()
        .visitDate(visit.visitDate)
        .maleCount(visit.maleCount)
        .femaleCount(visit.femaleCount)
        .unknownGenderCount(visit.unknownGenderCount)

    private fun storeVisitInfo(summary: StoreVisitSummary): StoreVisitSummaryInfo = StoreVisitSummaryInfo()
        .storeId(summary.storeId)
        .visitDate(summary.visit.visitDate)
        .maleCount(summary.visit.maleCount)
        .femaleCount(summary.visit.femaleCount)
        .unknownGenderCount(summary.visit.unknownGenderCount)

    private fun storeInfo(model: HappingBar): HappingBarInfo = HappingBarInfo()
        .id(model.id)
        .name(model.name)
        .identifier(model.identifier)
        .locationId(model.locationId)
        .hpHomeUrl(model.hpHomeUrl)
        .hpBbsUrl(model.hpBbsUrl)
        .bbsAnalysisEnabled(model.bbsAnalysisEnabled)
        .postType(BbsPostType.valueOf(model.postType))
        .createdAt(model.createdAt)
        .updatedAt(model.updatedAt)
        .bbsAnalyticsStatus(model.bbsAnalyticsStatus?.let { HappingBarInfo.BbsAnalyticsStatusEnum.valueOf(it.name) })
        .bbsAnalyticsLastExecutedAt(model.bbsAnalyticsLastExecutedAt)
        .hasBbsPosts(model.hasBbsPosts)
}
