# hap_counter

Angular 22 の画面を開くと、Kotlin / Spring Boot の `GET /api/test` を呼び出し、レスポンス本文の `TEST` を表示します。

## Docker で起動

Docker Desktop を起動し、このディレクトリで実行します。

```sh
docker compose up
```

両方のサーバーが起動したら [http://localhost:4200](http://localhost:4200) を開きます。API 単体は `curl -i http://localhost:8080/api/test` で確認でき、HTTP 200 と `TEST` が返ります。

## ローカルで起動

Node.js 24.15 以上の 24 系、JDK 17 以上（例：JDK 21）、Maven が必要です。

バックエンドを起動します。

```sh
cd backend
mvn spring-boot:run
```

別のターミナルでフロントエンドを起動します。

```sh
cd frontend
npm install
npm start
```

[http://localhost:4200](http://localhost:4200) を開きます。Angular の開発サーバーが `/api/test` をポート 8080 の Spring Boot に転送します。
