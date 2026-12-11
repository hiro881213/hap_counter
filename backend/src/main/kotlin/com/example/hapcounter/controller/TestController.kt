package com.example.hapcounter.controller

import com.example.hapcounter.api.TestApi
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController

@RestController
class TestController : TestApi {
    override fun getTest(): ResponseEntity<String> = ResponseEntity.ok("TEST")
}
