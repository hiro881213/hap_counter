package com.example.hapcounter

import com.example.hapcounter.config.NeonDatabaseConfiguration
import com.example.hapcounter.config.configureFlyway
import com.example.hapcounter.config.pooledDataSource
import com.example.hapcounter.model.businessDate
import com.example.hapcounter.model.businessDayStart
import com.example.hapcounter.repository.AdminDatabase
import com.example.hapcounter.repository.AnalyticsResults
import com.example.hapcounter.repository.Stores
import com.example.hapcounter.service.HappingBarService
import com.jayway.jsonpath.DocumentContext
import com.jayway.jsonpath.JsonPath
import com.zaxxer.hikari.HikariDataSource
import jakarta.servlet.ServletException
import org.jetbrains.exposed.v1.core.Schema
import org.jetbrains.exposed.v1.jdbc.SchemaUtils
import org.jetbrains.exposed.v1.jdbc.insert
import org.jetbrains.exposed.v1.jdbc.insertReturning
import org.jetbrains.exposed.v1.jdbc.select
import org.jetbrains.exposed.v1.jdbc.selectAll
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.postgresql.ds.PGSimpleDataSource
import org.springframework.boot.DefaultApplicationArguments
import org.springframework.core.env.MapPropertySource
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.mock.web.MockServletContext
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext
import org.springframework.web.servlet.config.annotation.DelegatingWebMvcConfiguration
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path
import java.sql.Connection
import java.sql.PreparedStatement
import java.sql.SQLException
import java.sql.Statement
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import javax.sql.DataSource

@EnabledIfEnvironmentVariable(named = "HAP_COUNTER_TEST_JDBC_URL", matches = ".+")
class AdminApiTest {
    private val locations = "/api/admin/locations"
    private val stores = "/api/admin/happing-bars"
    private val json = JsonMapper.builder().build()
    private val schema = "test_${UUID.randomUUID().toString().replace("-", "")}"
    private lateinit var dataSource: PGSimpleDataSource
    private lateinit var pool: HikariDataSource

    /** アプリがDBに送った問い合わせごとの、自動コミットの有無 */
    private val statementAutoCommits = CopyOnWriteArrayList<Boolean>()
    private lateinit var database: AdminDatabase
    private lateinit var context: AnnotationConfigWebApplicationContext
    private lateinit var mvc: MockMvc

    @BeforeEach
    fun preparePostgres() {
        val url = System.getenv("HAP_COUNTER_TEST_JDBC_URL")
        require(
            Regex(
                """jdbc:postgresql://(postgres-test|localhost|127\.0\.0\.1)(:[0-9]+)?/hap_counter_test""",
            ).matches(url),
        ) {
            "The test database must be a local or Compose PostgreSQL database named hap_counter_test"
        }
        dataSource = PGSimpleDataSource().apply {
            setURL(url)
            user = System.getenv("HAP_COUNTER_TEST_DB_USER")
            password = System.getenv("HAP_COUNTER_TEST_DB_PASSWORD")
            currentSchema = schema
        }
        pool = pooledDataSource(recordingDataSource(dataSource))
        database = AdminDatabase(pool)
        val baseDdl = System.getenv("HAP_COUNTER_TEST_BASE_DDL").orEmpty()
        val flyway = configureFlyway(dataSource).schemas(schema)
        if (baseDdl.isNotBlank()) {
            require(Files.isDirectory(Path.of(baseDdl))) { "Base DDL directory does not exist: $baseDdl" }
            configureFlyway(dataSource).schemas(schema).locations("filesystem:$baseDdl").load().migrate()
        }
        flyway.load().migrate()
        context = AnnotationConfigWebApplicationContext().apply {
            servletContext = MockServletContext()
            environment.propertySources.addFirst(MapPropertySource("test", mapOf("DATABASE_URL" to url)))
            addBeanFactoryPostProcessor { it.registerSingleton("adminDatabase", database) }
            register(DelegatingWebMvcConfiguration::class.java, LocalValidatorFactoryBean::class.java)
            scan(
                "com.example.hapcounter.controller",
                "com.example.hapcounter.service",
                "com.example.hapcounter.repository",
            )
        }
        context.refresh()
        mvc = MockMvcBuilders.webAppContextSetup(context).build()
    }

    @AfterEach
    fun removeTestSchema() {
        if (::context.isInitialized) context.close()
        if (::database.isInitialized) {
            database.transaction { SchemaUtils.dropSchema(Schema(schema), cascade = true) }
        }
        if (::pool.isInitialized) pool.close()
    }

    private fun recordingDataSource(target: DataSource): DataSource =
        object : DataSource by target {
            override fun getConnection(): Connection {
                val connection = target.connection
                return object : Connection by connection {
                    override fun prepareStatement(sql: String): PreparedStatement = record { prepareStatement(sql) }

                    override fun prepareStatement(sql: String, keys: Int): PreparedStatement =
                        record { prepareStatement(sql, keys) }

                    override fun prepareStatement(sql: String, keys: Array<String>): PreparedStatement =
                        record { prepareStatement(sql, keys) }

                    private fun record(prepare: Connection.() -> PreparedStatement): PreparedStatement {
                        statementAutoCommits += connection.autoCommit
                        return connection.prepare()
                    }
                }
            }
        }

