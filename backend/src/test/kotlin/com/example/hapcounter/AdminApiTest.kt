package com.example.hapcounter

import com.jayway.jsonpath.DocumentContext
import com.jayway.jsonpath.JsonPath
import java.nio.file.Files
import java.nio.file.Path
import java.sql.SQLException
import java.time.OffsetDateTime
import java.util.UUID
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.postgresql.ds.PGSimpleDataSource
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import tools.jackson.databind.json.JsonMapper

@EnabledIfEnvironmentVariable(named = "HAP_COUNTER_TEST_JDBC_URL", matches = ".+")
class AdminApiTest {
    private val locations = "/api/admin/locations"
    private val stores = "/api/admin/happing-bars"
    private val json = JsonMapper.builder().build()
    private val schema = "test_${UUID.randomUUID().toString().replace("-", "")}"
    private lateinit var dataSource: PGSimpleDataSource
    private lateinit var mvc: MockMvc

    @BeforeEach
    fun preparePostgres() {
        val url = System.getenv("HAP_COUNTER_TEST_JDBC_URL")
        require(Regex("""jdbc:postgresql://(postgres-test|localhost|127\.0\.0\.1)(:[0-9]+)?/hap_counter_test""").matches(url)) {
            "The test database must be a local or Compose PostgreSQL database named hap_counter_test"
        }
        dataSource = PGSimpleDataSource().apply {
            setURL(url)
            user = System.getenv("HAP_COUNTER_TEST_DB_USER")
            password = System.getenv("HAP_COUNTER_TEST_DB_PASSWORD")
            currentSchema = schema
        }
        val baseDdl = System.getenv("HAP_COUNTER_TEST_BASE_DDL").orEmpty()
        val flyway = configureFlyway(dataSource).schemas(schema)
        if (baseDdl.isNotBlank()) {
            require(Files.isDirectory(Path.of(baseDdl))) { "Base DDL directory does not exist: $baseDdl" }
            configureFlyway(dataSource).schemas(schema).locations("filesystem:$baseDdl").load().migrate()
        }
        flyway.load().migrate()
        mvc = MockMvcBuilders.standaloneSetup(
            AdminLocationController(dataSource),
            AdminHappingBarController(dataSource),
        ).build()
    }

    @AfterEach
    fun removeTestSchema() {
        if (::dataSource.isInitialized) {
            JdbcClient.create(dataSource).sql("DROP SCHEMA IF EXISTS $schema CASCADE").update()
        }
    }

    @Test
    fun `analytics results enforce store and status constraints`() {
        dataSource.connection.use { connection ->
            connection.createStatement().use { statement ->
                val barId = UUID.randomUUID()
                statement.executeUpdate("INSERT INTO happing_bar_info (id, name) VALUES ('$barId', 'テスト店舗')")

                statement.executeQuery(
                    """
                    INSERT INTO bbs_analytics_result (id, bar_id, result_status)
                    VALUES (gen_random_uuid(), '$barId', 'PENDING')
                    RETURNING created_at IS NOT NULL AND last_executed_at IS NULL
                    """.trimIndent()
                ).use { row ->
                    assertTrue(row.next())
                    assertTrue(row.getBoolean(1))
                }

                val invalidStatus = assertThrows(SQLException::class.java) {
                    statement.executeUpdate(
                        "INSERT INTO bbs_analytics_result (id, bar_id, result_status) " +
                            "VALUES (gen_random_uuid(), '$barId', 'UNKNOWN')"
                    )
                }
                assertEquals("22P02", invalidStatus.sqlState)

                val missingStore = assertThrows(SQLException::class.java) {
                    statement.executeUpdate(
                        "INSERT INTO bbs_analytics_result (id, bar_id, result_status) " +
                            "VALUES (gen_random_uuid(), gen_random_uuid(), 'PENDING')"
                    )
                }
                assertEquals("23503", missingStore.sqlState)
            }
        }
    }

