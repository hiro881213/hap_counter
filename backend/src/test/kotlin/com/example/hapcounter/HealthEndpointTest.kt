package com.example.hapcounter

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort

@DisabledIfEnvironmentVariable(named = "DATABASE_URL", matches = ".*")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class HealthEndpointTest {
    @LocalServerPort
    private var port = 0

    @Test
    fun `health returns only status and other management endpoints stay hidden`() {
        val client = HttpClient.newHttpClient()
        fun get(endpoint: String) = client.send(
            HttpRequest.newBuilder(URI("http://127.0.0.1:$port/actuator/$endpoint")).build(),
            HttpResponse.BodyHandlers.ofString(),
        )

        val health = get("health")
        assertEquals(200, health.statusCode())
        assertEquals("""{"status":"UP"}""", health.body())
        for (endpoint in listOf("env", "beans", "metrics")) assertEquals(404, get(endpoint).statusCode())
    }
}
