package com.example.hapcounter

import com.example.hapcounter.api.ApiApi
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.RestController

@RestController
class TestController : ApiApi {
    override fun getTest(): ResponseEntity<String> = ResponseEntity.ok("TEST")
}
