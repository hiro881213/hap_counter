package com.example.hapcounter

import org.springframework.http.MediaType
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

@RestController
class TestController {
    @GetMapping("/api/test", produces = [MediaType.TEXT_PLAIN_VALUE])
    fun test(): String = "TEST"
}
