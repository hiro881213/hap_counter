package com.example.hapcounter.controller

import com.example.hapcounter.api.AdminLocationsApi
import com.example.hapcounter.api.model.CreateLocationDistrictRequest
import com.example.hapcounter.api.model.CreateLocationPrefectureRequest
import com.example.hapcounter.api.model.CreateLocationRequest
import com.example.hapcounter.api.model.LocationInfo
import com.example.hapcounter.api.model.UpdateLocationRequest
import com.example.hapcounter.model.Location
import com.example.hapcounter.service.LocationService
import java.util.UUID
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class AdminLocationController(private val service: LocationService) : AdminLocationsApi {
    private val identifierPattern = Regex("[A-Za-z]{1,32}")

    override fun listLocations(): ResponseEntity<List<LocationInfo>> =
        ResponseEntity.ok(service.list().map(::locationInfo))

    override fun createLocation(request: CreateLocationRequest): ResponseEntity<LocationInfo> = insertLocation(
        request.majorCategoryId, request.middleCategoryId, request.name.orEmpty(), request.identifier.orEmpty(),
    )

    override fun createLocationPrefecture(request: CreateLocationPrefectureRequest): ResponseEntity<LocationInfo> {
        val majorCategoryId = request.majorCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required")
        return insertLocation(majorCategoryId, null, request.name.orEmpty(), request.identifier.orEmpty())
    }

    override fun createLocationDistrict(request: CreateLocationDistrictRequest): ResponseEntity<LocationInfo> {
        val majorCategoryId = request.majorCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required")
        val middleCategoryId = request.middleCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Prefecture ID is required")
        return insertLocation(majorCategoryId, middleCategoryId, request.name.orEmpty(), request.identifier.orEmpty())
    }

    override fun updateLocation(identifierId: UUID, request: UpdateLocationRequest): ResponseEntity<Void> {
        val name = request.name.orEmpty()
        val identifier = request.identifier.orEmpty()
        validateLocationFields(name, identifier)
        service.update(identifierId, name, identifier)
        return ResponseEntity.noContent().build()
    }

    override fun deleteLocation(identifierId: UUID): ResponseEntity<Void> {
        service.delete(identifierId)
        return ResponseEntity.noContent().build()
    }

    private fun insertLocation(
        parentMajorCategoryId: UUID?,
        parentMiddleCategoryId: UUID?,
        name: String,
        identifier: String,
    ): ResponseEntity<LocationInfo> {
        if (parentMajorCategoryId == null && parentMiddleCategoryId != null) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required when a prefecture ID is supplied")
        }
        validateLocationFields(name, identifier)
        val created = service.create(parentMajorCategoryId, parentMiddleCategoryId, name, identifier)
        return ResponseEntity.status(HttpStatus.CREATED).body(locationInfo(created))
    }

    private fun validateLocationFields(name: String, identifier: String) {
        if (name.isBlank() || name.codePointCount(0, name.length) > 64 || '\u0000' in name) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Location name must contain 1 to 64 characters")
        }
        if (!identifierPattern.matches(identifier)) {
            throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Identifier must contain 1 to 32 ASCII letters")
        }
    }

    private fun locationInfo(model: Location): LocationInfo = LocationInfo()
        .identifierId(model.identifierId)
        .majorCategoryId(model.majorCategoryId)
        .middleCategoryId(model.middleCategoryId)
        .minorCategoryId(model.minorCategoryId)
        .name(model.name)
        .identifier(model.identifier)
        .createdAt(model.createdAt)
        .updatedAt(model.updatedAt)
        .storeCount(model.storeCount)
}
