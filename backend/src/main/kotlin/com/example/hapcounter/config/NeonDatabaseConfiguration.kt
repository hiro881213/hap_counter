package com.example.hapcounter.config

import com.example.hapcounter.repository.AdminDatabase
import java.net.URI
import javax.sql.DataSource
import org.flywaydb.core.Flyway
import org.jetbrains.exposed.v1.core.Table
import org.jetbrains.exposed.v1.core.intLiteral
import org.jetbrains.exposed.v1.jdbc.select
import org.postgresql.ds.PGSimpleDataSource
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["DATABASE_URL"])
class NeonDatabaseConfiguration {
    @Bean
    fun neonDataSource(@Value("\${DATABASE_URL}") databaseUrl: String): DataSource =
        postgresDataSource(databaseUrl)

    @Bean
    internal fun adminDatabase(dataSource: DataSource): AdminDatabase = AdminDatabase(dataSource)

    @Bean(initMethod = "migrate")
    fun flyway(@Value("\${DATABASE_URL_UNPOOLED}") databaseUrl: String): Flyway =
        configureFlyway(postgresDataSource(databaseUrl)).load()

    private fun postgresDataSource(databaseUrl: String): DataSource {
        val uri = try {
            URI(databaseUrl)
        } catch (_: java.net.URISyntaxException) {
            throw IllegalArgumentException("The database URL must be a valid PostgreSQL URI")
        }
        val credentials = uri.userInfo?.split(':', limit = 2)
        val database = uri.path?.removePrefix("/")
        require(uri.scheme in setOf("postgresql", "postgres") && uri.host != null &&
            credentials?.size == 2 && credentials.all { it.isNotEmpty() } && !database.isNullOrBlank()
        ) { "The database URL must include a PostgreSQL host, database, username, and password" }

        return PGSimpleDataSource().apply {
            setServerNames(arrayOf(uri.host))
            setPortNumbers(intArrayOf(if (uri.port == -1) 5432 else uri.port))
            databaseName = database
            user = credentials[0]
            password = credentials[1]
            sslMode = "verify-full"
            setSslfactory("org.postgresql.ssl.DefaultJavaSSLFactory")
            connectTimeout = 10
        }
    }

    @Bean
    internal fun verifyNeonConnection(database: AdminDatabase): ApplicationRunner = ApplicationRunner {
        val expected = intLiteral(1)
        val result = database.transaction {
            Table.Dual.select(expected).single()[expected]
        }
        check(result == 1) { "PostgreSQL connectivity check failed" }
        LoggerFactory.getLogger(javaClass).info("Neon PostgreSQL connectivity check passed")
    }
}
