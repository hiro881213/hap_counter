package com.example.hapcounter.config

import javax.sql.DataSource
import org.flywaydb.core.Flyway
import org.flywaydb.core.api.configuration.FluentConfiguration

internal fun configureFlyway(dataSource: DataSource): FluentConfiguration =
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration/ddl")
        .validateMigrationNaming(true)
