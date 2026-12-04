package com.example.hapcounter

import com.example.hapcounter.grpc.TestServiceGrpc
import io.grpc.ManagedChannel
import io.grpc.ManagedChannelBuilder
import io.grpc.Server
import io.grpc.ServerBuilder
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class GrpcConfiguration(
    @Value("\${hap-counter.grpc.port:9090}") private val port: Int,
) {
    @Bean(initMethod = "start", destroyMethod = "shutdownNow")
    fun grpcServer(service: TestGrpcService): Server =
        ServerBuilder.forPort(port).addService(service).build()

    @Bean(destroyMethod = "shutdownNow")
    fun grpcChannel(): ManagedChannel =
        ManagedChannelBuilder.forAddress("127.0.0.1", port).usePlaintext().build()

    @Bean
    fun testServiceStub(channel: ManagedChannel): TestServiceGrpc.TestServiceBlockingStub =
        TestServiceGrpc.newBlockingStub(channel)
}
