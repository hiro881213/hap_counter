package com.example.hapcounter

import com.example.hapcounter.grpc.GetTestRequest
import com.example.hapcounter.grpc.GetTestResponse
import com.example.hapcounter.grpc.TestServiceGrpc
import io.grpc.stub.StreamObserver
import org.springframework.stereotype.Service

@Service
class TestGrpcService : TestServiceGrpc.TestServiceImplBase() {
    override fun getTest(request: GetTestRequest, observer: StreamObserver<GetTestResponse>) {
        observer.onNext(GetTestResponse.newBuilder().setMessage("TEST").build())
        observer.onCompleted()
    }
}
