package com.example.hapcounter

import java.net.URI
import javax.sql.DataSource
import org.flywaydb.core.Flyway
import org.postgresql.ds.PGSimpleDataSource
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = ["DATABASE_URL"])
class NeonDatabaseConfiguration {
    @Bean
    fun neonDataSource(@Value("\${DATABASE_URL}") databaseUrl: String): DataSource =
        postgresDataSource(databaseUrl)

    @Bean(initMethod = "migrate")
    fun flyway(@Value("\${DATABASE_URL_UNPOOLED}") databaseUrl: String): Flyway =
        Flyway.configure()
            .dataSource(postgresDataSource(databaseUrl))
            .locations("classpath:db/migration/ddl")
            .validateMigrationNaming(true)
            .load()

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
    fun verifyNeonConnection(dataSource: DataSource): ApplicationRunner = ApplicationRunner {
        val result = JdbcClient.create(dataSource).sql("SELECT 1").query(Int::class.javaObjectType).single()
        check(result == 1) { "PostgreSQL connectivity check failed" }
        LoggerFactory.getLogger(javaClass).info("Neon PostgreSQL connectivity check passed (SELECT 1 = 1)")
    }
}
