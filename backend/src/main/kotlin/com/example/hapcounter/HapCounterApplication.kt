package com.example.hapcounter

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication(proxyBeanMethods = false)
class HapCounterApplication

fun main(args: Array<String>) {
    runApplication<HapCounterApplication>(*args)
}
