# hap_counter

`public` は公開画面の Angular モジュールです。Kotlin / Spring Boot の `GET /api/test` を呼び出し、`TEST` を表示します。`admin-web` は管理画面用の独立した Angular モジュールです。

## Docker で起動

Docker Desktop を起動し、このディレクトリで実行します。

```sh
docker compose up --build --remove-orphans
```

起動後は[公開画面](http://localhost:4200)と[管理画面](http://localhost:4300)を開けます。API 単体は `curl -i http://localhost:8080/api/test` で確認でき、HTTP 200 と `TEST` が返ります。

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
cd public
npm ci
npm start
```

管理画面を起動するには、別のターミナルでリポジトリのルートから実行します。

```sh
cd admin-web
npm ci
npm start
```

公開画面はポート 4200、管理画面はポート 4300 で起動します。どちらの Angular 開発サーバーも `/api` 以下のリクエストをポート 8080 の Spring Boot に転送します。

## OpenAPI

API 契約は `backend/src/main/resources/static/openapi.yaml` で管理します。Maven がビルド時に Spring MVC の API インターフェースを生成し、Kotlin のコントローラーが実装します。

バックエンド起動後は [OpenAPI 定義](http://localhost:8080/openapi.yaml) を取得できます。`GET /api/test` は HTTP 200 と `text/plain` の `TEST` を返します。
