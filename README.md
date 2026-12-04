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

## OpenAPI

API 契約は `backend/src/main/resources/static/openapi.yaml` で管理します。Maven がビルド時に Spring MVC の API インターフェースを生成し、Kotlin のコントローラーが実装します。

バックエンド起動後は [OpenAPI 定義](http://localhost:8080/openapi.yaml) を取得できます。`GET /api/test` は HTTP 200 と `text/plain` の `TEST` を返します。
