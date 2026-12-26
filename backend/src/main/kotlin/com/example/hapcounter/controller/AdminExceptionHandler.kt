package com.example.hapcounter.controller

import com.example.hapcounter.service.AdminConflict
import com.example.hapcounter.service.AdminNotFound
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

@RestControllerAdvice(
    assignableTypes = [AdminDbTableController::class, AdminHappingBarController::class, AdminLocationController::class],
)
internal class AdminExceptionHandler {
    @ExceptionHandler(AdminNotFound::class)
    fun notFound(): ResponseEntity<Void> = ResponseEntity.notFound().build()

    @ExceptionHandler(AdminConflict::class)
    fun conflict(): ResponseEntity<Void> = ResponseEntity.status(HttpStatus.CONFLICT).build()
}
