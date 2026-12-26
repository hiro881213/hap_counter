package com.example.hapcounter.controller

import com.example.hapcounter.api.AdminDbTablesApi
import com.example.hapcounter.api.model.DbColumnInfo
import com.example.hapcounter.model.DbColumn
import com.example.hapcounter.service.DbTableService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class AdminDbTableController(private val service: DbTableService) : AdminDbTablesApi {
    override fun listDbTables(): ResponseEntity<List<String>> = ResponseEntity.ok(service.listNames())

    override fun listDbColumns(tableName: String): ResponseEntity<List<DbColumnInfo>> =
        ResponseEntity.ok(service.listColumns(tableName).map(::columnInfo))

    private fun columnInfo(model: DbColumn): DbColumnInfo = DbColumnInfo()
        .name(model.name)
        .type(model.type)
        .enumValues(model.enumValues)
        .length(model.length)
        .nullable(model.nullable)
}
