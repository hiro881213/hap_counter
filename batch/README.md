# バッチ処理

## ディレクトリ構成

```text
batch/
└── src/
    ├── controller/  # 管理画面用 API と CLI の入力・応答
    ├── service/     # 掲示板の疎通確認・解析と人数解析
    ├── model/       # 店舗と解析結果の型・定数
    ├── repository/  # PostgreSQL からの投稿の取得と解析結果の保存
    ├── client/      # バックエンド API と公開 URL への HTTP 通信
    └── shared/      # 共通の入力検証
```

API と CLI はコントローラーから同じサービスを呼び出します。
CLI の実行コマンドは `package.json` に定義し、テストは対象の実装と同じディレクトリに置きます。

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

店舗情報と実行履歴を Kysely でまとめて取得します。バッチ API はプロセス内で `pg.Pool` を共有し、終了時に破棄します。CLI は実行ごとに接続を閉じます。

既定では成功・失敗を問わず、同じ店舗の直近の実行から3分未満ならスキップします。実行履歴がない場合と3分以上経過した場合は実行します。フラグ名は従来のままです。待たずに再実行するには、CLI の店舗IDの後に `--skip-recent-success=false` を指定します。バッチ API の `POST /batch-api/analyze-bbs` では JSON の `storeId` と一緒に `"skipRecentSuccess": false` を送ります。

`HIDE_OUT_TEN` では、取得する投稿の日付を任意で指定できます。CLI では `--target-date=YYYY-MM-DD`、バッチ API では `"targetDate": "YYYY-MM-DD"` を指定します。日付は日本時間の5:00に切り替わり、`2026-12-16` は12月16日5:00から17日5:00より前までの投稿を表します。省略時は最新のページを取得します。該当する投稿がない場合は、投稿を保存せずに成功とします。3分未満のスキップは、日付が前回と違う場合にも適用します。`RED_DRAGON_HONTEN` は日付の指定に対応しておらず、指定しても無視します。

バッチ API で `targetDate` の代わりに `"untilSavedPost": true` を指定すると、`HIDE_OUT_TEN` では店舗に登録済みの最大の投稿Noに届くまで最新のページから順に遡り、それより新しい投稿を登録します。登録済みの投稿が掲示板から削除されている場合は、それより古い番号が現れたページで止まります。全ページの取得後にまとめて登録するため、途中で失敗した場合は投稿を登録しません。登録済みの投稿がない店舗では最新のページだけを取得します。`targetDate` と同時には指定できません。`RED_DRAGON_HONTEN` では無視します。

店舗別の解析処理は `src/analyzer/analyzer-registry.ts` に登録します。対応店舗では HTTP(S) の掲示板 URL を検証し、レスポンス取得後に店舗の除外投稿者名を取得します。識別子が未対応または未設定の店舗は、掲示板にアクセスせずに失敗とし、エラーの履歴を残します。

- `HIDE_OUT_TEN` は掲示板 URL と同じオリジンの `/bbs-api/posts?page=1` を取得し、JSON 原文を `html` に入れて返します。`posts` を順に調べ、`nickname` に除外名を含まない投稿をすべて履歴更新前に保存します。`createdAt` を投稿日時とし、`gender` の男性・女性・カップルをそれぞれ `MAN`・`WOMAN`・`CAPPLE`、それ以外を `OTHER` とします。取得日付を指定した場合は、その日の投稿がある最初のページを探し、その日の投稿がなくなるまで次のページを続けて取得します。対象が複数ページになった場合は、各ページの JSON 原文を配列にまとめて `html` に入れます。
- `RED_DRAGON_HONTEN` は掲示板 URL の HTML 原文を `html` に入れて返します。解析には `cheerio/slim` と htmlparser2 を使い、空白やコメントだけの場合は失敗とします。`div.art` を表示順に調べ、投稿者名に除外名を含まない最初の1件だけを履歴更新前に `single_bbs_info` に保存します。同じ店舗と掲示板内番号の投稿は上書きしません。全件除外の場合も投稿は保存しません。来店情報の登録はまだ行いません。
- `RED_DRAGON_HONTEN_2` は、掲示板の HTML に投稿が含まれないため、ページ内のスクリプトと同じ Firestore から本店の投稿を取得し、JSON 原文を `html` に入れて返します。取得日付を指定した場合はその日の全投稿、省略した場合は最新の20件を対象とします。`untilSavedPost` を指定した場合は、登録済みの最大の投稿Noより新しい全投稿を対象とします。掲示板に投稿Noとタイトルがないため、投稿Noは投稿日時のミリ秒で代用し、タイトルは空で保存します。`gender` の `male`・`female`・`couple` をそれぞれ `MAN`・`WOMAN`・`CAPPLE`、それ以外を `OTHER` とします。店舗からのお知らせ（`staff`）は、除外投稿者名の設定にかかわらず保存しません。

