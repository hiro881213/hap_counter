# バッチ処理

## ディレクトリ構成

```text
batch/
└── src/
    ├── cli/
    │   └── check-bbs-url.ts
    └── jobs/
        └── check-bbs-url/
            ├── check-bbs-url.ts
            └── check-bbs-url.spec.ts
```

新しいバッチは `src/jobs/<バッチ名>/` に実装とテストを置きます。
CLI から実行するバッチには `src/cli/` に入口を置き、`package.json` にコマンドを追加します。
管理画面用APIや定期実行を追加するときは `src/jobs/` の処理を呼び出せます。
複数のバッチで共通処理が必要になったら `src/shared/` にまとめます。

## 掲示板URLの疎通確認

Node.js 26.14.0 以上の 26 系を使用します。リポジトリのルートから実行してください。

```sh
npm --prefix batch ci
npm --prefix batch run check-bbs-url -- '<happing_bar_info.id のUUID>'
```

接続先DBは環境変数 `DATABASE_URL` で指定します。ルートの `.env.local` からも読み込めます。

指定した店舗の `hp_bbs_url` に HTTP GET を送り、リダイレクト後の
HTTP ステータスが 2xx なら終了コード 0 を返します。HTTP の待ち時間は
最大10秒です。店舗やURLが未登録の場合、HTTP エラーや接続エラーの場合は
終了コード 1 を返します。判定は HTTP ステータスに基づきます。

## テスト

```sh
npm --prefix batch test
```

テストではDBとHTTP通信を模擬するため、DB接続情報は不要です。
