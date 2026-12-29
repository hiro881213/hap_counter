# hap_counter

`public` は公開画面の Angular モジュールです。Ionic の部品を使い、サーバーサイドレンダリング（SSR）で表示します。Kotlin / Spring Boot の `GET /api/test` を呼び出し、`TEST` を表示します。`admin-web` は管理画面用の独立した Angular モジュールです。

## Docker で起動

Docker Desktop を起動し、このディレクトリで実行します。

```sh
docker compose up --build --remove-orphans
```

起動後は[公開画面](http://localhost:4200)と[管理ホーム](http://localhost:4300)を開けます。管理ホームの「店舗一覧」から店舗の管理画面に移動できます。API 単体は `curl -i http://localhost:8080/api/test` で確認でき、HTTP 200 と `TEST` が返ります。

## ローカルで起動

Docker と同じ構成で実行するには、Node.js 26.15.1 以上の 26 系、npm 12.2.3、JDK 27.0.1.1、Maven 3.10.3 を使用します。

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

店舗追加・更新画面の BBS URL の疎通確認を使う場合は、別のターミナルでバッチ API を起動します。Docker Compose では自動的に起動します。

```sh
npm --prefix batch start
```

管理画面を起動するには、別のターミナルでリポジトリのルートから実行します。

```sh
cd admin-web
npm ci
npm start
```

公開画面はポート 4200、管理画面はポート 4300 で起動します。どちらの Angular 開発サーバーも `/api` 以下のリクエストをポート 8080 の Spring Boot に転送します。管理画面の `/batch-api` はポート 8090 のバッチ API に転送されます。

## 公開画面の構成

ページは `public/src/app/pages/` に置き、`app.routes.ts` に追加します。ヘッダーと見出しは共通の `<app-page-layout heading="見出し">` で表示し、ページのコンポーネントには Ionic の画面遷移に必要な `ion-page` クラスを付けます。

- すべてのページをリクエストごとにサーバーで描画します。SSR で取得した API の結果はブラウザーに引き継ぎ、二重に取得しません。
- Ionic は描画後に要素を並べ替えるため、`ion-app` は Angular のハイドレーションの対象外とし、ブラウザーで描画し直します。`window` や `document` を直接使う処理は `afterNextRender` などブラウザーでだけ動く場所に書きます。
- 表示の切り替わりを防ぐため、端末の種類によらず Ionic の Material Design に固定しています。

| `public` で実行するコマンド | 用途 |
| --- | --- |
| `npm test` | 画面のテスト |
| `npm run test:ssr` | ビルドして SSR サーバーの応答をテスト |
| `npm run build` の後に `npm run serve:ssr` | ビルド済みの SSR サーバーをポート 4000 で起動 |

ビルド済みの SSR サーバーは次の環境変数を使います。

| 環境変数 | 内容 |
| --- | --- |
| `PORT` | 待ち受けるポート（省略時は 4000） |
| `API_TARGET` | バックエンドの URL（省略時は `http://127.0.0.1:8080`） |
| `NG_ALLOWED_HOSTS` | 公開するホスト名（カンマ区切り）。`localhost` と `127.0.0.1` 以外で公開する場合に必要で、許可していないホスト名には HTTP 400 を返します |

SSR サーバーがブラウザーからの要求をバックエンドに転送するのは、`public/src/app/api-target.server.ts` の `publicApiPaths` に書いたパスだけです。公開画面で新しい API を使うときは追加します。管理 API（`/api/admin`）は追加しません。

## Neon の開発用 PostgreSQL

リポジトリのルートで `neon init` を使って開発用プロジェクトを紐づけ、`neon deploy` で接続情報を取得します。Docker Compose はバックエンドに `.env.local` または `.env` の設定を読み込みます。Docker を使わずに起動する場合は、バックエンドの実行環境に `DATABASE_URL` と `DATABASE_URL_UNPOOLED` を設定します。

DB 接続を有効にすると、起動時に Flyway が `DATABASE_URL_UNPOOLED` の直接接続で DDL を適用します。その後、アプリは `DATABASE_URL` の接続を `SELECT 1` で確認します。両方の URL に同じ DB を指定してください。DB を使わずに起動する場合は `DATABASE_URL` を設定せずに起動できます。

## DDL マイグレーション

SQL はリポジトリ直下の `db/migration/ddl/` に置きます。`V1_50` に V1〜V50、`V51_100` に V51〜V100 を格納します。Maven がこのディレクトリのマイグレーションをバックエンドの JAR に同梱します。

```text
db/migration/ddl/
├── V1_50/
│   ├── V1__create_example.sql
│   └── V2__add_example_column.sql
└── V51_100/
    └── V51__create_another_example.sql
```

DDL を追加するたびに、最後に使った SQL のバージョン番号を 1 つ増やします。ディレクトリが切り替わっても番号は通しです。適用済み SQL の変更は、新しい番号の SQL を追加して行います。Flyway は適用履歴を `flyway_schema_history` に記録します。

`db/migration/ddl/` に変更がある PR では、Backend CI が空の PostgreSQL への適用に加え、PR のベースコミットの DDL を適用した PostgreSQL に対して、PR のマージ結果の DDL を Flyway で適用し、バックエンドの統合テストを実行します。

場所マスタ `location_master` の登録日時・更新日時は `TIMESTAMPTZ` で保存します。日本時間の `yy/mm/dd hh:mm:ss` 形式で取得する場合は次のように指定します。

```sql
SELECT to_char(created_at AT TIME ZONE 'Asia/Tokyo', 'YY/MM/DD HH24:MI:SS') AS created_at,
       to_char(updated_at AT TIME ZONE 'Asia/Tokyo', 'YY/MM/DD HH24:MI:SS') AS updated_at
FROM location_master;
```

## TypeScript の共通チェック

ルートで `npm ci` を実行すると、管理画面・公開画面・バッチに共通の開発ツールが入ります。各アプリの依存関係は各ディレクトリで `npm ci` を実行してインストールします。

| ルートで実行するコマンド | 用途 |
| --- | --- |
| `npm run lint` | ESLint で TypeScript を静的解析 |
| `npm run format:check` | Prettier で整形が必要なファイルを確認 |
| `npm run format` | TypeScript と ESLint 設定を整形 |
| `npm --prefix batch run typecheck` | Node.js で直接実行するバッチとテストの型を検査 |

## Kotlin の共通チェック

バックエンドの Kotlin は、Spotless から ktlint を実行して整形・検査します。ルールは `backend/.editorconfig` で管理します。`mvn test`（Backend CI を含む）でも検査し、整形が必要なファイルがあると失敗します。

起動中の `backend` コンテナーで、ルートから実行します。

| コマンド | 用途 |
| --- | --- |
| `docker compose exec backend mvn spotless:check` | 整形が必要なファイルと違反を確認 |
| `docker compose exec backend mvn spotless:apply` | Kotlin を整形（自動で直せない違反は表示） |

## 稼働確認

`GET /actuator/health` は正常時に HTTP 200 と `{"status":"UP"}` を返します。Actuator の公開対象は health のみで、個別の構成情報は返しません。

## OpenAPI

定義を変更したら、ルートで `npm run api:generate` を実行し、生成した `api-types/schema.d.ts` もコミットします。`npm run api:check` で生成漏れを確認できます。公開画面・管理画面・バッチはこのファイルを型として参照します。

管理 API は入力を正規化してから Bean Validation で検査します。店舗名・地域名・投稿者名には Unicode コードポイントを数える `@CodePointLength` を使うため、生成モデルへの一律の `@Size` 付与は無効にしています。

API 契約は `backend/src/main/resources/static/openapi.yaml` で管理します。Maven がビルド時に Spring MVC の API インターフェースを生成し、Kotlin のコントローラーが実装します。

バックエンド起動後は [OpenAPI 定義](http://localhost:8080/openapi.yaml) を取得できます。`GET /api/test` は HTTP 200 と `text/plain` の `TEST` を返します。
