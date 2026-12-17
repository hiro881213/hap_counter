package com.example.hapcounter.repository

import com.example.hapcounter.model.Location
import java.util.UUID
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.alias
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.count
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.isNotNull
import org.jetbrains.exposed.v1.core.isNull
import org.jetbrains.exposed.v1.core.or
import org.jetbrains.exposed.v1.core.wrapAsExpression
import org.jetbrains.exposed.v1.core.vendors.ForUpdateOption
import org.jetbrains.exposed.v1.jdbc.deleteWhere
import org.jetbrains.exposed.v1.jdbc.insertReturning
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.jetbrains.exposed.v1.jdbc.update
import org.springframework.stereotype.Repository

@Repository
internal class LocationRepository {
    fun list(): List<Location> {
        // 地方・都道府県には、配下の地区に登録された店舗の合計を返す。
        val district = Locations.alias("district")
        val storeCount = wrapAsExpression<Long>(
            Stores.join(district, JoinType.INNER, Stores.locationId, district[Locations.id])
                .select(Stores.id.count())
                .where {
                    district[Locations.minorId].isNotNull() and
                        (district[Locations.majorId] eq Locations.majorId) and
                        (Locations.middleId.isNull() or (district[Locations.middleId] eq Locations.middleId)) and
                        (Locations.minorId.isNull() or (district[Locations.id] eq Locations.id))
                },
        ).alias("store_count")

        return Locations.select(Locations.columns + storeCount)
            .orderBy(
                Locations.majorId to SortOrder.ASC,
                Locations.middleId to SortOrder.ASC_NULLS_FIRST,
                Locations.minorId to SortOrder.ASC_NULLS_FIRST,
                Locations.name to SortOrder.ASC,
                Locations.identifier to SortOrder.ASC,
            )
            .map { locationInfo(it).copy(storeCount = it[storeCount] ?: 0L) }
    }

    fun lockDistrict(id: UUID): Boolean =
        !Locations.select(Locations.id)
            .where { (Locations.id eq id) and Locations.minorId.isNotNull() }
            .forUpdate(ForUpdateOption.PostgreSQL.ForKeyShare())
            .empty()

    fun lockParent(parentMajorCategoryId: UUID, parentMiddleCategoryId: UUID?): Boolean =
        !Locations.select(Locations.id)
            .where {
                (Locations.majorId eq parentMajorCategoryId) and
                    (Locations.middleId eq parentMiddleCategoryId) and
                    Locations.minorId.isNull()
            }
            .limit(1)
            .forUpdate(ForUpdateOption.PostgreSQL.ForKeyShare())
            .empty()

    fun insert(
        majorCategoryId: UUID,
        middleCategoryId: UUID?,
        minorCategoryId: UUID?,
        name: String,
        identifier: String,
    ): Location =
        Locations.insertReturning {
            it[Locations.majorId] = majorCategoryId
            it[Locations.middleId] = middleCategoryId
            it[Locations.minorId] = minorCategoryId
            it[Locations.name] = name
            it[Locations.identifier] = identifier
        }.single().let(::locationInfo)

    fun update(identifierId: UUID, name: String, identifier: String): Boolean =
        Locations.update({ Locations.id eq identifierId }) {
            it[Locations.name] = name
            it[Locations.identifier] = identifier
        } != 0

    fun lock(identifierId: UUID): Location? =
        Locations.selectAll()
            .where { Locations.id eq identifierId }
            .forUpdate()
            .singleOrNull()?.let(::locationInfo)

    fun hasStores(identifierId: UUID): Boolean =
        !Stores.select(Stores.id).where { Stores.locationId eq identifierId }.empty()

    fun hasChildren(location: Location): Boolean {
        val middle = location.middleCategoryId
        return location.minorCategoryId == null &&
            !Locations.select(Locations.id).where {
                (Locations.majorId eq location.majorCategoryId) and if (middle == null) {
                    Locations.middleId.isNotNull() or Locations.minorId.isNotNull()
                } else {
                    (Locations.middleId eq middle) and Locations.minorId.isNotNull()
                }
            }.empty()
    }

    fun delete(identifierId: UUID) {
        Locations.deleteWhere { Locations.id eq identifierId }
    }

    private fun locationInfo(row: ResultRow): Location = Location(
        identifierId = row[Locations.id],
        majorCategoryId = row[Locations.majorId],
        middleCategoryId = row[Locations.middleId],
        minorCategoryId = row[Locations.minorId],
        name = row[Locations.name],
        identifier = row[Locations.identifier],
        createdAt = row[Locations.createdAt],
        updatedAt = row[Locations.updatedAt],
    )
}
