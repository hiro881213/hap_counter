package com.example.hapcounter.config

import org.flywaydb.core.Flyway
import org.flywaydb.core.api.configuration.FluentConfiguration
import javax.sql.DataSource

internal fun configureFlyway(dataSource: DataSource): FluentConfiguration =
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration/ddl")
        .validateMigrationNaming(true)
