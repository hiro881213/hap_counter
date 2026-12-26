package com.example.hapcounter.controller

import com.example.hapcounter.api.AdminDbTablesApi
import com.example.hapcounter.service.DbTableService
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
internal class AdminDbTableController(private val service: DbTableService) : AdminDbTablesApi {
    override fun listDbTables(): ResponseEntity<List<String>> = ResponseEntity.ok(service.listNames())
}