    @Test
    fun `read APIs send a single query without a transaction`() {
        val store = createStore("店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info (bbs_id, bar_id, bbs_internal_no, author_name, title, content, posted_at)
                    VALUES (gen_random_uuid(), '$store', 1, '投稿者', '', '', '2026-12-05 12:00+09')
                    """.trimIndent(),
                )
            }
        }
        for (url in listOf(
            locations,
            stores,
            "$stores/$store/posts?date=2026-12-05",
            "$stores/$store/excluded-authors",
            "/api/admin/analysis-error-posts?date=2026-12-05",
            "/api/admin/visit-summaries?from=2026-12-01&to=2026-12-05",
            "/api/admin/visit-summaries/live?date=2026-12-05",
            "/api/admin/db-tables",
            "/api/admin/db-tables/happing_bar_info/columns",
        )) {
            statementAutoCommits.clear()
            mvc.perform(get(url)).andExpect(status().isOk)
            assertEquals(listOf(true), statementAutoCommits.toList(), url)
        }
    }

    @Test
    fun `writes stay atomic on a connection used for reading, even after a failed read`() {
        assertThrows(IllegalStateException::class.java) {
            database.read {
                assertEquals(0L, Stores.selectAll().count())
                error("読み取りの失敗")
            }
        }
        assertEquals(1, pool.hikariPoolMXBean.totalConnections)
        assertThrows(IllegalStateException::class.java) {
            database.transaction {
                Stores.insert {
                    it[id] = UUID.randomUUID()
                    it[name] = "取り消す店舗"
                    it[bbsAnalysisEnabled] = false
                    it[postType] = "INDIVIDUAL"
                }
                error("書き込みの失敗")
            }
        }
        assertEquals(0L, database.read { Stores.selectAll().count() })
    }

    @Test
    fun `startup connectivity check succeeds against PostgreSQL`() {
        NeonDatabaseConfiguration().verifyNeonConnection(database).run(DefaultApplicationArguments())
    }

    @Test
    fun `database table list returns only the application tables of the current schema in name order`() {
        val response = mvc.perform(get("/api/admin/db-tables")).andExpect(status().isOk).andReturn().response
        assertEquals(
            listOf(
                "bbs_analytics_result",
                "bbs_author_visit_history",
                "bbs_excluded_author",
                "bbs_processed_visit",
                "bbs_visit_info",
                "event_thread",
                "happing_bar_info",
                "location_master",
                "reply_bbs_info",
                "single_bbs_info",
                "store_visitor_summary",
            ),
            JsonPath.parse(response.contentAsString).read<List<String>>("$"),
        )
    }

    @Test
    fun `database columns are listed in definition order with type, length and nullability`() {
        fun columns(table: String) = databaseColumns(table)
            .associate { it["name"] to listOf(it["type"], it["length"], it["nullable"]) }
        val stores = columns("happing_bar_info")
        assertEquals(listOf("id", "name"), stores.keys.take(2))
        assertEquals(listOf("uuid", null, false), stores["id"])
        assertEquals(listOf("character varying", 64, false), stores["name"])
        assertEquals(listOf("character varying", 32, true), stores["identifier"])
        assertEquals(listOf("boolean", null, false), stores["bbs_analysis_enabled"])
        assertEquals(listOf("bbs_post_type", null, false), stores["post_type"])
        assertEquals(listOf("timestamp with time zone", null, false), stores["created_at"])
        assertEquals(listOf("numeric", 16, false), columns("single_bbs_info")["bbs_internal_no"])
        assertEquals(listOf("integer", null, false), columns("store_visitor_summary")["male_count"])
        val histories = columns("bbs_author_visit_history")
        assertEquals(listOf("date[]", null, false), histories["visit_dates"])
        assertEquals(listOf("bbs_author_type", null, false), histories["author_type"])
    }

    @Test
    fun `database columns list enum values in definition order and leave other types empty`() {
        val values = databaseColumns("single_bbs_info").associate { it["name"] to it["enumValues"] }
        assertEquals(listOf("MAN", "WOMAN", "CAPPLE", "OTHER"), values["author_type"])
        assertEquals(listOf("ERROR", "AUTO_AI", "MANUAL", "AUTO_RULE"), values["analysis_status"])
        assertEquals(emptyList<String>(), values["author_name"])
        val stores = databaseColumns("happing_bar_info").associate { it["name"] to it["enumValues"] }
        assertEquals(listOf("INDIVIDUAL", "REPLY"), stores["post_type"])
    }

    @Test
    fun `adding the post type registers existing and new stores as individual`() {
        val upgradeSchema = "${schema}_upgrade"
        val flyway = configureFlyway(dataSource).schemas(upgradeSchema)
        try {
            flyway.target("22").load().migrate()
            dataSource.connection.use { connection ->
                connection.createStatement().use { sql ->
                    fun insertStore(name: String) = sql.executeUpdate(
                        "INSERT INTO $upgradeSchema.happing_bar_info (id, name) VALUES (gen_random_uuid(), '$name')",
                    )
                    insertStore("existing")
                    flyway.target("23").load().migrate()
                    insertStore("new")
                    val postTypes = sql.executeQuery(
                        "SELECT name, post_type FROM $upgradeSchema.happing_bar_info",
                    ).use {
                        buildMap { while (it.next()) put(it.getString(1), it.getString(2)) }
                    }
                    assertEquals(mapOf("existing" to "INDIVIDUAL", "new" to "INDIVIDUAL"), postTypes)
                }
            }
        } finally {
            database.transaction { SchemaUtils.dropSchema(Schema(upgradeSchema), cascade = true) }
        }
    }

    @Test
    fun `database columns are not found for unknown tables and the migration history`() {
        for (table in listOf("unknown", "flyway_schema_history", "pg_tables")) {
            mvc.perform(get("/api/admin/db-tables/$table/columns")).andExpect(status().isNotFound)
        }
    }

    @Test
    fun `requests reuse one connection without leaving transaction settings or failed changes behind`() {
        fun session() = pool.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeQuery("SELECT pg_backend_pid(), current_setting('default_transaction_isolation')").use {
                    assertTrue(it.next())
                    it.getInt(1) to it.getString(2)
                }
            }
        }
        val before = session()
        assertEquals("read committed", before.second)
        createLocation("関東", "Kanto")
        listedLocations()
        mvc.perform(
            jsonRequest(post(locations), "name" to "重複", "identifier" to "Kanto"),
        ).andExpect(status().isConflict)
        assertEquals(listOf("Kanto"), listedLocations().map { it["identifier"] })
        assertEquals(before, session())
        assertEquals(1, pool.hikariPoolMXBean.totalConnections)
    }

    @Test
    fun `requests recover after PostgreSQL closes an idle pooled connection`() {
        createStore("店舗")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeQuery(
                    "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity " +
                        "WHERE datname = current_database() AND pid <> pg_backend_pid()",
                ).use {
                    assertTrue(it.next())
                    assertTrue(it.getInt(1) >= 1)
                }
            }
        }
        // HikariCP は直前に使った接続の確認を省くため、待機中とみなされるまで待つ。
        Thread.sleep(600)
        mvc.perform(get(stores)).andExpect(status().isOk)
    }

    @Test
    fun `posts are filtered by store and Japan business day starting at 5am and ordered newest first`() {
        val id = UUID.fromString(createStore("店舗A").read<String>("$.id"))
        val other = UUID.fromString(createStore("店舗B").read<String>("$.id"))
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info
                        (bbs_id, bar_id, bbs_internal_no, author_name, title, content, created_at, posted_at)
                    SELECT gen_random_uuid(), bar, n, '常連', '予定', '行きます',
                           CASE WHEN n = 1 THEN ts::timestamptz ELSE '2026-12-04 00:00:00+09' END,
                           CASE WHEN n <> 1 THEN ts::timestamptz END
                    FROM (VALUES
                        ('$id'::uuid, 1, '2026-12-02 05:00:00+09'),
                        ('$id'::uuid, 9999999999999999, '2026-12-03 04:59:59+09'),
                        ('$id'::uuid, 3, '2026-12-03 05:00:00+09'),
                        ('$id'::uuid, 5, '2026-12-02 04:59:59+09'),
                        ('$other'::uuid, 4, '2026-12-02 01:00:00+00')
                    ) AS posts(bar, n, ts)
                    """.trimIndent(),
                )
            }
        }
        val response = mvc.perform(get("$stores/$id/posts?date=2026-12-02"))
            .andExpect(status().isOk).andReturn().response
        val posts = JsonPath.parse(response.contentAsByteArray.inputStream())
        assertEquals(listOf("9999999999999999", "1"), posts.read<List<String>>("$[*].internalNo"))
        assertEquals(
            OffsetDateTime.parse("2026-12-02T19:59:59Z").toInstant(),
            OffsetDateTime.parse(posts.read<String>("$[0].postedAt")).toInstant(),
        )
        assertTrue(posts.read<Map<String, Any?>>("$[1]")["postedAt"] == null)
        assertEquals("OTHER", posts.read<String>("$[0].authorType"))
        assertEquals("常連", posts.read<String>("$[0].authorName"))
        assertEquals("予定", posts.read<String>("$[0].title"))
        assertEquals("行きます", posts.read<String>("$[0].content"))
        assertEquals(
            OffsetDateTime.parse("2026-12-04T00:00:00+09:00").toInstant(),
            OffsetDateTime.parse(posts.read<String>("$[0].createdAt")).toInstant(),
        )
        val empty = mvc.perform(get("$stores/$id/posts?date=2026-12-04"))
            .andExpect(status().isOk).andReturn().response
        assertEquals("[]", empty.contentAsString)
        mvc.perform(get("$stores/$id/posts?date=invalid")).andExpect(status().isBadRequest)
        mvc.perform(get("$stores/${UUID.randomUUID()}/posts?date=2026-12-02")).andExpect(status().isNotFound)
    }

    @Test
    fun `posts are filtered by store and visit date and ordered by descending BBS number`() {
        val id = createStore("店舗").read<String>("$.id")
        val other = createStore("別店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun insert(store: String, number: Int, postedAt: String, vararg visits: String) {
                    val post = UUID.randomUUID()
                    sql.executeUpdate(
                        """
                        INSERT INTO single_bbs_info (bbs_id, bar_id, bbs_internal_no, author_name, title, content, posted_at)
                        VALUES ('$post', '$store', $number, '投稿者', '', '', '$postedAt')
                        """.trimIndent(),
                    )
                    visits.forEach {
                        sql.executeUpdate("INSERT INTO bbs_visit_info (bbs_id, visit_date) VALUES ('$post', '$it')")
                    }
                }
                insert(id, 2, "2026-12-03 12:00+09", "2026-12-05")
                insert(id, 10, "2026-12-01 12:00+09", "2026-12-05", "2026-12-06")
                insert(id, 3, "2026-12-05 12:00+09", "2026-12-04")
                insert(id, 4, "2026-12-05 13:00+09")
                insert(other, 5, "2026-12-01 12:00+09", "2026-12-05")
            }
        }
        fun search(query: String) = JsonPath.parse(
            mvc.perform(get("$stores/$id/posts?date=2026-12-05$query"))
                .andExpect(status().isOk).andReturn().response.contentAsByteArray.inputStream(),
        )
        val visited = search("&dateType=VISITED")
        assertEquals(listOf("10", "2"), visited.read<List<String>>("$[*].internalNo"))
        assertEquals(listOf("2026-12-06", "2026-12-05"), visited.read<List<String>>("$[0].visits[*].visitDate"))
        assertEquals(listOf("4", "3"), search("&dateType=POSTED").read<List<String>>("$[*].internalNo"))
        assertEquals(listOf("4", "3"), search("").read<List<String>>("$[*].internalNo"))
        mvc.perform(get("$stores/$id/posts?date=2026-12-05&dateType=invalid")).andExpect(status().isBadRequest)
    }

    @Test
    fun `reply posts are listed by posted date and by visit date`() {
        val id = createStore("店舗").read<String>("$.id")
        val other = createStore("別店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun insert(store: String, number: Int, postedAt: String, status: String?, vararg visits: String) {
                    val post = UUID.randomUUID()
                    sql.executeUpdate(
                        """
                        INSERT INTO reply_bbs_info
                            (bbs_id, bar_id, bbs_internal_no, author_name, author_type, title, content, posted_at, analysis_status)
                        VALUES ('$post', '$store', $number, '投稿者', 'WOMAN', 'Re: イベント', '行きます', '$postedAt',
                            ${status?.let { "'$it'" }})
                        """.trimIndent(),
                    )
                    visits.forEach {
                        sql.executeUpdate(
                            """
                            INSERT INTO bbs_visit_info (reply_bbs_id, visit_date, male_count, female_count)
                            VALUES ('$post', '$it', 0, 1)
                            """.trimIndent(),
                        )
                    }
                }
                // イベントの前日に投稿した返信は、来店日が投稿日付と異なる。
                insert(id, 9, "2026-12-05 04:59:59+09", "AUTO_RULE", "2026-12-05")
                insert(id, 10, "2026-12-04 05:00+09", "ERROR")
                insert(id, 11, "2026-12-05 05:00+09", "AUTO_RULE", "2026-12-05")
                insert(other, 12, "2026-12-04 12:00+09", "AUTO_RULE", "2026-12-05")
                sql.executeUpdate(
                    """
                    WITH thread AS (
                        INSERT INTO event_thread (bar_id, visit_date, bbs_internal_no) VALUES ('$id', '2026-12-06', 1)
                        RETURNING thread_id
                    )
                    UPDATE reply_bbs_info SET parent_thread_id = thread_id FROM thread WHERE bbs_internal_no IN (10, 11)
                    """.trimIndent(),
                )
            }
        }
        fun search(date: String, type: String) = JsonPath.parse(
            mvc.perform(get("$stores/$id/posts?date=$date&dateType=$type"))
                .andExpect(status().isOk).andReturn().response.contentAsByteArray.inputStream(),
        )
        val posted = search("2026-12-04", "POSTED")
        assertEquals(listOf("9", "10"), posted.read<List<String>>("$[*].internalNo"))
        assertEquals(listOf("AUTO_RULE", "ERROR"), posted.read<List<String>>("$[*].analysisStatus"))
        assertEquals("WOMAN", posted.read<String>("$[0].authorType"))
        assertEquals("Re: イベント", posted.read<String>("$[0].title"))
        assertEquals(listOf("2026-12-05"), posted.read<List<String>>("$[0].visits[*].visitDate"))
        assertEquals(listOf(1), posted.read<List<Int>>("$[0].visits[*].femaleCount"))
        assertEquals(emptyList<Any>(), posted.read<List<Any>>("$[1].visits"))
        val visited = search("2026-12-05", "VISITED")
        assertEquals(listOf("11", "9"), visited.read<List<String>>("$[*].internalNo"))
        // イベントへの返信だけ、来店情報の有無にかかわらずイベントの来店日を返す。
        fun eventDates(posts: DocumentContext) = posts.read<List<Map<String, Any?>>>("$").map { it["eventDate"] }
        assertEquals(listOf(null, "2026-12-06"), eventDates(posted))
        assertEquals(listOf("2026-12-06", null), eventDates(visited))
        assertEquals(listOf("11"), search("2026-12-05", "POSTED").read<List<String>>("$[*].internalNo"))
        assertEquals(emptyList<Any>(), search("2026-12-04", "VISITED").read<List<Any>>("$"))
    }

    @Test
    fun `visit summary totals saved counts for the store and visit date`() {
        val id = createStore("店舗").read<String>("$.id")
        val other = createStore("別店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.insertPost(id, 1, "'2026-12-05', 1, 2, 0", "'2026-12-06', 9, 9, 9")
                sql.insertPost(id, 2, "'2026-12-05', 3, 0, 4")
                sql.insertPost(id, 3)
                sql.insertPost(other, 4, "'2026-12-05', 7, 7, 7")
            }
        }
        fun counts(date: String): List<Any> {
            val json = JsonPath.parse(
                mvc.perform(get("$stores/$id/visit-summary?date=$date"))
                    .andExpect(status().isOk).andReturn().response.contentAsString,
            )
            return listOf("visitDate", "maleCount", "femaleCount", "unknownGenderCount").map { json.read<Any>("$.$it") }
        }
        assertEquals(listOf<Any>("2026-12-05", 4, 2, 4), counts("2026-12-05"))
        assertEquals(listOf<Any>("2026-12-07", 0, 0, 0), counts("2026-12-07"))
        mvc.perform(get("$stores/$id/visit-summary?date=invalid")).andExpect(status().isBadRequest)
        mvc.perform(get("$stores/${UUID.randomUUID()}/visit-summary?date=2026-12-05")).andExpect(status().isNotFound)
    }

    @Test
    fun `live visits total the saved counts of every store for the visit date without aggregation`() {
        val id = createStore("店舗").read<String>("$.id")
        val other = createStore("別店舗").read<String>("$.id")
        createStore("来店なし")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.insertPost(id, 1, "'2026-12-05', 1, 2, 0", "'2026-12-06', 9, 9, 9")
                sql.insertPost(id, 2, "'2026-12-05', 3, 0, 4")
                sql.insertPost(other, 3, "'2026-12-05', 7, 6, 5")
                // 集計テーブルに残っている古い人数は使わない。
                sql.executeUpdate(
                    """
                    INSERT INTO store_visitor_summary (bar_id, visit_date, male_count, female_count, unknown_gender_count)
                    VALUES ('$id', '2026-12-05', 99, 99, 99)
                    """.trimIndent(),
                )
            }
        }
        fun live(date: String): Set<List<Any>> = JsonPath.parse(
            mvc.perform(get("/api/admin/visit-summaries/live?date=$date"))
                .andExpect(status().isOk).andReturn().response.contentAsString,
        ).read<List<Map<String, Any>>>("$").map { row ->
            listOf("storeId", "visitDate", "maleCount", "femaleCount", "unknownGenderCount").map(row::getValue)
        }.toSet()

        val onFifth = setOf(listOf<Any>(id, "2026-12-05", 4, 2, 4), listOf<Any>(other, "2026-12-05", 7, 6, 5))
        assertEquals(onFifth, live("2026-12-05"))
        // 集計で投稿が来店履歴に移って削除されても、人数は変わらない。
        mvc.perform(post("/api/admin/visit-summaries?from=2026-12-05&to=2026-12-05&storeId=$id"))
            .andExpect(status().isNoContent)
        assertEquals(onFifth, live("2026-12-05"))
        assertEquals(emptySet<List<Any>>(), live("2026-12-07"))
        mvc.perform(get("/api/admin/visit-summaries/live")).andExpect(status().isBadRequest)
        mvc.perform(get("/api/admin/visit-summaries/live?date=invalid")).andExpect(status().isBadRequest)
    }

    @Test
    fun `store visit summaries return the rows saved in the visitor summary table within the date range`() {
        val id = createStore("店舗").read<String>("$.id")
        val other = createStore("別店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO store_visitor_summary (bar_id, visit_date, male_count, female_count, unknown_gender_count)
                    VALUES ('$id', '2026-12-05', 4, 2, 4), ('$id', '2026-12-06', 9, 9, 9), ('$other', '2026-12-05', 7, 7, 7)
                    """.trimIndent(),
                )
                // 投稿の来店情報は、集計テーブルに保存されるまで含めない。
                sql.insertPost(other, 1, "'2026-12-05', 1, 0, 0", "'2026-12-07', 1, 0, 0")
            }
        }

        // 開始日と終了日の両方を含める。
        fun summaries(from: String, to: String): Set<List<Any>> {
            val json = JsonPath.parse(
                mvc.perform(get("/api/admin/visit-summaries?from=$from&to=$to"))
                    .andExpect(status().isOk).andReturn().response.contentAsString,
            )
            return json.read<List<Map<String, Any>>>("$").map { row ->
                listOf("storeId", "visitDate", "maleCount", "femaleCount", "unknownGenderCount").map(row::getValue)
            }.toSet()
        }
        val onFifth = setOf(listOf<Any>(id, "2026-12-05", 4, 2, 4), listOf<Any>(other, "2026-12-05", 7, 7, 7))
        val onSixth = setOf(listOf<Any>(id, "2026-12-06", 9, 9, 9))
        assertEquals(onFifth + onSixth, summaries("2026-12-05", "2026-12-06"))
        assertEquals(onFifth, summaries("2026-11-29", "2026-12-05"))
        assertEquals(onSixth, summaries("2026-12-06", "2026-12-12"))
        assertEquals(emptySet<List<Any>>(), summaries("2026-12-07", "2026-12-13"))
        mvc.perform(get("/api/admin/visit-summaries?from=2026-12-05")).andExpect(status().isBadRequest)
        mvc.perform(get("/api/admin/visit-summaries?from=invalid&to=2026-12-05")).andExpect(status().isBadRequest)
    }

    @Test
    fun `aggregating visits replaces the summaries of the given stores within the date range`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        fun aggregate() = mvc.perform(
            post("/api/admin/visit-summaries?from=2026-12-05&to=2026-12-06&storeId=$first&storeId=$second"),
        )
            .andExpect(status().isNoContent)
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun saved() = sql.executeQuery(
                    """
                    SELECT bar_id, visit_date, male_count, female_count, unknown_gender_count FROM store_visitor_summary
                    """.trimIndent(),
                ).use { rows ->
                    generateSequence { if (rows.next()) (1..5).map { rows.getString(it) } else null }.toSet()
                }
                sql.insertPost(first, 1, "'2026-12-04', 8, 8, 8", "'2026-12-05', 1, 2, 0", "'2026-12-07', 9, 9, 9")
                sql.insertPost(first, 2, "'2026-12-05', 3, 0, 4")
                sql.insertPost(second, 3, "'2026-12-06', 7, 7, 7")
                // 期間外の集計は変更しない。
                sql.executeUpdate(
                    "INSERT INTO store_visitor_summary (bar_id, visit_date) VALUES ('$first', '2026-12-04')",
                )

                val outside = listOf(first, "2026-12-04", "0", "0", "0")
                aggregate()
                assertEquals(
                    setOf(
                        outside,
                        listOf(first, "2026-12-05", "4", "2", "4"),
                        listOf(second, "2026-12-06", "7", "7", "7"),
                    ),
                    saved(),
                )

                // 集計した投稿は削除されるが、集計し直しても人数は減らず、増えた来店人数だけを反映する。
                sql.insertPost(first, 4, "'2026-12-05', 1, 0, 0")
                val second6th = listOf(second, "2026-12-06", "7", "7", "7")
                repeat(2) {
                    aggregate()
                    assertEquals(setOf(outside, listOf(first, "2026-12-05", "5", "2", "4"), second6th), saved())
                }
                // 集計と同時に動いたBBS解析が処理済みの投稿を登録し直しても、二重に数えずに削除する。
                sql.insertPost(second, 3, "'2026-12-06', 7, 7, 7")
                aggregate()
                assertEquals(setOf(outside, listOf(first, "2026-12-05", "5", "2", "4"), second6th), saved())
                sql.executeQuery("SELECT 1 FROM single_bbs_info").use { assertFalse(it.next()) }
                // 投稿がすべて削除されても、BBS解析を続きから始められる。
                val list = mvc.perform(get(stores)).andExpect(status().isOk).andReturn().response.contentAsString
                assertEquals(listOf(true, true), JsonPath.read<List<Boolean>>(list, "$[*].hasBbsPosts"))
                // 来店情報がなくなった日の集計は消す。
                sql.executeUpdate("DELETE FROM bbs_processed_visit WHERE bar_id = '$second'")
                aggregate()
                assertEquals(setOf(outside, listOf(first, "2026-12-05", "5", "2", "4")), saved())
            }
        }
        listOf(
            "from=2026-12-05&storeId=$first",
            "from=invalid&to=2026-12-06&storeId=$first",
            // 店舗の指定がないときに、全店舗を対象にしない。
            "from=2026-12-05&to=2026-12-06",
            "from=2026-12-05&to=2026-12-06&storeId=invalid",
        ).forEach { mvc.perform(post("/api/admin/visit-summaries?$it")).andExpect(status().isBadRequest) }
    }

    @Test
    fun `aggregating leaves the summaries, posts and histories of other stores unchanged`() {
        val target = createStore("関西の店舗").read<String>("$.id")
        val other = createStore("関東の店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun rows(query: String) = sql.executeQuery(query).use { rows ->
                    generateSequence {
                        if (rows.next()) (1..rows.metaData.columnCount).map { rows.getString(it) } else null
                    }.toList()
                }
                sql.insertPost(target, 1, "'2026-12-05', 1, 0, 0", author = "A")
                sql.insertPost(other, 2, "'2026-12-05', 2, 0, 0", author = "A")
                // 処理済みの投稿が再び登録されていても、対象外の店舗では削除しない。
                sql.insertPost(other, 3, "'2026-12-05', 3, 0, 0", author = "B")
                sql.executeUpdate(
                    """
                    INSERT INTO bbs_processed_visit (bar_id, bbs_internal_no, visit_date, male_count, female_count, unknown_gender_count)
                    VALUES ('$other', 3, '2026-12-05', 3, 0, 0)
                    """.trimIndent(),
                )
                sql.executeUpdate(
                    """
                    INSERT INTO store_visitor_summary (bar_id, visit_date, male_count, female_count, unknown_gender_count)
                    VALUES ('$target', '2026-12-05', 9, 9, 9), ('$other', '2026-12-05', 9, 9, 9)
                    """.trimIndent(),
                )

                mvc.perform(post("/api/admin/visit-summaries?from=2026-12-05&to=2026-12-05&storeId=$target"))
                    .andExpect(status().isNoContent)
                assertEquals(
                    setOf(listOf(target, "1", "0", "0"), listOf(other, "9", "9", "9")),
                    rows(
                        "SELECT bar_id, male_count, female_count, unknown_gender_count FROM store_visitor_summary",
                    ).toSet(),
                )
                assertEquals(
                    listOf(listOf(other, "2"), listOf(other, "3")),
                    rows("SELECT bar_id, bbs_internal_no FROM single_bbs_info ORDER BY bbs_internal_no"),
                )
                assertEquals(
                    listOf(listOf(target, "A")),
                    rows("SELECT bar_id, author_name FROM bbs_author_visit_history"),
                )
            }
        }
    }

    @Test
    fun `visits of reply posts are totaled with the other visits and stay the same when aggregated again`() {
        val reply = createStore("返信型").read<String>("$.id")
        val single = createStore("個別型").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun insertReply(number: Int, vararg visits: String) {
                    val post = UUID.randomUUID()
                    sql.executeUpdate(
                        """
                        INSERT INTO reply_bbs_info (bbs_id, bar_id, bbs_internal_no, author_name, title, content)
                        VALUES ('$post', '$reply', $number, '投稿者', '', '')
                        """.trimIndent(),
                    )
                    visits.forEach {
                        sql.executeUpdate(
                            """
                            INSERT INTO bbs_visit_info
                                (reply_bbs_id, visit_date, male_count, female_count, unknown_gender_count)
                            VALUES ('$post', $it)
                            """.trimIndent(),
                        )
                    }
                }
                insertReply(1, "'2026-12-05', 1, 2, 0", "'2026-12-06', 9, 8, 7")
                insertReply(2, "'2026-12-05', 3, 0, 4")
                insertReply(3)
                sql.insertPost(single, 1, "'2026-12-05', 7, 6, 5")
            }
        }
        fun read(url: String) = JsonPath.parse(
            mvc.perform(get(url)).andExpect(status().isOk).andReturn().response.contentAsString,
        )
        val keys = listOf("storeId", "visitDate", "maleCount", "femaleCount", "unknownGenderCount")
        fun rows(url: String) = read(url).read<List<Map<String, Any>>>("$").map { keys.map(it::getValue) }.toSet()
        val onFifth = setOf(listOf<Any>(reply, "2026-12-05", 4, 2, 4), listOf<Any>(single, "2026-12-05", 7, 6, 5))
        val onSixth = listOf<Any>(reply, "2026-12-06", 9, 8, 7)
        fun checkLive() {
            assertEquals(
                listOf(4, 2, 4),
                read("$stores/$reply/visit-summary?date=2026-12-05").let { json ->
                    keys.drop(2).map { json.read<Int>("$.$it") }
                },
            )
            assertEquals(onFifth, rows("/api/admin/visit-summaries/live?date=2026-12-05"))
        }
        checkLive()
        repeat(2) {
            mvc.perform(post("/api/admin/visit-summaries?from=2026-12-05&to=2026-12-06&storeId=$reply&storeId=$single"))
                .andExpect(status().isNoContent)
            assertEquals(onFifth.plusElement(onSixth), rows("/api/admin/visit-summaries?from=2026-12-05&to=2026-12-06"))
            checkLive()
        }
    }

    @Test
    fun `aggregating moves past visits to the author histories and deletes only the processed posts`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        val service = context.getBean(HappingBarService::class.java)
        fun aggregate(now: String = "2026-12-23T12:00:00+09:00") = service.aggregateVisits(
            LocalDate.parse("2026-12-16"),
            LocalDate.parse("2026-12-22"),
            listOf(first, second).map(UUID::fromString),
            OffsetDateTime.parse(now).toInstant(),
        )
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun rows(query: String) = sql.executeQuery(query).use { rows ->
                    generateSequence {
                        if (rows.next()) (1..rows.metaData.columnCount).map { rows.getString(it) } else null
                    }.toList()
                }
                fun insert(store: String, number: Int, author: String, vararg visits: String) {
                    sql.insertPost(store, number, *visits.map { "'$it', 1, 0, 0" }.toTypedArray(), author = author)
                }
                fun posts() = rows("SELECT bbs_internal_no FROM single_bbs_info ORDER BY 1").map { it.single() }
                fun histories(store: String) = rows(
                    """
                    SELECT author_name, page, array_to_string(visit_dates, ',') FROM bbs_author_visit_history
                    WHERE bar_id = '$store' ORDER BY author_name COLLATE "C", page
                    """.trimIndent(),
                )
                fun history(name: String, page: Int, vararg dates: String) =
                    listOf(name, page.toString(), dates.joinToString(","))
                val november = (1..9).map { "2026-11-0$it" }.toTypedArray()

                sql.executeUpdate(
                    """
                    INSERT INTO bbs_author_visit_history (bar_id, author_name, page, visit_dates) VALUES
                    ('$first', 'B', 1, '{${november.joinToString(",")}}'),
                    ('$first', 'C', 1, '{${november.joinToString(",")},2026-11-10}'),
                    ('$first', 'C', 2, '{2026-11-11}'),
                    ('$first', 'D', 1, '{${november.joinToString(",")},2026-11-10}')
                    """.trimIndent(),
                )
                val savedId = rows("SELECT id FROM bbs_author_visit_history WHERE author_name = 'B'")
                insert(first, 1, "A", "2026-12-21") // 新規の投稿者
                insert(first, 2, " A　", "2026-12-20") // 前後の空白は同じ投稿者とみなす
                insert(first, 3, "A", "2026-12-21") // 同じ日の別の投稿
                insert(first, 4, "B", "2026-12-20") // 10件目を追記し、
                insert(first, 5, "B", "2026-12-21") // 残りを次のページに登録する
                insert(first, 6, "C", "2026-11-01") // 前のページに登録済みの来店日
                insert(first, 7, "C", "2026-12-21")
                insert(first, 8, "D", "2026-12-21") // 最後のページが10件に達している
                insert(second, 9, "A", "2026-12-19") // 別の店舗
                insert(first, 10, "単独男性", "2026-12-21")
                insert(second, 11, "単独女性", "2026-12-21")
                insert(first, 12, "　", "2026-12-21")
                insert(first, 13, "A", "2026-12-23") // 今日の来店
                insert(first, 14, "A", "2026-12-24") // 明日以降の来店
                insert(first, 15, "A", "2026-12-22", "2026-12-23") // 今日の来店を含む
                insert(first, 16, "A") // 来店日が未登録
                aggregate()

                val expected = listOf(
                    history("A", 1, "2026-12-20", "2026-12-21"),
                    history("B", 1, *november, "2026-12-20"),
                    history("B", 2, "2026-12-21"),
                    history("C", 1, *november, "2026-11-10"),
                    history("C", 2, "2026-11-11", "2026-12-21"),
                    history("D", 1, *november, "2026-11-10"),
                    history("D", 2, "2026-12-21"),
                )
                assertEquals(expected, histories(first))
                assertEquals(listOf(history("A", 1, "2026-12-19")), histories(second))
                assertEquals(
                    savedId,
                    rows("SELECT id FROM bbs_author_visit_history WHERE author_name = 'B' AND page = 1"),
                )
                assertEquals(listOf("13", "14", "15", "16"), posts())
                // 来店履歴に登録しない投稿も、人数には数える。
                assertEquals(
                    listOf(listOf("7")),
                    rows(
                        "SELECT male_count FROM store_visitor_summary WHERE bar_id = '$first' AND visit_date = '2026-12-21'",
                    ),
                )

                // 店舗の画面には、削除した投稿の人数も含めて表示する。
                val summary = mvc.perform(get("$stores/$first/visit-summary?date=2026-12-21"))
                    .andExpect(status().isOk).andReturn().response.contentAsString
                assertEquals(7, JsonPath.read(summary, "$.maleCount"))
                mvc.perform(delete("$stores/$second")).andExpect(status().isNoContent)

                // 営業日は日本時間の5:00に切り替わる。
                aggregate("2026-12-24T04:59:59+09:00")
                assertEquals(expected, histories(first))
                assertEquals(listOf("13", "14", "15", "16"), posts())
                aggregate("2026-12-24T05:00:00+09:00")
                assertEquals(
                    history("A", 1, "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"),
                    histories(first).first(),
                )
                assertEquals(listOf("14", "16"), posts())
            }
        }
    }

    @Test
    fun `aggregating moves past reply posts to the author histories and deletes past event threads without replies`() {
        val id = createStore("返信型").read<String>("$.id")
        val other = createStore("対象外").read<String>("$.id")
        val service = context.getBean(HappingBarService::class.java)
        fun aggregate(now: String) = service.aggregateVisits(
            LocalDate.parse("2026-12-16"),
            LocalDate.parse("2026-12-22"),
            listOf(UUID.fromString(id)),
            OffsetDateTime.parse(now).toInstant(),
        )
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun rows(query: String) = sql.executeQuery(query).use { rows ->
                    generateSequence {
                        if (rows.next()) (1..rows.metaData.columnCount).map { rows.getString(it) } else null
                    }.toList()
                }
                fun thread(store: String, number: Int, date: String) = UUID.randomUUID().also {
                    sql.executeUpdate(
                        """
                        INSERT INTO event_thread (thread_id, bar_id, visit_date, bbs_internal_no)
                        VALUES ('$it', '$store', '$date', $number)
                        """.trimIndent(),
                    )
                }
                fun reply(number: Int, thread: UUID?, visit: String?, status: String = "AUTO_RULE") {
                    val post = UUID.randomUUID()
                    sql.executeUpdate(
                        """
                        INSERT INTO reply_bbs_info
                            (bbs_id, bar_id, bbs_internal_no, author_name, author_type, title, content, analysis_status,
                             parent_thread_id)
                        VALUES ('$post', '$id', $number, '花子', 'WOMAN', '', '', '$status', ${thread?.let { "'$it'" }})
                        """.trimIndent(),
                    )
                    if (visit != null) {
                        sql.executeUpdate(
                            "INSERT INTO bbs_visit_info (reply_bbs_id, visit_date, female_count) VALUES ('$post', '$visit', 1)",
                        )
                    }
                }
                fun posts() = rows("SELECT bbs_internal_no FROM reply_bbs_info ORDER BY 1").map { it.single() }
                fun threads() = rows("SELECT bbs_internal_no FROM event_thread ORDER BY 1").map { it.single() }
                fun histories() = rows(
                    "SELECT author_name, author_type, array_to_string(visit_dates, ',') FROM bbs_author_visit_history",
                )
                fun women(date: String) = JsonPath.read<Int>(
                    mvc.perform(get("$stores/$id/visit-summary?date=$date")).andReturn().response.contentAsString,
                    "$.femaleCount",
                )

                val past = thread(id, 1, "2026-12-21")
                val unresolved = thread(id, 2, "2026-12-21") // 要確認の返信が残っている
                val latest = thread(id, 3, "2026-12-22")
                thread(id, 4, "2026-12-20") // 返信がない
                thread(other, 5, "2026-12-21") // 集計の対象外の店舗
                reply(11, past, "2026-12-21")
                reply(12, unresolved, "2026-12-21")
                reply(13, unresolved, null, "ERROR")
                reply(14, latest, "2026-12-22")
                reply(15, null, "2026-12-20") // 通常の投稿
                sql.insertPost(id, 16, "'2026-12-19', 0, 1, 0", author = "花子", type = "WOMAN")

                // 来店日は日本時間の5:00に過ぎる。
                aggregate("2026-12-23T04:59:59+09:00")
                assertEquals(listOf(listOf("花子", "WOMAN", "2026-12-19,2026-12-20,2026-12-21")), histories())
                assertEquals(listOf("13", "14"), posts())
                assertEquals(listOf("2", "3", "5"), threads())
                assertEquals(2, women("2026-12-21"))

                // 集計と同時に動いたBBS解析が処理済みの返信を登録し直しても、二重に数えずに削除する。
                reply(11, null, "2026-12-21")
                repeat(2) {
                    aggregate("2026-12-23T05:00:00+09:00")
                    assertEquals(
                        listOf(listOf("花子", "WOMAN", "2026-12-19,2026-12-20,2026-12-21,2026-12-22")),
                        histories(),
                    )
                    assertEquals(listOf("13"), posts())
                    assertEquals(listOf("2", "5"), threads())
                    assertEquals(listOf(2, 1), listOf("2026-12-21", "2026-12-22").map(::women))
                }

                // 残っていた返信がなくなれば、次の集計でスレッドも削除する。
                sql.executeUpdate("DELETE FROM reply_bbs_info")
                aggregate("2026-12-23T05:00:00+09:00")
                assertEquals(listOf("5"), threads())
            }
        }
    }

    @Test
    fun `aggregating keeps separate histories for authors with the same name but different types`() {
        val id = createStore("店舗").read<String>("$.id")
        val service = context.getBean(HappingBarService::class.java)
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                var number = 0
                fun insert(author: String, type: String, visit: String) {
                    sql.insertPost(id, ++number, "'$visit', 1, 0, 0", author = author, type = type)
                }
                fun aggregate(): List<String> {
                    service.aggregateVisits(
                        LocalDate.parse("2026-12-16"),
                        LocalDate.parse("2026-12-22"),
                        listOf(UUID.fromString(id)),
                        Instant.parse("2026-12-23T03:00:00Z"),
                    )
                    return sql.executeQuery(
                        """
                        SELECT concat_ws(' ', author_name, author_type, page, array_to_string(visit_dates, ','))
                        FROM bbs_author_visit_history ORDER BY author_name COLLATE "C", author_type, page
                        """.trimIndent(),
                    ).use { rows ->
                        generateSequence { if (rows.next()) rows.getString(1) else null }.toList()
                    }
                }
                val fullPage = ((1..9).map { "2026-11-0$it" } + "2026-11-10").joinToString(",")
                sql.executeUpdate(
                    """
                    INSERT INTO bbs_author_visit_history (bar_id, author_name, author_type, page, visit_dates) VALUES
                    ('$id', 'A', 'MAN', 1, '{$fullPage}'), ('$id', 'A', 'WOMAN', 1, '{2026-12-01}')
                    """.trimIndent(),
                )
                insert("A", "MAN", "2026-12-20") // 男性のページだけが10件に達している
                insert("A", "WOMAN", "2026-12-20") // 同じ日でも、それぞれに登録する
                insert("A", "OTHER", "2026-12-20")
                insert("A", "WOMAN", "2026-11-01") // 男性にだけ登録済みの来店日
                insert("B", "CAPPLE", "2026-12-21")
                val expected = listOf(
                    "A MAN 1 $fullPage",
                    "A MAN 2 2026-12-20",
                    "A WOMAN 1 2026-12-01,2026-11-01,2026-12-20",
                    "A OTHER 1 2026-12-20",
                    "B CAPPLE 1 2026-12-21",
                )
                assertEquals(expected, aggregate())

                insert("A", "MAN", "2026-12-20")
                insert("B", "CAPPLE", "2026-12-22")
                assertEquals(expected.dropLast(1) + "B CAPPLE 1 2026-12-21,2026-12-22", aggregate())
            }
        }
    }

    @Test
    fun `a failure while saving the histories keeps the posts and the previous summaries`() {
        val id = createStore("店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun count(table: String) = sql.executeQuery("SELECT count(*) FROM $table").use {
                    it.next()
                    it.getInt(1)
                }
                sql.insertPost(id, 1, "'2026-12-05', 1, 0, 0")
                sql.executeUpdate("ALTER TABLE bbs_author_visit_history ADD CONSTRAINT test_reject CHECK (page > 1)")
                assertThrows(ServletException::class.java) {
                    mvc.perform(post("/api/admin/visit-summaries?from=2026-12-05&to=2026-12-05&storeId=$id"))
                }
                assertEquals(
                    listOf(1, 0, 0, 0),
                    listOf(
                        "single_bbs_info",
                        "store_visitor_summary",
                        "bbs_author_visit_history",
                        "bbs_processed_visit",
                    )
                        .map(::count),
                )
            }
        }
    }

    @Test
    fun `business date switches at 5am in Japan`() {
        assertEquals(LocalDate.parse("2026-12-22"), businessDate(Instant.parse("2026-12-22T19:59:59Z")))
        assertEquals(LocalDate.parse("2026-12-23"), businessDate(Instant.parse("2026-12-22T20:00:00Z")))
        assertEquals(Instant.parse("2026-12-22T20:00:00Z"), businessDayStart(LocalDate.parse("2026-12-23")).toInstant())
    }

    @Test
    fun `analysis error posts span all stores on the Japan business day starting at 5am`() {
        val major = createLocation("関西", "Kansai").read<String>("$.majorCategoryId")
        val osaka = createLocation("大阪府", "Osaka", "majorCategoryId" to major)
        val district = createDistrict("梅田", "Umeda", major, osaka).read<String>("$.identifierId")
        val first = createStore("店舗A", district).read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info
                        (bbs_id, bar_id, bbs_internal_no, author_name, title, content, created_at, posted_at, analysis_status,
                         author_type)
                    SELECT gen_random_uuid(), bar, n, '投稿者' || n, 'タイトル' || n, '本文' || n,
                           CASE WHEN n = 1 THEN ts::timestamptz ELSE '2026-12-04 00:00:00+09' END,
                           CASE WHEN n <> 1 THEN ts::timestamptz END,
                           status::bbs_analysis_status,
                           (ARRAY['MAN', 'WOMAN', 'CAPPLE', 'OTHER'])[n % 4 + 1]::bbs_author_type
                    FROM (VALUES
                        ('$first'::uuid, 1, '2026-12-02 05:00:00+09', 'ERROR'),
                        ('$second'::uuid, 2, '2026-12-03 04:59:59+09', 'ERROR'),
                        ('$first'::uuid, 3, '2026-12-03 04:59:59+09', 'ERROR'),
                        ('$first'::uuid, 4, '2026-12-02 12:00:00+09', 'MANUAL'),
                        ('$first'::uuid, 5, '2026-12-02 12:00:00+09', NULL),
                        ('$second'::uuid, 6, '2026-12-02 04:59:59+09', 'ERROR'),
                        ('$second'::uuid, 7, '2026-12-03 05:00:00+09', 'ERROR')
                    ) AS posts(bar, n, ts, status)
                    """.trimIndent(),
                )
            }
        }
        val response = mvc.perform(get("/api/admin/analysis-error-posts?date=2026-12-02"))
            .andExpect(status().isOk).andReturn().response
        val posts = JsonPath.parse(response.getContentAsString(Charsets.UTF_8))
        // 同じ投稿日時なら店舗名順に並べ、日時が不明な投稿は取得した日時で扱う。
        assertEquals(listOf("3", "2", "1"), posts.read<List<String>>("$[*].internalNo"))
        assertEquals(listOf("店舗A", "店舗B", "店舗A"), posts.read<List<String>>("$[*].storeName"))
        assertEquals(listOf(first, second, first), posts.read<List<String>>("$[*].storeId"))
        assertEquals(district, posts.read<String>("$[0].storeLocationId"))
        assertTrue(posts.read<Map<String, Any?>>("$[1]")["storeLocationId"] == null)
        assertEquals(listOf("投稿者3", "投稿者2", "投稿者1"), posts.read<List<String>>("$[*].authorName"))
        assertEquals(listOf("OTHER", "CAPPLE", "WOMAN"), posts.read<List<String>>("$[*].authorType"))
        assertEquals("タイトル3", posts.read<String>("$[0].title"))
        assertEquals("本文3", posts.read<String>("$[0].content"))
        assertEquals(
            OffsetDateTime.parse("2026-12-02T19:59:59Z").toInstant(),
            OffsetDateTime.parse(posts.read<String>("$[0].postedAt")).toInstant(),
        )
        assertTrue(posts.read<Map<String, Any?>>("$[2]")["postedAt"] == null)
        val empty = mvc.perform(get("/api/admin/analysis-error-posts?date=2026-12-04"))
            .andExpect(status().isOk).andReturn().response
        assertEquals("[]", empty.contentAsString)
        mvc.perform(get("/api/admin/analysis-error-posts?date=invalid")).andExpect(status().isBadRequest)
        mvc.perform(get("/api/admin/analysis-error-posts")).andExpect(status().isBadRequest)
    }

    @Test
    fun `analysis error replies are listed with their event dates and can be saved or deleted`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        val reply = UUID.randomUUID()
        val normal = UUID.randomUUID()
        fun errorPosts() = JsonPath.parse(
            mvc.perform(get("/api/admin/analysis-error-posts?date=2026-12-02"))
                .andExpect(status().isOk).andReturn().response.getContentAsString(Charsets.UTF_8),
        )
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                val thread = UUID.randomUUID()
                sql.executeUpdate(
                    """
                    INSERT INTO event_thread (thread_id, bar_id, visit_date, bbs_internal_no)
                    VALUES ('$thread', '$second', '2026-12-05', 1)
                    """.trimIndent(),
                )
                sql.executeUpdate(
                    """
                    INSERT INTO reply_bbs_info
                        (bbs_id, bar_id, bbs_internal_no, author_name, title, content, posted_at, analysis_status, parent_thread_id)
                    VALUES ('$reply', '$second', 9, '投稿者', '', '', '2026-12-03 04:59:59+09', 'ERROR', '$thread'),
                           ('$normal', '$second', 10, '投稿者', '', '', '2026-12-02 05:00+09', 'ERROR', NULL),
                           (gen_random_uuid(), '$second', 11, '投稿者', '', '', '2026-12-02 12:00+09', 'AUTO_RULE', '$thread'),
                           (gen_random_uuid(), '$second', 12, '投稿者', '', '', '2026-12-03 05:00+09', 'ERROR', '$thread'),
                           (gen_random_uuid(), '$second', 13, '投稿者', '', '', '2026-12-02 04:59:59+09', 'ERROR', NULL)
                    """.trimIndent(),
                )
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info
                        (bbs_id, bar_id, bbs_internal_no, author_name, title, content, posted_at, analysis_status)
                    VALUES (gen_random_uuid(), '$first', 2, '投稿者', '', '', '2026-12-03 04:59:59+09', 'ERROR'),
                           (gen_random_uuid(), '$first', 3, '投稿者', '', '', '2026-12-02 12:00+09', 'ERROR')
                    """.trimIndent(),
                )

                // 個別投稿型の投稿と合わせて、投稿日時の新しい順、同じ日時なら店舗名順に並べる。
                val posts = errorPosts()
                assertEquals(listOf("2", "9", "3", "10"), posts.read<List<String>>("$[*].internalNo"))
                assertEquals(
                    listOf(null, "2026-12-05", null, null),
                    posts.read<List<Map<String, Any?>>>("$").map { it["eventDate"] },
                )

                fun save(store: String, day: String, women: Int) = mvc.perform(
                    jsonRequest(
                        put("$stores/$store/posts/$reply/visits"),
                        "visitDate" to day,
                        "maleCount" to 0,
                        "femaleCount" to women,
                        "unknownGenderCount" to 0,
                    ),
                )
                save(first, "2026-12-05", 1).andExpect(status().isNotFound)
                save(second, "2026-12-05", 1).andExpect(status().isNoContent)
                // 来店日を変えて保存し直しても、来店情報を増やさずに上書きする。
                save(second, "2026-12-06", 2).andExpect(status().isNoContent)
                sql.executeQuery(
                    """
                    SELECT post.analysis_status, visit.bbs_id, visit.visit_date::text, visit.female_count
                    FROM reply_bbs_info post JOIN bbs_visit_info visit ON visit.reply_bbs_id = post.bbs_id
                    """.trimIndent(),
                ).use { rows ->
                    assertEquals(
                        listOf(listOf("MANUAL", null, "2026-12-06", 2)),
                        buildList { while (rows.next()) add((1..4).map(rows::getObject)) },
                    )
                }

                mvc.perform(delete("$stores/$first/posts/$normal")).andExpect(status().isNotFound)
                mvc.perform(delete("$stores/$second/posts/$normal")).andExpect(status().isNoContent)
                mvc.perform(delete("$stores/$second/posts/$normal")).andExpect(status().isNotFound)
                assertEquals(listOf("2", "3"), errorPosts().read<List<String>>("$[*].internalNo"))
                mvc.perform(delete("$stores/$second/posts/$reply")).andExpect(status().isNoContent)
                sql.executeQuery("SELECT count(*) FROM bbs_visit_info").use {
                    it.next()
                    assertEquals(0, it.getInt(1))
                }
            }
        }
    }

    @Test
    fun `post list returns each stored analysis status and null when it is not set`() {
        val id = createStore("店舗").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info
                        (bbs_id, bar_id, bbs_internal_no, author_name, title, content, posted_at, analysis_status)
                    SELECT gen_random_uuid(), '$id', n, '投稿者', '', '', '2026-12-02 12:00+09', status
                    FROM unnest(enum_range(NULL::bbs_analysis_status) || NULL::bbs_analysis_status)
                        WITH ORDINALITY AS statuses(status, n)
                    """.trimIndent(),
                )
            }
        }
        val response = mvc.perform(get("$stores/$id/posts?date=2026-12-02"))
            .andExpect(status().isOk).andReturn().response
        val posts = JsonPath.parse(response.contentAsString).read<List<Map<String, Any?>>>("$")
        assertEquals(listOf(null, "AUTO_RULE", "MANUAL", "AUTO_AI", "ERROR"), posts.map { it["analysisStatus"] })
    }

    @Test
    fun `post list returns each stored author type for the same author name`() {
        val id = createStore("店舗A").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info
                        (bbs_id, bar_id, bbs_internal_no, author_name, author_type, title, content, posted_at)
                    SELECT gen_random_uuid(), '$id', n, '投稿者', kind, '', '', '2026-12-02 12:00+09'
                    FROM unnest(enum_range(NULL::bbs_author_type)) WITH ORDINALITY AS types(kind, n)
                    """.trimIndent(),
                )
            }
        }
        val response = mvc.perform(get("$stores/$id/posts?date=2026-12-02"))
            .andExpect(status().isOk).andReturn().response
        val posts = JsonPath.parse(response.contentAsString)
        assertEquals(listOf("OTHER", "CAPPLE", "WOMAN", "MAN"), posts.read<List<String>>("$[*].authorType"))
    }

    @Test
    fun `deleting a post only removes its own visits and requires the matching store`() {
        val id = createStore("店舗A").read<String>("$.id")
        val other = createStore("店舗B").read<String>("$.id")
        val target = UUID.randomUUID()
        val kept = UUID.randomUUID()
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info (bbs_id, bar_id, bbs_internal_no, author_name, title, content, posted_at)
                    VALUES ('$target', '$id', 1, '投稿者', '', '', '2026-12-02 12:00+09'),
                           ('$kept', '$id', 2, '投稿者', '', '', '2026-12-02 13:00+09')
                    """.trimIndent(),
                )
                sql.executeUpdate(
                    """
                    INSERT INTO bbs_visit_info (bbs_id, visit_date)
                    VALUES ('$target', CURRENT_DATE), ('$target', CURRENT_DATE + 1), ('$kept', CURRENT_DATE)
                    """.trimIndent(),
                )
                mvc.perform(delete("$stores/$other/posts/$target")).andExpect(status().isNotFound)
                mvc.perform(delete("$stores/$id/posts/$target")).andExpect(status().isNoContent)
                mvc.perform(delete("$stores/$id/posts/$target")).andExpect(status().isNotFound)
                val remaining = mvc.perform(get("$stores/$id/posts?date=2026-12-02"))
                    .andExpect(status().isOk).andReturn().response
                assertEquals(
                    listOf(kept.toString()),
                    JsonPath.parse(remaining.contentAsString).read<List<String>>("$[*].id"),
                )
                sql.executeQuery("SELECT bbs_id FROM bbs_visit_info WHERE bbs_id IN ('$target', '$kept')").use {
                    assertTrue(it.next())
                    assertEquals(kept, it.getObject("bbs_id"))
                    assertFalse(it.next())
                }
            }
        }
    }

    @Test
    fun `BBS analysis flag defaults to disabled, is saved on create and update, and is kept when omitted`() {
        fun enabledInList(id: String): Boolean = listedStoreField(id, "bbsAnalysisEnabled")
        fun update(id: String, vararg fields: Pair<String, Any>): Boolean =
            updateStore(id, *fields).read("$.bbsAnalysisEnabled")

        val disabled = createStore("店舗A")
        assertEquals(false, disabled.read<Boolean>("$.bbsAnalysisEnabled"))
        val disabledId = disabled.read<String>("$.id")
        val enabledId = JsonPath.parse(
            mvc.perform(jsonRequest(post(stores), "name" to "店舗B", "bbsAnalysisEnabled" to true))
                .andExpect(status().isCreated).andReturn().response.getContentAsString(Charsets.UTF_8),
        ).also { assertEquals(true, it.read<Boolean>("$.bbsAnalysisEnabled")) }.read<String>("$.id")
        assertEquals(false, enabledInList(disabledId))
        assertEquals(true, enabledInList(enabledId))

        assertEquals(true, update(disabledId, "bbsAnalysisEnabled" to true))
        assertEquals(true, update(disabledId))
        assertEquals(true, enabledInList(disabledId))
        assertEquals(false, update(enabledId, "bbsAnalysisEnabled" to false))
        assertEquals(false, enabledInList(enabledId))

        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                val failure = assertThrows(SQLException::class.java) {
                    sql.executeUpdate(
                        "UPDATE happing_bar_info SET bbs_analysis_enabled = NULL WHERE id = '$disabledId'",
                    )
                }
                assertEquals("23502", failure.sqlState)
            }
        }
    }

    @Test
    fun `post type defaults to individual, is saved on create and update, and is kept when omitted`() {
        fun postType(id: String): String = listedStoreField(id, "postType")
        fun update(id: String, vararg fields: Pair<String, Any>): String = updateStore(id, *fields).read("$.postType")

        val individual = createStore("店舗A")
        assertEquals("INDIVIDUAL", individual.read<String>("$.postType"))
        val individualId = individual.read<String>("$.id")
        val reply = JsonPath.parse(
            mvc.perform(jsonRequest(post(stores), "name" to "店舗B", "postType" to "REPLY"))
                .andExpect(status().isCreated).andReturn().response.getContentAsString(Charsets.UTF_8),
        )
        assertEquals("REPLY", reply.read<String>("$.postType"))
        assertEquals("REPLY", postType(reply.read("$.id")))

        assertEquals("REPLY", update(individualId, "postType" to "REPLY"))
        assertEquals("REPLY", update(individualId))
        assertEquals("REPLY", postType(individualId))
        assertEquals("INDIVIDUAL", update(individualId, "postType" to "INDIVIDUAL"))
        assertEquals("INDIVIDUAL", postType(individualId))

        for (request in listOf(post(stores), put("$stores/$individualId"))) {
            mvc.perform(jsonRequest(request, "name" to "店舗", "postType" to "UNKNOWN")).andExpect(status().isBadRequest)
        }
        assertEquals("INDIVIDUAL", postType(individualId))
    }

    @Test
    fun `manual visit saves are scoped to the store and overwrite the existing visit even when the date changes`() {
        val store = createStore("店舗A").read<String>("$.id")
        val other = createStore("店舗B").read<String>("$.id")
        val post = UUID.randomUUID()
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id, posted_at, analysis_status)
                    VALUES ('$post', 1, '投稿者', '', '', '$store', '2026-12-01 12:00+09', 'AUTO_AI')
                    """.trimIndent(),
                )
                fun save(id: String, day: String, men: Int) = mvc.perform(
                    jsonRequest(
                        put("$stores/$id/posts/$post/visits"),
                        "visitDate" to day,
                        "maleCount" to men,
                        "femaleCount" to 2,
                        "unknownGenderCount" to 3,
                    ),
                )
                fun checkStatus(expected: String) {
                    sql.executeQuery("SELECT analysis_status FROM single_bbs_info WHERE bbs_id = '$post'").use {
                        assertTrue(it.next())
                        assertEquals(expected, it.getString(1))
                    }
                }
                save(other, "2026-12-01", 1).andExpect(status().isNotFound)
                save(store, "2026-12-01", -1).andExpect(status().isBadRequest)
                // テスト専用の制約で来店情報の書き込みを失敗させ、投稿側もロールバックされることを確認する。
                sql.executeUpdate("ALTER TABLE bbs_visit_info ADD CONSTRAINT test_limit CHECK (male_count < 10)")
                val failure = assertThrows(ServletException::class.java) { save(store, "2026-12-02", 10) }
                assertTrue(
                    generateSequence<Throwable>(failure) { it.cause }.any {
                        it is SQLException &&
                            it.sqlState == "23514"
                    },
                )
                checkStatus("AUTO_AI")
                save(store, "2026-12-02", 1).andExpect(status().isNoContent)
                checkStatus("MANUAL")
                fun visitId() = sql.executeQuery("SELECT id FROM bbs_visit_info WHERE bbs_id = '$post'").use {
                    assertTrue(it.next())
                    val id = it.getObject("id")
                    assertFalse(it.next())
                    id
                }
                val originalId = visitId()
                save(store, "2026-12-02", 4).andExpect(status().isNoContent)
                assertEquals(originalId, visitId())
                save(store, "2026-12-01", 0).andExpect(status().isNoContent)
                assertEquals(originalId, visitId())
                val response = mvc.perform(get("$stores/$store/posts?date=2026-12-01"))
                    .andExpect(status().isOk).andReturn().response
                val posts = JsonPath.parse(response.contentAsByteArray.inputStream())
                assertEquals(listOf("2026-12-01"), posts.read<List<String>>("$[0].visits[*].visitDate"))
                assertEquals(listOf(0), posts.read<List<Int>>("$[0].visits[*].maleCount"))
                assertEquals(2, posts.read<Int>("$[0].visits[0].femaleCount"))
                assertEquals(3, posts.read<Int>("$[0].visits[0].unknownGenderCount"))
            }
        }
    }

    @Test
    fun `manual save prefers the same date then replaces only the latest visit`() {
        val store = createStore("店舗").read<String>("$.id")
        val post = UUID.randomUUID()
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id, posted_at)
                    VALUES ('$post', 1, '投稿者', '', '', '$store', '2026-12-01 12:00+09')
                    """.trimIndent(),
                )
                sql.executeUpdate(
                    """
                    INSERT INTO bbs_visit_info (bbs_id, visit_date) VALUES
                    ('$post', '2026-12-01'), ('$post', '2026-12-03')
                    """.trimIndent(),
                )
            }
        }
        fun save(date: String, count: Int) {
            mvc.perform(
                jsonRequest(
                    put("$stores/$store/posts/$post/visits"),
                    "visitDate" to date,
                    "maleCount" to count,
                    "femaleCount" to 0,
                    "unknownGenderCount" to 0,
                ),
            ).andExpect(status().isNoContent)
        }
        save("2026-12-01", 1)
        save("2026-12-02", 2)
        val response = mvc.perform(get("$stores/$store/posts?date=2026-12-01"))
            .andExpect(status().isOk).andReturn().response
        val posts = JsonPath.parse(response.contentAsByteArray.inputStream())
        assertEquals(listOf("2026-12-02", "2026-12-01"), posts.read<List<String>>("$[0].visits[*].visitDate"))
        assertEquals(listOf(2, 1), posts.read<List<Int>>("$[0].visits[*].maleCount"))
    }

    @Test
    fun `post analysis status defaults to null and accepts only defined values`() {
        val storeId = UUID.fromString(createStore("店舗A").read<String>("$.id"))
        val postId = UUID.randomUUID()
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun checkStatus(query: String, expected: String?) {
                    sql.executeQuery("$query RETURNING analysis_status").use { rows ->
                        assertTrue(rows.next())
                        assertEquals(expected, rows.getString(1))
                    }
                }
                checkStatus(
                    """
                    INSERT INTO single_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id)
                    VALUES ('$postId', 1, '投稿者', '', '', '$storeId')
                    """.trimIndent(),
                    null,
                )
                fun update(
                    value: String,
                ) = "UPDATE single_bbs_info SET analysis_status = $value WHERE bbs_id = '$postId'"
                for (status in listOf("ERROR", "AUTO_AI", "MANUAL", "AUTO_RULE")) {
                    checkStatus(update("'$status'"), status)
                }
                checkStatus(update("NULL"), null)
                assertEquals(
                    "22P02",
                    assertThrows(SQLException::class.java) {
                        sql.executeUpdate(update("'INVALID'"))
                    }.sqlState,
                )
            }
        }
    }

    @Test
    fun `post numbers are unique within each store`() {
        val first = UUID.fromString(createStore("店舗A").read<String>("$.id"))
        val second = UUID.fromString(createStore("店舗B").read<String>("$.id"))
        dataSource.connection.use { connection ->
            connection.prepareStatement(
                """
                INSERT INTO single_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id)
                VALUES (gen_random_uuid(), 1, '投稿者', '', '', ?)
                """.trimIndent(),
            ).use { statement ->
                statement.setObject(1, first)
                statement.executeUpdate()
                assertEquals("23505", assertThrows(SQLException::class.java) { statement.executeUpdate() }.sqlState)
                statement.setObject(1, second)
                statement.executeUpdate()
            }
        }
    }

    @Test
    fun `each post allows one visit per date with nonnegative counts`() {
        val storeId = UUID.fromString(createStore("店舗A").read<String>("$.id"))
        val postId = UUID.randomUUID()
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun expectError(state: String, query: String) {
                    assertEquals(state, assertThrows(SQLException::class.java) { sql.executeUpdate(query) }.sqlState)
                }
                val insert = "INSERT INTO bbs_visit_info (bbs_id, visit_date) VALUES ('$postId', CURRENT_DATE)"
                expectError("23503", insert)
                sql.executeUpdate(
                    """
                    INSERT INTO single_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id)
                    VALUES ('$postId', 1, '投稿者', '', '', '$storeId')
                    """.trimIndent(),
                )
                sql.executeUpdate(insert)
                expectError("23505", insert)
                sql.executeUpdate(
                    "INSERT INTO bbs_visit_info (bbs_id, visit_date) VALUES ('$postId', CURRENT_DATE + 1)",
                )
                for (column in listOf("male_count", "female_count", "unknown_gender_count")) {
                    expectError("23514", "UPDATE bbs_visit_info SET $column = -1 WHERE bbs_id = '$postId'")
                }
                sql.executeUpdate("DELETE FROM single_bbs_info WHERE bbs_id = '$postId'")
                assertEquals(0, sql.executeUpdate("DELETE FROM bbs_visit_info WHERE bbs_id = '$postId'"))
            }
        }
    }

    @Test
    fun `each visit belongs to either a single post or a reply post and is removed with the reply post`() {
        val store = createStore("店舗").read<String>("$.id")
        val reply = UUID.randomUUID()
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                val single = sql.insertPost(store, 1, "'2026-12-28', 1, 0, 0")
                sql.executeUpdate(
                    """
                    INSERT INTO reply_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id)
                    VALUES ('$reply', 1, '投稿者', '', '', '$store')
                    """.trimIndent(),
                )
                fun insert(singleId: UUID?, replyId: UUID?, date: String) = sql.executeUpdate(
                    "INSERT INTO bbs_visit_info (bbs_id, reply_bbs_id, visit_date) " +
                        "VALUES (${singleId?.let { "'$it'" }}, ${replyId?.let { "'$it'" }}, '$date')",
                )
                fun expectError(state: String, action: () -> Unit) {
                    assertEquals(state, assertThrows(SQLException::class.java) { action() }.sqlState)
                }
                insert(null, reply, "2026-12-28")
                insert(null, reply, "2026-12-29")
                expectError("23505") { insert(null, reply, "2026-12-28") }
                expectError("23503") { insert(null, UUID.randomUUID(), "2026-12-28") }
                expectError("23514") { insert(null, null, "2026-12-28") }
                expectError("23514") { insert(single, reply, "2026-12-30") }

                sql.executeUpdate("DELETE FROM reply_bbs_info WHERE bbs_id = '$reply'")
                sql.executeQuery("SELECT bbs_id, reply_bbs_id FROM bbs_visit_info").use { rows ->
                    assertTrue(rows.next())
                    assertEquals(single, rows.getObject(1))
                    assertEquals(null, rows.getObject(2))
                    assertFalse(rows.next())
                }
            }
        }
    }

    @Test
    fun `linking visits to reply posts keeps the existing visits of single posts`() {
        val upgradeSchema = "${schema}_upgrade"
        val flyway = configureFlyway(dataSource).schemas(upgradeSchema)
        try {
            flyway.target("25").load().migrate()
            dataSource.connection.use { connection ->
                connection.createStatement().use { sql ->
                    sql.executeUpdate("SET search_path TO $upgradeSchema")
                    val store = UUID.randomUUID()
                    sql.executeUpdate("INSERT INTO happing_bar_info (id, name) VALUES ('$store', '店舗')")
                    val post = sql.insertPost("$store", 1, "'2026-12-27', 1, 2, 3", "'2026-12-28', 4, 5, 6")
                    fun visits() = sql.executeQuery(
                        """
                        SELECT id, bbs_id, visit_date, male_count, female_count, unknown_gender_count
                        FROM bbs_visit_info ORDER BY visit_date
                        """.trimIndent(),
                    ).use { buildList { while (it.next()) add((1..6).map(it::getObject)) } }
                    val before = visits()
                    assertEquals(listOf<Any?>(post, post), before.map { it[1] })
                    flyway.target("26").load().migrate()
                    assertEquals(before, visits())
                }
            }
        } finally {
            database.transaction { SchemaUtils.dropSchema(Schema(upgradeSchema), cascade = true) }
        }
    }

    @Test
    fun `adding BBS numbers to event threads fills the saved threads and keeps their replies`() {
        val upgradeSchema = "${schema}_upgrade"
        val flyway = configureFlyway(dataSource).schemas(upgradeSchema)
        try {
            flyway.target("26").load().migrate()
            dataSource.connection.use { connection ->
                connection.createStatement().use { sql ->
                    sql.executeUpdate("SET search_path TO $upgradeSchema")
                    val store = UUID.randomUUID()
                    sql.executeUpdate(
                        "INSERT INTO happing_bar_info (id, name, identifier) VALUES ('$store', '店舗', 'RUSK')",
                    )
                    sql.executeUpdate(
                        "INSERT INTO event_thread (bar_id, visit_date) VALUES ('$store', '2026-12-28'), ('$store', '2026-12-29')",
                    )
                    sql.executeUpdate(
                        """
                        INSERT INTO reply_bbs_info
                            (bbs_id, bbs_internal_no, author_name, title, content, bar_id, parent_thread_id)
                        SELECT gen_random_uuid(), 1, '投稿者', '', '', bar_id, thread_id
                        FROM event_thread WHERE visit_date = '2026-12-29'
                        """.trimIndent(),
                    )
                    flyway.target("27").load().migrate()
                    sql.executeQuery(
                        """
                        SELECT thread.visit_date::text, thread.bbs_internal_no::integer, reply.bbs_internal_no::integer
                        FROM event_thread thread
                        LEFT JOIN reply_bbs_info reply ON reply.parent_thread_id = thread.thread_id
                        ORDER BY 1
                        """.trimIndent(),
                    ).use { rows ->
                        assertEquals(
                            listOf(listOf("2026-12-28", 66411, null), listOf("2026-12-29", 66526, 1)),
                            buildList { while (rows.next()) add((1..3).map(rows::getObject)) },
                        )
                    }
                }
            }
        } finally {
            database.transaction { SchemaUtils.dropSchema(Schema(upgradeSchema), cascade = true) }
        }
    }

    @Test
    fun `visitor summary allows one row per store and date with nonnegative counts and is removed with the store`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun insert(store: String, date: String) = sql.executeUpdate(
                    "INSERT INTO store_visitor_summary (bar_id, visit_date) VALUES ('$store', '$date')",
                )
                fun expectError(state: String, action: () -> Unit) {
                    assertEquals(state, assertThrows(SQLException::class.java) { action() }.sqlState)
                }
                insert(first, "2026-12-22")
                insert(first, "2026-12-23")
                insert(second, "2026-12-22")
                expectError("23505") { insert(first, "2026-12-22") }
                expectError("23503") { insert(UUID.randomUUID().toString(), "2026-12-22") }
                for (column in listOf("male_count", "female_count", "unknown_gender_count")) {
                    expectError("23514") { sql.executeUpdate("UPDATE store_visitor_summary SET $column = -1") }
                }
                sql.executeQuery("SELECT * FROM store_visitor_summary WHERE bar_id = '$second'").use { rows ->
                    assertTrue(rows.next())
                    assertNotNull(rows.getObject("id"))
                    assertNotNull(rows.getObject("created_at"))
                    for (column in listOf("male_count", "female_count", "unknown_gender_count")) {
                        assertEquals(0, rows.getInt(column))
                    }
                }

                mvc.perform(delete("$stores/$first")).andExpect(status().isNoContent)
                sql.executeQuery("SELECT bar_id FROM store_visitor_summary").use { rows ->
                    assertTrue(rows.next())
                    assertEquals(UUID.fromString(second), rows.getObject(1))
                    assertFalse(rows.next())
                }
            }
        }
    }

    @Test
    fun `event threads require a store, visit date and unique BBS number per store, track updates and are removed with the store`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun insert(store: String?, date: String?, number: Int?) = sql.executeUpdate(
                    "INSERT INTO event_thread (bar_id, visit_date, bbs_internal_no) " +
                        "VALUES (${store?.let { "'$it'" }}, ${date?.let { "'$it'" }}, $number)",
                )
                fun expectError(state: String, action: () -> Unit) {
                    assertEquals(state, assertThrows(SQLException::class.java) { action() }.sqlState)
                }
                insert(first, "2026/12/28", 1)
                insert(first, "2026/12/28", 2)
                insert(second, "2026/12/28", 1)
                expectError("23505") { insert(first, "2026/12/29", 1) }
                expectError("23503") { insert(UUID.randomUUID().toString(), "2026/12/28", 3) }
                expectError("23502") { insert(null, "2026/12/28", 3) }
                expectError("23502") { insert(first, null, 3) }
                expectError("23502") { insert(first, "2026/12/28", null) }
                expectError("23514") { insert(first, "2026/12/28", -1) }

                sql.executeUpdate("UPDATE event_thread SET visit_date = '2026/12/29' WHERE bar_id = '$second'")
                sql.executeQuery(
                    """
                    SELECT thread_id, to_char(visit_date, 'YYYY/MM/DD'), updated_at > created_at
                    FROM event_thread WHERE bar_id = '$second'
                    """.trimIndent(),
                ).use { rows ->
                    assertTrue(rows.next())
                    assertNotNull(rows.getObject(1))
                    assertEquals("2026/12/29", rows.getString(2))
                    assertTrue(rows.getBoolean(3))
                }

                mvc.perform(delete("$stores/$first")).andExpect(status().isNoContent)
                sql.executeQuery("SELECT bar_id FROM event_thread").use { rows ->
                    assertTrue(rows.next())
                    assertEquals(UUID.fromString(second), rows.getObject(1))
                    assertFalse(rows.next())
                }
            }
        }
    }

    @Test
    fun `reply posts have the single post columns and an optional parent thread that is cleared when the thread is deleted`() {
        val replyColumns = databaseColumns("reply_bbs_info")
        assertEquals(databaseColumns("single_bbs_info"), replyColumns.dropLast(1))
        assertEquals(
            listOf("parent_thread_id", "uuid", true),
            listOf("name", "type", "nullable").map(replyColumns.last()::get),
        )

        val store = createStore("店舗").read<String>("$.id")
        val thread = UUID.randomUUID()
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun insert(number: Int, parent: UUID?, bar: String = store) = sql.executeUpdate(
                    """
                    INSERT INTO reply_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id, parent_thread_id)
                    VALUES (gen_random_uuid(), $number, '投稿者', '', '', '$bar', ${parent?.let { "'$it'" }})
                    """.trimIndent(),
                )
                fun expectError(state: String, action: () -> Unit) {
                    assertEquals(state, assertThrows(SQLException::class.java) { action() }.sqlState)
                }
                fun parents() = sql.executeQuery(
                    "SELECT parent_thread_id FROM reply_bbs_info ORDER BY bbs_internal_no",
                ).use { buildList { while (it.next()) add(it.getObject(1)) } }

                sql.executeUpdate(
                    "INSERT INTO event_thread (thread_id, bar_id, visit_date, bbs_internal_no) VALUES ('$thread', '$store', '2026/12/28', 1)",
                )
                insert(1, null)
                insert(2, thread)
                insert(3, thread)
                expectError("23503") { insert(4, UUID.randomUUID()) }
                expectError("23503") { insert(4, null, UUID.randomUUID().toString()) }
                expectError("23505") { insert(1, null) }
                expectError("23514") { insert(-1, null) }
                assertEquals(listOf(null, thread, thread), parents())

                // 投稿がある店舗は、個別投稿型と同じく削除できない。
                expectError("23503") { sql.executeUpdate("DELETE FROM happing_bar_info WHERE id = '$store'") }
                assertEquals(listOf(null, thread, thread), parents())

                sql.executeUpdate("DELETE FROM event_thread WHERE thread_id = '$thread'")
                assertEquals(listOf<Any?>(null, null, null), parents())
            }
        }
    }

    @Test
    fun `author visit history allows one row per store author and page with up to 10 dates and is removed with the store`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        fun dates(count: Int) = (1..count).joinToString(",", "{", "}") { "2026/12/%02d".format(it) }
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                fun insert(store: String, author: String, page: Int, visits: String = "{}") = sql.executeUpdate(
                    "INSERT INTO bbs_author_visit_history (bar_id, author_name, page, visit_dates) " +
                        "VALUES ('$store', '$author', $page, '$visits')",
                )
                fun expectError(state: String, action: () -> Unit) {
                    assertEquals(state, assertThrows(SQLException::class.java) { action() }.sqlState)
                }
                insert(first, "常連", 1, dates(10))
                insert(first, "常連", 9999)
                insert(first, "🌱".repeat(32), 1)
                insert(second, "常連", 1)
                expectError("23505") { insert(first, "常連", 1) }
                expectError("23503") { insert(UUID.randomUUID().toString(), "常連", 1) }
                expectError("22001") { insert(first, "あ".repeat(33), 1) }
                expectError("22003") { insert(first, "常連", 10000) }
                expectError("23514") { insert(first, "常連", -1) }
                expectError("23514") { insert(first, "常連", 2, dates(11)) }
                expectError("23514") { insert(first, "常連", 2, "{2026/12/01,NULL}") }

                sql.executeQuery(
                    """
                    SELECT to_char(visit_dates[10], 'YYYY/MM/DD'), cardinality(visit_dates)
                    FROM bbs_author_visit_history WHERE bar_id = '$first' AND author_name = '常連' AND page = 1
                    """.trimIndent(),
                ).use { rows ->
                    assertTrue(rows.next())
                    assertEquals("2026/12/10", rows.getString(1))
                    assertEquals(10, rows.getInt(2))
                }
                sql.executeUpdate(
                    "UPDATE bbs_author_visit_history SET visit_dates = '{2026/12/23}' WHERE bar_id = '$second'",
                )
                sql.executeQuery(
                    "SELECT id, updated_at > created_at FROM bbs_author_visit_history WHERE bar_id = '$second'",
                ).use { rows ->
                    assertTrue(rows.next())
                    assertNotNull(rows.getObject(1))
                    assertTrue(rows.getBoolean(2))
                }

                mvc.perform(delete("$stores/$first")).andExpect(status().isNoContent)
                sql.executeQuery("SELECT bar_id FROM bbs_author_visit_history").use { rows ->
                    assertTrue(rows.next())
                    assertEquals(UUID.fromString(second), rows.getObject(1))
                    assertFalse(rows.next())
                }
            }
        }
    }

    @Test
    fun `store visitors merge the dates of all pages and are ordered by latest visit`() {
        val id = createStore("店舗").read<String>("$.id")
        val other = createStore("別店舗").read<String>("$.id")
        val empty = createStore("来店者なし").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO bbs_author_visit_history (bar_id, author_name, page, visit_dates, author_type) VALUES
                    ('$id', '履歴なし', 1, '{}', 'OTHER'),
                    ('$id', '常連', 2, '{2026/12/20}', 'WOMAN'),
                    ('$id', '常連', 1, '{2026/12/01,2026/12/10,2026/12/01}', 'WOMAN'),
                    ('$id', '常連', 1, '{2026/12/21}', 'MAN'),
                    ('$id', '新規', 1, '{2026/12/22}', 'CAPPLE'),
                    ('$other', '常連', 1, '{2026/12/23}', 'MAN')
                    """.trimIndent(),
                )
            }
        }
        fun visitors(store: String): List<List<Any?>> = JsonPath.read<List<Map<String, Any>>>(
            mvc.perform(get("$stores/$store/visitors")).andExpect(status().isOk)
                .andReturn().response.getContentAsString(Charsets.UTF_8),
            "$",
        ).map { listOf(it["authorName"], it["authorType"], it["visitDates"]) }

        assertEquals(
            listOf(
                listOf("新規", "CAPPLE", listOf("2026-12-22")),
                listOf("常連", "MAN", listOf("2026-12-21")),
                listOf("常連", "WOMAN", listOf("2026-12-20", "2026-12-10", "2026-12-01")),
                listOf("履歴なし", "OTHER", emptyList<String>()),
            ),
            visitors(id),
        )
        assertEquals(listOf(listOf("常連", "MAN", listOf("2026-12-23"))), visitors(other))
        assertTrue(visitors(empty).isEmpty())
        mvc.perform(get("$stores/${UUID.randomUUID()}/visitors")).andExpect(status().isNotFound)
    }

    @Test
    fun `store author exclusions persist independently of other stores`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        dataSource.connection.use { connection ->
            connection.prepareStatement(
                """
                INSERT INTO single_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id)
                SELECT gen_random_uuid(), n, author, '', '', ?
                FROM (VALUES (1, '常連'), (2, ' 常連　'), (3, '　')) AS posts(n, author)
                """.trimIndent(),
            ).use {
                it.setObject(1, UUID.fromString(first))
                it.executeUpdate()
            }
        }
        repeat(2) { updateAuthors(first, listOf(" 店長 ", "常連")).andExpect(status().isNoContent) }
        updateAuthors(first, listOf("公式", "　"), listOf("店長")).andExpect(status().isBadRequest)
        updateAuthors(first, listOf("あ".repeat(33))).andExpect(status().isBadRequest)
        updateAuthors(first, listOf("公式"), listOf("公式")).andExpect(status().isBadRequest)
        assertEquals(setOf("店長", "常連"), selectedAuthors(first))
        assertEquals(listOf("常連"), authorOptions(first).read<List<String>>("$.candidates"))
        val other = authorOptions(second)
        assertTrue(other.read<List<String>>("$.selected").isEmpty())
        assertTrue(other.read<List<String>>("$.candidates").isEmpty())
        updateAuthors(first, listOf("公式"), listOf("常連")).andExpect(status().isNoContent)
        assertEquals(setOf("店長", "公式"), selectedAuthors(first))
        updateAuthors(first, removed = listOf("公式", "店長")).andExpect(status().isNoContent)
        assertTrue(selectedAuthors(first).isEmpty())
        mvc.perform(get("$stores/${UUID.randomUUID()}/excluded-authors")).andExpect(status().isNotFound)
    }

    @Test
    fun `author changes preserve unedited names and other stores with the same author`() {
        val first = createStore("店舗A").read<String>("$.id")
        val second = createStore("店舗B").read<String>("$.id")
        val longName = "🌱".repeat(32)
        updateAuthors(first, listOf("店長", " 店長 ", longName)).andExpect(status().isNoContent)
        updateAuthors(second, listOf("店長")).andExpect(status().isNoContent)
        updateAuthors(first, listOf("公式"), listOf("店長")).andExpect(status().isNoContent)
        assertEquals(setOf(longName, "公式"), selectedAuthors(first))
        assertEquals(setOf("店長"), selectedAuthors(second))
        updateAuthors(UUID.randomUUID().toString(), listOf("公式")).andExpect(status().isNotFound)
    }

    @Test
    fun `excluded BBS authors are unique within each store and removed with it`() {
        val first = UUID.fromString(createStore("店舗A").read<String>("$.id"))
        val second = UUID.fromString(createStore("店舗B").read<String>("$.id"))
        dataSource.connection.use { connection ->
            val insert = "INSERT INTO bbs_excluded_author (bar_id, author_name) VALUES (?, ?)"
            connection.prepareStatement(insert).use { statement ->
                fun exclude(store: UUID, name: String) {
                    statement.setObject(1, store)
                    statement.setString(2, name)
                    statement.executeUpdate()
                }
                exclude(first, "店長")
                exclude(first, "公式")
                exclude(second, "店長")
                assertEquals("23505", assertThrows(SQLException::class.java) { exclude(first, "店長") }.sqlState)
                assertEquals("23514", assertThrows(SQLException::class.java) { exclude(first, "　 ") }.sqlState)
                assertEquals(
                    "23503",
                    assertThrows(SQLException::class.java) {
                        exclude(UUID.randomUUID(), "店長")
                    }.sqlState,
                )
            }
            connection.prepareStatement("DELETE FROM happing_bar_info WHERE id = ?").use {
                it.setObject(1, first)
                it.executeUpdate()
            }
            connection.createStatement().use { statement ->
                statement.executeQuery("SELECT bar_id FROM bbs_excluded_author").use { rows ->
                    assertTrue(rows.next())
                    assertEquals(second, rows.getObject(1))
                    assertTrue(!rows.next())
                }
            }
        }
    }

    @Test
    fun `analytics results enforce store and status constraints`() {
        val barId = UUID.fromString(createStore("テスト店舗").read<String>("$.id"))
        val result = insertAnalyticsResult(barId, "PENDING")

        assertEquals("PENDING", result[AnalyticsResults.status])
        assertNotNull(result[AnalyticsResults.createdAt])
        assertEquals(null, result[AnalyticsResults.executedAt])

        val invalidStatus = assertThrows(SQLException::class.java) {
            insertAnalyticsResult(barId, "UNKNOWN")
        }
        assertEquals("22P02", invalidStatus.sqlState)

        val missingStore = assertThrows(SQLException::class.java) {
            insertAnalyticsResult(UUID.randomUUID(), "PENDING")
        }
        assertEquals("23503", missingStore.sqlState)
    }

    @Test
    fun `BBS analysis results cannot be recorded through the admin API`() {
        val id = createStore("対象店舗", identifier = "RED_DRAGON_HONTEN").read<String>("$.id")

        mvc.perform(jsonRequest(post("$stores/$id/bbs-analytics-results"), "resultStatus" to "SUCCESS"))
            .andExpect(status().isNotFound)
    }

    @Test
    fun `store list includes status and execution time from the latest BBS analysis`() {
        val analyzed = createStore("解析済み店舗").read<String>("$.id")
        val untouched = createStore("未実行店舗").read<String>("$.id")
        val storeId = UUID.fromString(analyzed)
        insertAnalyticsResult(storeId, "ERROR", OffsetDateTime.parse("2026-12-02T09:00:00+09:00"))
        insertAnalyticsResult(storeId, "SUCCESS", OffsetDateTime.parse("2026-12-01T09:00:00+09:00"))
        insertAnalyticsResult(storeId, "PENDING")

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
    fun `breaks analytics timestamp ties by creation time and result ID`() {
        val storeId = UUID.fromString(createStore("解析済み店舗").read<String>("$.id"))
        val executedAt = OffsetDateTime.parse("2026-12-02T00:00:00Z")
        val createdAt = executedAt.plusSeconds(1)
        insertAnalyticsResult(storeId, "ERROR", executedAt, UUID(0, 3), createdAt.minusSeconds(1))
        insertAnalyticsResult(storeId, "PENDING", executedAt, UUID(0, 1), createdAt)
        insertAnalyticsResult(storeId, "SUCCESS", executedAt, UUID(0, 2), createdAt)

        val response = mvc.perform(get(stores)).andExpect(status().isOk).andReturn().response
        assertEquals("SUCCESS", JsonPath.read<String>(response.contentAsString, "$[0].bbsAnalyticsStatus"))
    }

    @Test
    fun `store list tells whether each store has any saved BBS posts`() {
        val withPosts = createStore("投稿あり店舗").read<String>("$.id")
        val withoutPosts = createStore("投稿なし店舗").read<String>("$.id")
        val posts = List(2) { UUID.randomUUID() }
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                posts.forEachIndexed { index, post ->
                    sql.executeUpdate(
                        """
                        INSERT INTO single_bbs_info (bbs_id, bar_id, bbs_internal_no, author_name, title, content)
                        VALUES ('$post', '$withPosts', $index, '投稿者', '', '')
                        """.trimIndent(),
                    )
                }
            }
        }
        fun hasPosts(): Map<Any?, Any?> {
            val response = mvc.perform(get(stores)).andExpect(status().isOk).andReturn().response
            return JsonPath.parse(response.contentAsString).read<List<Map<String, Any?>>>("$")
                .associate { it["id"] to it["hasBbsPosts"] }
        }
        assertEquals(mapOf<Any?, Any?>(withPosts to true, withoutPosts to false), hasPosts())
        mvc.perform(delete("$stores/$withPosts/posts/${posts[0]}")).andExpect(status().isNoContent)
        assertEquals(true, hasPosts()[withPosts])
        mvc.perform(delete("$stores/$withPosts/posts/${posts[1]}")).andExpect(status().isNoContent)
        assertEquals(false, hasPosts()[withPosts])
        // 返信投稿型の掲示板の投稿も、続きから解析を始める目印になる。
        dataSource.connection.use { connection ->
            connection.createStatement().use { sql ->
                sql.executeUpdate(
                    """
                    INSERT INTO reply_bbs_info (bbs_id, bbs_internal_no, author_name, title, content, bar_id)
                    VALUES (gen_random_uuid(), 1, '投稿者', '', '', '$withPosts')
                    """.trimIndent(),
                )
            }
        }
        assertEquals(mapOf<Any?, Any?>(withPosts to true, withoutPosts to false), hasPosts())
    }

    @Test
    fun `deleting a store removes only its own BBS analysis results`() {
        val removed = UUID.fromString(createStore("削除する店舗").read<String>("$.id"))
        val retained = UUID.fromString(createStore("残す店舗").read<String>("$.id"))
        insertAnalyticsResult(removed, "PENDING")
        insertAnalyticsResult(retained, "PENDING")

        mvc.perform(delete("$stores/$removed")).andExpect(status().isNoContent)

        val response = mvc.perform(get(stores)).andExpect(status().isOk)
            .andReturn().response.getContentAsString(Charsets.UTF_8)
        assertEquals(listOf(retained.toString()), JsonPath.parse(response).read<List<String>>("$[*].id"))
        val remainingResults = database.transaction {
            AnalyticsResults.select(AnalyticsResults.storeId).map { it[AnalyticsResults.storeId] }
        }
        assertEquals(listOf(retained), remainingResults)
    }

    private fun insertAnalyticsResult(
        storeId: UUID,
        status: String,
        executedAt: OffsetDateTime? = null,
        id: UUID = UUID.randomUUID(),
        createdAt: OffsetDateTime? = null,
    ) = database.transaction {
        AnalyticsResults.insertReturning {
            it[AnalyticsResults.id] = id
            it[AnalyticsResults.storeId] = storeId
            it[AnalyticsResults.status] = status
            it[AnalyticsResults.executedAt] = executedAt
            if (createdAt != null) it[AnalyticsResults.createdAt] = createdAt
        }.single()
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
            mapOf(
                "Kanto" to 4,
                "Tokyo" to 3,
                "Kanagawa" to 1,
                "Shinjuku" to 2,
                "Ueno" to 1,
                "Yokohama" to 1,
                "Kawasaki" to 0,
                "Kansai" to 0,
            ),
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
        mvc.perform(
            jsonRequest(
                post(locations),
                "name" to "新宿",
                "identifier" to "Shinjuku",
                "middleCategoryId" to unknownId,
            ),
        )
            .andExpect(status().isBadRequest)
        mvc.perform(
            jsonRequest(
                post(locations),
                "name" to "東京都",
                "identifier" to "Tokyo",
                "majorCategoryId" to unknownId,
            ),
        )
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
        assertTrue(
            OffsetDateTime.parse(updated["updatedAt"] as String)
                .isAfter(OffsetDateTime.parse(district.read("$.updatedAt"))),
        )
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
    fun `rejects embedded NUL before writing store fields or author names to PostgreSQL`() {
        val invalid = "a\u0000b"
        val id = createStore("店舗").read<String>("$.id")
        mvc.perform(jsonRequest(post(stores), "name" to invalid)).andExpect(status().isBadRequest)
        for (field in listOf("hpHomeUrl", "hpBbsUrl")) {
            mvc.perform(jsonRequest(put("$stores/$id"), "name" to "店舗", field to invalid))
                .andExpect(status().isBadRequest)
        }
        updateAuthors(id, listOf(invalid)).andExpect(status().isBadRequest)
    }

    @Test
    fun `accepts 64 Unicode code points in a store or location name`() {
        val name = "𠮷".repeat(64)

        mvc.perform(jsonRequest(post(stores), "name" to name + "字")).andExpect(status().isBadRequest)
        mvc.perform(jsonRequest(post(locations), "name" to name + "字", "identifier" to "TooLong"))
            .andExpect(status().isBadRequest)
        assertEquals(name, createStore(name).read<String>("$.name"))
        assertEquals(name, createLocation(name, "Unicode").read<String>("$.name"))
    }

    @Test
    fun `stores both URLs on creation and rejects URLs longer than 64 characters`() {
        val homeUrl = "https://example.com/".padEnd(64, 'h')
        val bbsUrl = "https://example.com/bbs/".padEnd(64, 'b')
        mvc.perform(jsonRequest(post(stores), "name" to "店舗", "hpHomeUrl" to homeUrl, "hpBbsUrl" to bbsUrl))
            .andExpect(status().isCreated)

        val listed = JsonPath.parse(
            mvc.perform(get(stores)).andExpect(status().isOk)
                .andReturn().response.contentAsString,
        )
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
        val created = JsonPath.parse(
            mvc.perform(jsonRequest(post(stores), "name" to "店舗", "identifier" to identifier))
                .andExpect(status().isCreated).andReturn().response.contentAsString,
        )
        assertEquals(identifier, created.read<String>("$.identifier"))

        val listed = JsonPath.parse(
            mvc.perform(get(stores)).andExpect(status().isOk)
                .andReturn().response.contentAsString,
        )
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
            JsonPath.parse(
                mvc.perform(jsonRequest(put(endpoint), "name" to "店舗", *fields))
                    .andExpect(status().isOk).andReturn().response.contentAsString,
            )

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

        val listed = JsonPath.parse(
            mvc.perform(get(stores)).andExpect(status().isOk)
                .andReturn().response.contentAsString,
        )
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
        val updated = JsonPath.parse(
            mvc.perform(jsonRequest(put("$stores/$storeId"), "name" to "更新店舗"))
                .andExpect(status().isOk)
                .andReturn().response.getContentAsString(Charsets.UTF_8),
        )

        assertEquals("更新店舗", updated.read<String>("$.name"))
        assertEquals(districtId, updated.read<String>("$.locationId"))
        assertEquals(createdAt, updated.read<String>("$.createdAt"))
        assertTrue(OffsetDateTime.parse(updated.read("$.updatedAt")).isAfter(OffsetDateTime.parse(createdAt)))

        val moved = JsonPath.parse(
            mvc.perform(
                jsonRequest(
                    put("$stores/$storeId"),
                    "name" to "移転店舗",
                    "locationId" to newDistrictId,
                ),
            )
                .andExpect(status().isOk)
                .andReturn().response.getContentAsString(Charsets.UTF_8),
        )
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

    /** 投稿と、「来店日, 男性, 女性, 不明」の順に並べた来店情報を登録する。 */
    private fun Statement.insertPost(
        store: String,
        number: Int,
        vararg visits: String,
        author: String = "投稿者",
        type: String = "OTHER",
    ): UUID {
        val post = UUID.randomUUID()
        executeUpdate(
            """
            INSERT INTO single_bbs_info (bbs_id, bar_id, bbs_internal_no, author_name, author_type, title, content)
            VALUES ('$post', '$store', $number, '$author', '$type', '', '')
            """.trimIndent(),
        )
        visits.forEach {
            executeUpdate(
                """
                INSERT INTO bbs_visit_info (bbs_id, visit_date, male_count, female_count, unknown_gender_count)
                VALUES ('$post', $it)
                """.trimIndent(),
            )
        }
        return post
    }

    private fun authorOptions(id: String): DocumentContext {
        val response = mvc.perform(get("$stores/$id/excluded-authors")).andExpect(status().isOk).andReturn().response
        return JsonPath.parse(response.contentAsByteArray.inputStream())
    }

    private fun selectedAuthors(id: String) = authorOptions(id).read<List<String>>("$.selected").toSet()

    private fun updateAuthors(id: String, added: List<String> = emptyList(), removed: List<String> = emptyList()) =
        mvc.perform(jsonRequest(patch("$stores/$id/excluded-authors"), "added" to added, "removed" to removed))

    private fun createDistrict(name: String, identifier: String, major: String, prefecture: DocumentContext) =
        createLocation(
            name,
            identifier,
            "majorCategoryId" to major,
            "middleCategoryId" to prefecture.read<String>("$.middleCategoryId"),
        )

    private fun createLocation(name: String, identifier: String, vararg parents: Pair<String, Any>) =
        JsonPath.parse(
            mvc.perform(jsonRequest(post(locations), "name" to name, "identifier" to identifier, *parents))
                .andExpect(status().isCreated)
                .andReturn().response.getContentAsString(Charsets.UTF_8),
        )

    private fun createStore(name: String, locationId: String? = null, identifier: String? = null): DocumentContext {
        val fields = buildList {
            add("name" to name)
            locationId?.let { add("locationId" to it) }
            identifier?.let { add("identifier" to it) }
        }
        return JsonPath.parse(
            mvc.perform(jsonRequest(post(stores), *fields.toTypedArray()))
                .andExpect(status().isCreated)
                .andReturn().response.getContentAsString(Charsets.UTF_8),
        )
    }

    private fun updateStore(id: String, vararg fields: Pair<String, Any>): DocumentContext = JsonPath.parse(
        mvc.perform(jsonRequest(put("$stores/$id"), "name" to "店舗", *fields))
            .andExpect(status().isOk).andReturn().response.getContentAsString(Charsets.UTF_8),
    )

    private fun <T> listedStoreField(id: String, field: String): T = JsonPath.read<List<T>>(
        mvc.perform(get(stores)).andExpect(status().isOk).andReturn().response.getContentAsString(Charsets.UTF_8),
        "$[?(@.id == '$id')].$field",
    ).single()

    private fun databaseColumns(table: String): List<Map<String, Any?>> = JsonPath.read(
        mvc.perform(get("/api/admin/db-tables/$table/columns"))
            .andExpect(status().isOk).andReturn().response.contentAsString,
        "$",
    )

    private fun listedLocations(): List<Map<String, Any>> = JsonPath.read(
        mvc.perform(get(locations)).andExpect(status().isOk).andReturn().response.getContentAsString(Charsets.UTF_8),
        "$",
    )

    private fun jsonRequest(request: MockHttpServletRequestBuilder, vararg fields: Pair<String, Any>) =
        request.contentType(APPLICATION_JSON).content(json.writeValueAsBytes(mapOf(*fields)))
}
