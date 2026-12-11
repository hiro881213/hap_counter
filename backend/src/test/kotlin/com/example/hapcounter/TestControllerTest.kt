package com.example.hapcounter

import com.example.hapcounter.controller.TestController
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders

class TestControllerTest {
    @Test
    fun `test endpoint returns TEST as plain text`() {
        val mvc = MockMvcBuilders.standaloneSetup(TestController()).build()

        mvc.perform(get("/api/test"))
            .andExpect(status().isOk)
            .andExpect(content().contentTypeCompatibleWith("text/plain"))
            .andExpect(content().string("TEST"))
    }
}
