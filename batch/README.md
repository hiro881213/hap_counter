# バッチ処理

## ディレクトリ構成

```text
batch/
└── src/
    ├── cli/
    │   └── check-bbs-url.ts
    ├── http/                        # 管理画面用 API と通信処理
    ├── jobs/
    │   └── check-bbs-url/
    │       ├── check-bbs-url.ts
    │       └── check-bbs-url.spec.ts
    └── shared/                      # CLI・API で共通の処理
```

新しいバッチは `src/jobs/<バッチ名>/` に実装とテストを置きます。
CLI から実行するバッチには `src/cli/` に入口を置き、`package.json` にコマンドを追加します。
管理画面用APIや定期実行を追加するときは `src/jobs/` の処理を呼び出せます。
複数のバッチで共通処理が必要になったら `src/shared/` にまとめます。

## 掲示板URLの疎通確認

Node.js 26.14.0 以上の 26 系を使用します。リポジトリのルートから実行してください。

```sh
npm --prefix batch ci
npm --prefix batch run check-bbs-url -- 'https://example.org/bbs'
```

引数には認証情報を含まない HTTP(S) URL を1つ指定します。指定 URL に
HTTP GET を送り、リダイレクト後のステータスが 2xx なら終了コード 0 を返します。
HTTP の待ち時間は最大10秒です。不正な URL、HTTP エラー、接続エラーの場合は
終了コード 1 を返します。

## 管理画面から実行

`npm --prefix batch start` でローカルのバッチ API を起動します。店舗追加・更新画面からは
公開ネットワーク上の HTTP/HTTPS の標準ポートに接続でき、最大5回までリダイレクトをたどります。
Docker Compose では管理画面のプロキシ経由で接続します。

## 掲示板解析

`npm --prefix batch run analyze-bbs -- <店舗ID>` で実行します。バッチの実行環境には、バックエンドと同じデータベースを指す `DATABASE_URL` を設定します。Docker Compose では `.env.local` または `.env` から読み込みます。

解析処理の終了時に `bbs_analytics_result` に結果と実行日時を保存します。成功時は同じ店舗の古い結果を削除し、失敗時は既存の結果を残してエラーを追加します。

## テスト

```sh
npm --prefix batch test
```

テストでは外部サイトへの HTTP 通信を模擬します。API のテストはローカルのループバック接続を使用します。

一時 PostgreSQL で履歴保存も検証する場合は、ローカルのテスト用 DB `hap_counter_test` を指す `HAP_COUNTER_BATCH_TEST_DATABASE_URL` を設定して同じコマンドを実行します。テストは専用スキーマにマイグレーションを適用し、終了時に削除します。
