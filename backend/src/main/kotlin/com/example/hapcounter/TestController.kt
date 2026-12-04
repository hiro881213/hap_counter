package com.example.hapcounter

import com.example.hapcounter.grpc.GetTestRequest
import com.example.hapcounter.grpc.TestServiceGrpc
import io.grpc.StatusRuntimeException
import java.util.concurrent.TimeUnit
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.server.ResponseStatusException

@RestController
class TestController(private val testService: TestServiceGrpc.TestServiceBlockingStub) {
    @GetMapping("/api/test", produces = [MediaType.TEXT_PLAIN_VALUE])
    fun test(): String = try {
        testService.withDeadlineAfter(3, TimeUnit.SECONDS)
            .getTest(GetTestRequest.getDefaultInstance())
            .message
    } catch (error: StatusRuntimeException) {
        throw ResponseStatusException(HttpStatus.BAD_GATEWAY, "gRPC request failed", error)
    }
}