管理画面の「BBSのHTML」では、整形表示と原文表示を切り替えられます。スキップ時は同じ画面で取得済みの内容を保持します。店舗の切り替えや画面の再読み込みで表示内容はリセットされます。

解析処理の終了時に `bbs_analytics_result` に結果と実行日時を保存します。成功時は同じ店舗の古い結果を削除し、失敗時は既存の結果を残してエラーを追加します。

## 人数解析

```sh
npm --prefix batch run analyze-visitors
npm --prefix batch run analyze-visitors -- --dry-run
```

保存済みの投稿から、AI を使わずにルールで来店人数を数えて `bbs_visit_info` に保存します。掲示板にはアクセスしません。`DATABASE_URL` は掲示板解析と同じものを使います。`--dry-run` は結果の表示だけを行って保存しません。

- 対象は、全店舗の `analysis_status` が NULL の投稿です。設定済みの投稿と、来店情報が登録済みの投稿は上書きしません。
- 読めた投稿は `AUTO_RULE` とし、人数を保存します。区分が男性・女性なら1人、カップルなら男女1人ずつです。「男2人」のような男女別の人数や、「A&B」のような連名があれば、その人数を使います。
- 同伴者、取消、別の日の来店、質問などの可能性がある投稿は、人数を保存せずに `ERROR`（要確認）とします。CLI では理由も表示します。`ERROR` の投稿は再実行しても解析しないため、管理画面で人数を設定します。
- 来店日は投稿日時の日付（日本時間の5:00区切り）です。投稿日時が不明な場合は取得日時を使います。
- 同じ人が同じ日に複数回投稿した場合は、投稿ごとに数えます。

管理画面の「BBS解析手動実行」では、BBS解析の後に `POST /batch-api/analyze-visitors`（本文は `{}`）で人数解析を実行します。BBS解析がスキップまたは失敗した場合も実行します。成功時は 204、失敗時は 422 を返します。

ルールは `src/analyzer/visitor-count.ts` にあります。

## テスト

```sh
npm --prefix batch test
```

テストでは外部サイトへの HTTP 通信を模擬します。API のテストはローカルのループバック接続を使用します。

一時 PostgreSQL で履歴保存も検証する場合は、ローカルのテスト用 DB `hap_counter_test` を指す `HAP_COUNTER_BATCH_TEST_DATABASE_URL` を設定して同じコマンドを実行します。テストは専用スキーマにマイグレーションを適用し、終了時に削除します。

`single_bbs_info.created_at` は店舗ごとの解析開始日時です。`RED_DRAGON_HONTEN` では `posted_at` に時計画像（./cmn/time.png）直後の日時を日本時間として保存します。日時が取得できない場合は NULL です。`author_type` は投稿内の p 配下にある ./cmn/face/ の画像で判定します。otoko.gif を `MAN`、onana.gif を `WOMAN`、capple.gif を `CAPPLE` とし、判別できない場合は `OTHER` とします。
