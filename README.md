# hap_counter

Angular 22 の画面を開くと、Kotlin / Spring Boot の `GET /api/test` を呼び出し、レスポンス本文の `TEST` を表示します。

## Docker で起動

Docker Desktop を起動し、このディレクトリで実行します。

```sh
docker compose up --build
```

両方のサーバーが起動したら [http://localhost:4200](http://localhost:4200) を開きます。API 単体は `curl -i http://localhost:8080/api/test` で確認でき、HTTP 200 と `TEST` が返ります。

## ローカルで起動

Docker と同じ構成で実行するには、Node.js 26.14.0 以上の 26 系、npm 12.2.3、JDK 27.0.1.1、Maven 3.10.2 を使用します。

バックエンドを起動します。

```sh
cd backend
mvn spring-boot:run
```

別のターミナルでフロントエンドを起動します。

```sh
npm install --global npm@12.2.3
cd frontend
npm install
npm start
```

[http://localhost:4200](http://localhost:4200) を開きます。Angular の開発サーバーが `/api/test` をポート 8080 の Spring Boot に転送します。


## gRPC API

API 契約は `backend/src/main/proto/test_service.proto` にあります。Maven がビルド時に Protobuf の型と gRPC のスタブを生成します。

Spring Boot がポート 9090 で `hapcounter.v1.TestService/GetTest` を公開します。Angular が使う HTTP の `GET /api/test` は同じ RPC を呼び出して、その応答をテキストで返します。

`grpcurl` がインストールされていれば、プロジェクトのルートから RPC を直接確認できます。

```sh
grpcurl -plaintext -import-path backend/src/main/proto -proto test_service.proto \
  -d '{}' localhost:9090 hapcounter.v1.TestService/GetTest
```

レスポンスは `{"message":"TEST"}` です。