    @Test
    fun `records successful and failed BBS attempts for the eligible store`() {
        val created = mvc.perform(jsonRequest(post(stores), "name" to "対象店舗", "identifier" to "RED_DRAGON_HONTEN"))
            .andExpect(status().isCreated).andReturn().response.contentAsString
        val id = JsonPath.parse(created).read<String>("$.id")
        val otherId = createStore("対象外店舗").read<String>("$.id")
        val results = "$stores/$id/bbs-analytics-results"

        for (result in listOf("SUCCESS", "ERROR")) {
            mvc.perform(jsonRequest(post(results), "resultStatus" to result)).andExpect(status().isCreated)
        }
        mvc.perform(jsonRequest(post(results), "resultStatus" to "PENDING")).andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(post(results))).andExpect(status().isBadRequest)
        for (missingId in listOf(otherId, UUID.randomUUID().toString())) {
            mvc.perform(jsonRequest(post("$stores/$missingId/bbs-analytics-results"), "resultStatus" to "ERROR"))
                .andExpect(status().isNotFound)
        }

        val saved = JdbcClient.create(dataSource).sql(
            """
            SELECT id, bar_id, result_status, last_executed_at, created_at
            FROM bbs_analytics_result ORDER BY result_status
            """.trimIndent(),
        ).query { row, _ ->
            assertEquals(UUID.fromString(id), row.getObject("bar_id", UUID::class.java))
            assertEquals(row.getObject("created_at", OffsetDateTime::class.java),
                row.getObject("last_executed_at", OffsetDateTime::class.java))
            row.getObject("id", UUID::class.java) to row.getString("result_status")
        }.list()
        assertEquals(listOf("SUCCESS", "ERROR"), saved.map { it.second })
        assertEquals(2, saved.map { it.first }.toSet().size)
    }

    @Test
    fun `successful BBS analysis keeps only the new result for its store`() {
        val storeId = UUID.fromString(createStore("対象店舗").read<String>("$.id"))
        val otherId = UUID.fromString(createStore("別店舗").read<String>("$.id"))
        val jdbc = JdbcClient.create(dataSource)
        jdbc.sql("UPDATE happing_bar_info SET identifier = 'RED_DRAGON_HONTEN' WHERE id = :id")
            .param("id", storeId).update()
        jdbc.sql(
            """
            INSERT INTO bbs_analytics_result (id, bar_id, last_executed_at, result_status)
            VALUES (gen_random_uuid(), :id, CURRENT_TIMESTAMP, 'SUCCESS'),
                   (gen_random_uuid(), :id, NULL, 'PENDING'),
                   (gen_random_uuid(), :otherId, NULL, 'PENDING')
            """.trimIndent(),
        ).param("id", storeId).param("otherId", otherId).update()

        val endpoint = "$stores/$storeId/bbs-analytics-results"
        mvc.perform(jsonRequest(post(endpoint), "resultStatus" to "ERROR")).andExpect(status().isCreated)
        assertEquals(3, jdbc.sql("SELECT count(*) FROM bbs_analytics_result WHERE bar_id = :id")
            .param("id", storeId).query(Int::class.java).single())

        val previousSuccessId = jdbc.sql("SELECT id FROM bbs_analytics_result WHERE bar_id = :id AND result_status = 'SUCCESS'")
            .param("id", storeId).query(UUID::class.java).single()
        mvc.perform(jsonRequest(post(endpoint), "resultStatus" to "SUCCESS")).andExpect(status().isCreated)

        val remaining = jdbc.sql("SELECT id, bar_id, result_status FROM bbs_analytics_result")
            .query { row, _ ->
                val barId = row.getObject("bar_id", UUID::class.java)
                if (barId == storeId) assertTrue(previousSuccessId != row.getObject("id", UUID::class.java))
                barId to row.getString("result_status")
            }.list()
        assertEquals(2, remaining.size)
        assertEquals(mapOf(storeId to "SUCCESS", otherId to "PENDING"), remaining.toMap())

        val response = mvc.perform(get(stores)).andExpect(status().isOk).andReturn().response.contentAsString
        val entries = JsonPath.parse(response).read<List<Map<String, Any>>>("$")
        assertEquals("SUCCESS", entries.single { it["id"] == storeId.toString() }["bbsAnalyticsStatus"])
    }

    @Test
    fun `store list includes status and execution time from the latest BBS analysis`() {
        val analyzed = createStore("解析済み店舗").read<String>("$.id")
        val untouched = createStore("未実行店舗").read<String>("$.id")
        JdbcClient.create(dataSource).sql(
            """
            INSERT INTO bbs_analytics_result (id, bar_id, last_executed_at, result_status)
            VALUES (gen_random_uuid(), :storeId, TIMESTAMPTZ '2026-12-02 09:00:00+09', 'ERROR'),
                   (gen_random_uuid(), :storeId, TIMESTAMPTZ '2026-12-01 09:00:00+09', 'SUCCESS'),
                   (gen_random_uuid(), :storeId, NULL, 'PENDING')
            """.trimIndent(),
        ).param("storeId", UUID.fromString(analyzed)).update()

        val response = mvc.perform(get(stores)).andExpect(status().isOk)
            .andReturn().response.getContentAsString(Charsets.UTF_8)
        val entries = JsonPath.parse(response).read<List<Map<String, Any>>>("$")
        assertEquals(
            mapOf(analyzed to "ERROR", untouched to "PENDING"),
            entries.associate { it["id"] to it["bbsAnalyticsStatus"] },
        )
        val executionTimes = entries.associate { it["id"] to it["bbsAnalyticsLastExecutedAt"] }
        assertEquals(
            OffsetDateTime.parse("2026-12-02T00:00:00Z").toInstant(),
            OffsetDateTime.parse(executionTimes[analyzed] as String).toInstant(),
        )
        assertEquals(null, executionTimes[untouched])
    }

    @Test
    fun `deleting a store removes only its own BBS analysis results`() {
        val removed = UUID.fromString(createStore("削除する店舗").read<String>("$.id"))
        val retained = UUID.fromString(createStore("残す店舗").read<String>("$.id"))
        val jdbc = JdbcClient.create(dataSource)
        jdbc.sql(
            """
            INSERT INTO bbs_analytics_result (id, bar_id, result_status)
            VALUES (gen_random_uuid(), :removed, 'PENDING'),
                   (gen_random_uuid(), :retained, 'PENDING')
            """.trimIndent(),
        ).param("removed", removed).param("retained", retained).update()

        mvc.perform(delete("$stores/$removed")).andExpect(status().isNoContent)

        val response = mvc.perform(get(stores)).andExpect(status().isOk)
            .andReturn().response.getContentAsString(Charsets.UTF_8)
        assertEquals(listOf(retained.toString()), JsonPath.parse(response).read<List<String>>("$[*].id"))
        assertEquals(
            listOf(retained),
            jdbc.sql("SELECT bar_id FROM bbs_analytics_result").query(UUID::class.java).list(),
        )
    }

    @Test
    fun `counts district stores and rolls them up through both parent levels`() {
        val region = createLocation("関東", "Kanto")
        val major = region.read<String>("$.majorCategoryId")
        val tokyo = createLocation("東京都", "Tokyo", "majorCategoryId" to major)
        val kanagawa = createLocation("神奈川県", "Kanagawa", "majorCategoryId" to major)
        val shinjuku = createDistrict("新宿", "Shinjuku", major, tokyo)
        val ueno = createDistrict("上野", "Ueno", major, tokyo)
        val yokohama = createDistrict("横浜", "Yokohama", major, kanagawa)
        createDistrict("川崎", "Kawasaki", major, kanagawa)
        createLocation("関西", "Kansai")

        repeat(2) { createStore("新宿店舗${it + 1}", shinjuku.read("$.identifierId")) }
        createStore("上野店舗", ueno.read("$.identifierId"))
        createStore("横浜店舗", yokohama.read("$.identifierId"))
        createStore("場所未設定の店舗")

        val counts = listedLocations().associate { row -> row["identifier"] to row["storeCount"] }
        assertEquals(
            mapOf("Kanto" to 4, "Tokyo" to 3, "Kanagawa" to 1, "Shinjuku" to 2, "Ueno" to 1,
                "Yokohama" to 1, "Kawasaki" to 0, "Kansai" to 0),
            counts,
        )
    }

    @Test
    fun `rejects invalid location fields, missing parents, and duplicate identifiers`() {
        val unknownId = UUID.randomUUID()
        mvc.perform(jsonRequest(post(locations), "name" to "　", "identifier" to "Kanto"))
            .andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(post(locations), "name" to "関東", "identifier" to "Kanto1"))
            .andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(post(locations), "name" to "新宿", "identifier" to "Shinjuku",
            "middleCategoryId" to unknownId))
            .andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(post(locations), "name" to "東京都", "identifier" to "Tokyo",
            "majorCategoryId" to unknownId))
            .andExpect(status().isNotFound)
        createLocation("関東", "Kanto")
        mvc.perform(jsonRequest(post(locations), "name" to "重複", "identifier" to "Kanto"))
            .andExpect(status().isConflict)
    }

    @Test
    fun `updates location name and identifier while preserving its hierarchy and store assignment`() {
        val region = createLocation("関東", "Kanto")
        val major = region.read<String>("$.majorCategoryId")
        val prefecture = createLocation("東京都", "Tokyo", "majorCategoryId" to major)
        val district = createDistrict("新宿", "Shinjuku", major, prefecture)
        val id = district.read<String>("$.identifierId")
        createStore("新宿店舗", id)

        mvc.perform(jsonRequest(patch("$locations/$id"), "name" to "西新宿", "identifier" to "NishiShinjuku"))
            .andExpect(status().isNoContent)

        val updated = listedLocations().single { it["identifierId"] == id }
        assertEquals("西新宿", updated["name"])
        assertEquals("NishiShinjuku", updated["identifier"])
        for (field in listOf("majorCategoryId", "middleCategoryId", "minorCategoryId", "createdAt")) {
            assertEquals(district.read<String>("$.$field"), updated[field])
        }
        assertEquals(1, updated["storeCount"])
        assertTrue(OffsetDateTime.parse(updated["updatedAt"] as String)
            .isAfter(OffsetDateTime.parse(district.read("$.updatedAt"))))
    }

    @Test
    fun `rejects invalid location updates, unknown locations, and duplicate identifiers`() {
        val id = createLocation("関東", "Kanto").read<String>("$.identifierId")
        createLocation("関西", "Kansai")

        mvc.perform(jsonRequest(patch("$locations/$id"), "name" to "　", "identifier" to "Kanto"))
            .andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(patch("$locations/$id"), "name" to "関東", "identifier" to "Kanto1"))
            .andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(patch("$locations/${UUID.randomUUID()}"), "name" to "関東", "identifier" to "Kanto"))
            .andExpect(status().isNotFound)
        mvc.perform(jsonRequest(patch("$locations/$id"), "name" to "更新名", "identifier" to "Kansai"))
            .andExpect(status().isConflict)

        val unchanged = listedLocations().single { it["identifierId"] == id }
        assertEquals("関東", unchanged["name"])
        assertEquals("Kanto", unchanged["identifier"])
    }

    @Test
    fun `stores both URLs on creation and rejects URLs longer than 64 characters`() {
        val homeUrl = "https://example.com/".padEnd(64, 'h')
        val bbsUrl = "https://example.com/bbs/".padEnd(64, 'b')
        mvc.perform(jsonRequest(post(stores), "name" to "店舗", "hpHomeUrl" to homeUrl, "hpBbsUrl" to bbsUrl))
            .andExpect(status().isCreated)

        val listed = JsonPath.parse(mvc.perform(get(stores)).andExpect(status().isOk)
            .andReturn().response.contentAsString)
        assertEquals(homeUrl, listed.read<String>("\$[0].hpHomeUrl"))
        assertEquals(bbsUrl, listed.read<String>("\$[0].hpBbsUrl"))

        for (field in listOf("hpHomeUrl", "hpBbsUrl")) {
            mvc.perform(jsonRequest(post(stores), "name" to "店舗", field to "a".repeat(65)))
                .andExpect(status().isBadRequest)
        }
    }

    @Test
    fun `creates a store with an identifier and rejects invalid identifiers`() {
        val identifier = "Store_A-01"
        val created = JsonPath.parse(mvc.perform(jsonRequest(post(stores), "name" to "店舗", "identifier" to identifier))
            .andExpect(status().isCreated).andReturn().response.contentAsString)
        assertEquals(identifier, created.read<String>("$.identifier"))

        val listed = JsonPath.parse(mvc.perform(get(stores)).andExpect(status().isOk)
            .andReturn().response.contentAsString)
        assertEquals(identifier, listed.read<String>("$[0].identifier"))

        for (invalid in listOf("", "Store/01", "店舗", "a".repeat(33))) {
            mvc.perform(jsonRequest(post(stores), "name" to "店舗", "identifier" to invalid))
                .andExpect(status().isBadRequest)
        }
    }

    @Test
    fun `updates clears and preserves store identifiers`() {
        val id = createStore("店舗").read<String>("$.id")
        val endpoint = "$stores/$id"

        fun update(vararg fields: Pair<String, String>) =
            JsonPath.parse(mvc.perform(jsonRequest(put(endpoint), "name" to "店舗", *fields))
                .andExpect(status().isOk).andReturn().response.contentAsString)

        assertEquals("Store_A-01", update("identifier" to "Store_A-01").read<String>("$.identifier"))
        mvc.perform(jsonRequest(put(endpoint), "name" to "店舗", "identifier" to "Store/02"))
            .andExpect(status().isBadRequest)
        assertEquals("Store_A-01", update().read<String>("$.identifier"))
        assertEquals("Store_B-02", update("identifier" to "Store_B-02").read<String>("$.identifier"))
        val cleared = update("identifier" to "").read<Map<String, Any?>>("$")
        assertEquals(null, cleared["identifier"])
    }

    @Test
    fun `updates and clears URLs while preserving omitted values`() {
        val id = createStore("店舗").read<String>("$.id")
        val endpoint = "$stores/$id"
        val homeUrl = "https://example.com/".padEnd(64, 'h')
        val bbsUrl = "https://example.com/bbs/".padEnd(64, 'b')
        mvc.perform(jsonRequest(put(endpoint), "name" to "店舗", "hpHomeUrl" to homeUrl, "hpBbsUrl" to bbsUrl))
            .andExpect(status().isOk)
        mvc.perform(jsonRequest(put(endpoint), "name" to "店舗", "hpHomeUrl" to ""))
            .andExpect(status().isOk)
        mvc.perform(jsonRequest(put(endpoint), "name" to "店舗", "hpBbsUrl" to "a".repeat(65)))
            .andExpect(status().isBadRequest)

        val listed = JsonPath.parse(mvc.perform(get(stores)).andExpect(status().isOk)
            .andReturn().response.contentAsString)
        val store = listed.read<List<Map<String, Any?>>>("\$").single()
        assertEquals(null, store["hpHomeUrl"])
        assertEquals(bbsUrl, store["hpBbsUrl"])
    }

    @Test
    fun `updates the district when supplied and preserves it when omitted`() {
        val region = createLocation("関東", "Kanto")
        val major = region.read<String>("$.majorCategoryId")
        val prefecture = createLocation("東京都", "Tokyo", "majorCategoryId" to major)
        val district = createDistrict("新宿", "Shinjuku", major, prefecture)
        val districtId = district.read<String>("$.identifierId")
        val newDistrictId = createDistrict("上野", "Ueno", major, prefecture).read<String>("$.identifierId")
        val created = createStore("  店舗名  ", districtId)
        val storeId = created.read<String>("$.id")
        val createdAt = created.read<String>("$.createdAt")

        assertEquals("店舗名", created.read<String>("$.name"))
        assertEquals(districtId, created.read<String>("$.locationId"))
        assertEquals(createdAt, created.read<String>("$.updatedAt"))
        val updated = JsonPath.parse(mvc.perform(jsonRequest(put("$stores/$storeId"), "name" to "更新店舗"))
            .andExpect(status().isOk)
            .andReturn().response.getContentAsString(Charsets.UTF_8))

        assertEquals("更新店舗", updated.read<String>("$.name"))
        assertEquals(districtId, updated.read<String>("$.locationId"))
        assertEquals(createdAt, updated.read<String>("$.createdAt"))
        assertTrue(OffsetDateTime.parse(updated.read("$.updatedAt")).isAfter(OffsetDateTime.parse(createdAt)))

        val moved = JsonPath.parse(mvc.perform(jsonRequest(put("$stores/$storeId"),
            "name" to "移転店舗", "locationId" to newDistrictId))
            .andExpect(status().isOk)
            .andReturn().response.getContentAsString(Charsets.UTF_8))
        assertEquals("移転店舗", moved.read<String>("$.name"))
        assertEquals(newDistrictId, moved.read<String>("$.locationId"))
        assertEquals(createdAt, moved.read<String>("$.createdAt"))

        for (invalidDistrictId in listOf(region.read<String>("$.identifierId"), UUID.randomUUID().toString())) {
            mvc.perform(jsonRequest(put("$stores/$storeId"), "name" to "無効な更新", "locationId" to invalidDistrictId))
                .andExpect(status().isConflict)
        }
        mvc.perform(jsonRequest(put("$stores/$storeId"), "name" to "無効な更新", "locationId" to "not-a-uuid"))
            .andExpect(status().isBadRequest)

        val listedStore = JsonPath.parse(
            mvc.perform(get(stores)).andExpect(status().isOk).andReturn().response.getContentAsString(Charsets.UTF_8),
        )
        assertEquals(storeId, listedStore.read<String>("$[0].id"))
        assertEquals("移転店舗", listedStore.read<String>("$[0].name"))
        assertEquals(newDistrictId, listedStore.read<String>("$[0].locationId"))
        assertEquals(createdAt, listedStore.read<String>("$[0].createdAt"))
        assertEquals(moved.read<String>("$.updatedAt"), listedStore.read<String>("$[0].updatedAt"))

        mvc.perform(jsonRequest(post(stores), "name" to "地区以外", "locationId" to region.read<String>("$.identifierId")))
            .andExpect(status().isConflict)
        mvc.perform(jsonRequest(post(stores), "name" to "空白店舗", "locationId" to "not-a-uuid"))
            .andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(put("$stores/${UUID.randomUUID()}"), "name" to "未登録店舗"))
            .andExpect(status().isNotFound)
    }

    @Test
    fun `protects locations with children or assigned stores and allows deleting unreferenced rows`() {
        val region = createLocation("関東", "Kanto")
        val major = region.read<String>("$.majorCategoryId")
        val prefecture = createLocation("東京都", "Tokyo", "majorCategoryId" to major)
        val district = createDistrict("新宿", "Shinjuku", major, prefecture)
        val districtId = district.read<String>("$.identifierId")
        val storeId = createStore("新宿店舗", districtId).read<String>("$.id")

        for (location in listOf(region, prefecture, district)) {
            mvc.perform(delete("$locations/${location.read<String>("$.identifierId")}"))
                .andExpect(status().isConflict)
        }

        mvc.perform(delete("$stores/$storeId")).andExpect(status().isNoContent)
        mvc.perform(delete("$stores/$storeId")).andExpect(status().isNotFound)
        mvc.perform(delete("$locations/$districtId")).andExpect(status().isNoContent)
        mvc.perform(delete("$locations/$districtId")).andExpect(status().isNotFound)
        assertEquals(setOf("Kanto", "Tokyo"), listedLocations().map { it["identifier"] }.toSet())
        assertTrue(listedLocations().all { it["storeCount"] == 0 })
    }

    private fun createDistrict(name: String, identifier: String, major: String, prefecture: DocumentContext) =
        createLocation(name, identifier, "majorCategoryId" to major,
            "middleCategoryId" to prefecture.read<String>("$.middleCategoryId"))

    private fun createLocation(name: String, identifier: String, vararg parents: Pair<String, Any>) =
        JsonPath.parse(mvc.perform(jsonRequest(post(locations), "name" to name, "identifier" to identifier, *parents))
            .andExpect(status().isCreated)
            .andReturn().response.getContentAsString(Charsets.UTF_8))

    private fun createStore(name: String, locationId: String? = null): DocumentContext {
        val fields = if (locationId == null) arrayOf("name" to name) else arrayOf("name" to name, "locationId" to locationId)
        return JsonPath.parse(mvc.perform(jsonRequest(post(stores), *fields))
            .andExpect(status().isCreated)
            .andReturn().response.getContentAsString(Charsets.UTF_8))
    }

    private fun listedLocations(): List<Map<String, Any>> = JsonPath.read(
        mvc.perform(get(locations)).andExpect(status().isOk).andReturn().response.getContentAsString(Charsets.UTF_8),
        "$",
    )

    private fun jsonRequest(request: MockHttpServletRequestBuilder, vararg fields: Pair<String, Any>) =
        request.contentType(APPLICATION_JSON).content(json.writeValueAsBytes(mapOf(*fields)))
}
