package com.example.hapcounter.controller

import com.example.hapcounter.api.AdminLocationsApi
import com.example.hapcounter.api.model.CreateLocationDistrictRequest
import com.example.hapcounter.api.model.CreateLocationPrefectureRequest
import com.example.hapcounter.api.model.CreateLocationRequest
import com.example.hapcounter.api.model.LocationInfo
import com.example.hapcounter.api.model.UpdateLocationRequest
import com.example.hapcounter.model.Location
import com.example.hapcounter.service.LocationService
import jakarta.validation.Validator
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException
import java.util.UUID

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class AdminLocationController(
    private val service: LocationService,
    private val validator: Validator,
) : AdminLocationsApi {

    override fun listLocations(): ResponseEntity<List<LocationInfo>> =
        ResponseEntity.ok(service.list().map(::locationInfo))

    override fun createLocation(request: CreateLocationRequest): ResponseEntity<LocationInfo> = insertLocation(
        request.majorCategoryId,
        request.middleCategoryId,
        validatedInput(request.name, request.identifier),
    )

    override fun createLocationPrefecture(request: CreateLocationPrefectureRequest): ResponseEntity<LocationInfo> {
        val majorCategoryId = request.majorCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required")
        return insertLocation(majorCategoryId, null, validatedInput(request.name, request.identifier))
    }

    override fun createLocationDistrict(request: CreateLocationDistrictRequest): ResponseEntity<LocationInfo> {
        val majorCategoryId = request.majorCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Region ID is required")
        val middleCategoryId = request.middleCategoryId
            ?: throw ResponseStatusException(HttpStatus.BAD_REQUEST, "Prefecture ID is required")
        return insertLocation(majorCategoryId, middleCategoryId, validatedInput(request.name, request.identifier))
    }

    override fun updateLocation(identifierId: UUID, request: UpdateLocationRequest): ResponseEntity<Void> {
        val (name, identifier) = validatedInput(request.name, request.identifier)
        service.update(identifierId, name, identifier)
        return ResponseEntity.noContent().build()
    }

    override fun deleteLocation(identifierId: UUID): ResponseEntity<Void> {
        service.delete(identifierId)
        return ResponseEntity.noContent().build()
    }

    private fun validatedInput(name: String?, identifier: String?) =
        validator.checked(LocationInput(name.orEmpty(), identifier.orEmpty()))

    private fun insertLocation(
        parentMajorCategoryId: UUID?,
        parentMiddleCategoryId: UUID?,
        input: LocationInput,
    ): ResponseEntity<LocationInfo> {
        if (parentMajorCategoryId == null && parentMiddleCategoryId != null) {
            throw ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Region ID is required when a prefecture ID is supplied",
            )
        }
        val created = service.create(parentMajorCategoryId, parentMiddleCategoryId, input.name, input.identifier)
        return ResponseEntity.status(HttpStatus.CREATED).body(locationInfo(created))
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
