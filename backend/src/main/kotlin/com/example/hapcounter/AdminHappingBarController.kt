package com.example.hapcounter

import com.example.hapcounter.api.AdminHappingBarsApi
import com.example.hapcounter.api.model.HappingBarInfo
import java.util.UUID
import javax.sql.DataSource
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.ResponseEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.bind.annotation.RestController

@RestController
@ConditionalOnProperty(name = ["DATABASE_URL"])
class AdminHappingBarController(dataSource: DataSource) : AdminHappingBarsApi {
    private val jdbc = JdbcClient.create(dataSource)

    override fun listHappingBars(): ResponseEntity<List<HappingBarInfo>> {
        val bars = jdbc.sql("SELECT id, name FROM happing_bar_info ORDER BY name, id")
            .query { row, _ -> HappingBarInfo(row.getObject("id", UUID::class.java), row.getString("name")) }
            .list()
        return ResponseEntity.ok(bars)
    }
}
