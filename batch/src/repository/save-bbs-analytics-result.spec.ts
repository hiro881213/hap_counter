import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import pg from 'pg';
import { analyzeBbs } from '../service/analyze-bbs.ts';
import { threadBbsHtml } from '../analyzer/thread-bbs-testing.ts';
import type { RequestBody } from '../model/bbs-analytics.ts';
import { analyzeVisitors } from '../service/analyze-visitors.ts';
import { getDatabase, closeDatabase } from './database.ts';
import { saveReplyBbs } from './reply-bbs-repository.ts';
import { findAnalysisStore } from './store-repository.ts';
import { saveBbsAnalyticsResult } from './save-bbs-analytics-result.ts';
import { findUncountedPosts } from './visitor-count-repository.ts';

const testDatabaseUrl = process.env.HAP_COUNTER_BATCH_TEST_DATABASE_URL;
const migrations = new URL('../../../db/migration/ddl/V1_50/', import.meta.url);

test(
  'PostgreSQL に失敗を追記し、成功時は対象店舗の古い履歴だけを削除する',
  {
    skip: !testDatabaseUrl && 'HAP_COUNTER_BATCH_TEST_DATABASE_URL が未設定',
  },
  async t => {
    const databaseUrl = new URL(testDatabaseUrl!);
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(databaseUrl.hostname));
    assert.equal(databaseUrl.pathname, '/hap_counter_test');
    const schema = `bbs_test_${randomUUID().replaceAll('-', '')}`;
    const client = new pg.Client({ connectionString: databaseUrl.href, connectionTimeoutMillis: 5_000 });
    await client.connect();
    t.after(async () => {
      try {
        await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      } finally {
        await client.end();
      }
    });
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);

    const files = (await readdir(migrations))
      .filter(name => /^V\d+__.*\.sql$/.test(name))
      .sort((left, right) => left.localeCompare(right, 'en', { numeric: true }));
    for (const file of files) {
      await client.query(await readFile(new URL(file, migrations), 'utf8'));
    }
    databaseUrl.searchParams.set('options', `-c search_path=${schema}`);
    const previousDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = databaseUrl.href;
    try {
      const storeId = randomUUID();
      const otherId = randomUUID();
      await client.query(
        `INSERT INTO happing_bar_info (id, name, identifier)
       VALUES ($1, '対象店舗', 'RED_DRAGON_HONTEN'), ($2, '別店舗', 'OTHER')`,
        [storeId, otherId],
      );
      await client.query("INSERT INTO bbs_analytics_result (id, bar_id, result_status) VALUES ($1, $2, 'PENDING')", [
        randomUUID(),
        otherId,
      ]);

      const db = getDatabase();
      assert.equal(await findAnalysisStore(randomUUID()), undefined);
      await client.query("UPDATE happing_bar_info SET hp_bbs_url = 'https://example.org/bbs' WHERE id = $1", [storeId]);
      assert.deepEqual(await findAnalysisStore(storeId), {
        id: storeId,
        identifier: 'RED_DRAGON_HONTEN',
        hpBbsUrl: 'https://example.org/bbs',
        recentlyExecuted: false,
        excludedAuthors: [],
        latestPostNo: null,
      });
      await saveBbsAnalyticsResult(storeId, 'ERROR', 'RED_DRAGON_HONTEN');
      await saveBbsAnalyticsResult(storeId, 'ERROR', 'RED_DRAGON_HONTEN');
      const history = () =>
        client.query(
          'SELECT id, result_status, last_executed_at, created_at FROM bbs_analytics_result WHERE bar_id = $1',
          [storeId],
        );
      const failed = (await history()).rows;
      assert.deepEqual(
        failed.map(({ result_status }) => result_status),
        ['ERROR', 'ERROR'],
      );
      assert.equal(getDatabase(), db);
      assert.equal((await findAnalysisStore(storeId))?.recentlyExecuted, true);

      await t.test('履歴の削除に失敗した場合は新しい成功結果もロールバックする', async () => {
        await client.query(`
        CREATE FUNCTION reject_history_delete() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION '履歴削除テストエラー';
        END;
        $$;
        CREATE TRIGGER reject_history_delete BEFORE DELETE ON bbs_analytics_result
        FOR EACH ROW EXECUTE FUNCTION reject_history_delete();
      `);
        try {
          await assert.rejects(saveBbsAnalyticsResult(storeId, 'SUCCESS', 'RED_DRAGON_HONTEN'), /履歴削除テストエラー/);
          const afterRollback = (await history()).rows;
          assert.deepEqual(afterRollback.map(({ id }) => id).sort(), failed.map(({ id }) => id).sort());
        } finally {
          await client.query('DROP TRIGGER reject_history_delete ON bbs_analytics_result');
        }
      });

      await saveBbsAnalyticsResult(storeId, 'SUCCESS', 'RED_DRAGON_HONTEN');
      const { rows } = await history();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].result_status, 'SUCCESS');
      assert.ok(rows[0].last_executed_at instanceof Date);
      assert.deepEqual(rows[0].last_executed_at, rows[0].created_at);
      assert.ok(failed.every(({ id }) => id !== rows[0].id));

      await t.test('直近の失敗はスキップし、未実行・3分以上前の履歴は対象外とする', async () => {
        await saveBbsAnalyticsResult(storeId, 'ERROR', 'RED_DRAGON_HONTEN');
        assert.equal((await findAnalysisStore(storeId))?.recentlyExecuted, true);
        assert.equal((await findAnalysisStore(otherId))?.recentlyExecuted, false);

        await client.query(
          "UPDATE bbs_analytics_result SET last_executed_at = statement_timestamp() - interval '3 minutes' WHERE bar_id = $1",
          [storeId],
        );
        assert.equal((await findAnalysisStore(storeId))?.recentlyExecuted, false);
      });

      await t.test('店舗取得から解析・保存まで実行し、直後はスキップし、強制実行で再取得する', async t => {
        await client.query("INSERT INTO bbs_excluded_author (bar_id, author_name) VALUES ($1, '店長'), ($2, '常連')", [
          storeId,
          otherId,
        ]);
        const html = `
          <div class="art"><div class="art-info"><b>本日店長＠イベント</b></div></div>
          <div class="art">
            <strong> 今日 &amp; 明日 </strong>
            <div class="art-info"><b> 常連 </b> <img src="./cmn/time.png" alt="time.png" class="icon">2026/12/13(Sun) 20:04 <span class="num">9999999999999999</span></div>
            <p><img src="./cmn/face/onana.gif"><span style="background-color:red">対象外</span>
               <span style="font-size:14px; color: #abc;">こんにちは<br>行きます</span></p>
          </div>
          <div class="art">
            <strong>題</strong>
            <div class="art-info"><b>次の人</b> <img src="./cmn/time.png" alt="time.png" class="icon">2026/12/13(Sun) 19:30 <span class="num">9999999999999998</span></div>
            <p><img src="./cmn/face/otoko.gif"><span style="color: #abc;">夜に伺います</span></p>
          </div>`;
        const accessBbs = t.mock.fn(async (_url: string) => html);
        // 同じ投稿番号で内容が変わっても、先に登録した内容を残す。
        const originalHtml = html.replace('行きます', '最初の本文');
        accessBbs.mock.mockImplementationOnce(async () => originalHtml);
        const startedAt = new Date();
        assert.equal(await analyzeBbs(storeId, { accessBbs }), originalHtml);
        assert.equal(await analyzeBbs(storeId, { accessBbs }), undefined);
        await client.query("UPDATE single_bbs_info SET analysis_status = 'MANUAL' WHERE bar_id = $1", [storeId]);
        assert.equal(await analyzeBbs(storeId, { accessBbs, skipRecentSuccess: false }), html);
        const posts = await client.query(
          'SELECT bar_id, bbs_internal_no, author_name, title, content, author_type, posted_at, created_at, analysis_status FROM single_bbs_info ORDER BY bbs_internal_no DESC',
        );
        const createdAt = posts.rows[0].created_at;
        assert.ok(createdAt >= startedAt && createdAt <= new Date());
        assert.deepEqual(posts.rows, [
          {
            bar_id: storeId,
            bbs_internal_no: '9999999999999999',
            author_name: '常連',
            author_type: 'WOMAN',
            analysis_status: 'MANUAL',
            posted_at: new Date('2026-12-13T20:04:00+09:00'),
            created_at: createdAt,
            title: '今日 & 明日',
            content: 'こんにちは\n最初の本文',
          },
          {
            bar_id: storeId,
            bbs_internal_no: '9999999999999998',
            author_name: '次の人',
            author_type: 'MAN',
            analysis_status: 'MANUAL',
            posted_at: new Date('2026-12-13T19:30:00+09:00'),
            created_at: createdAt,
            title: '題',
            content: '夜に伺います',
          },
        ]);
        assert.deepEqual(
          accessBbs.mock.calls.map(call => call.arguments),
          [['https://example.org/bbs'], ['https://example.org/bbs']],
        );
        assert.deepEqual(
          (await history()).rows.map(row => row.result_status),
          ['SUCCESS'],
        );
      });

      await assert.rejects(
        saveBbsAnalyticsResult(otherId, 'SUCCESS', 'RED_DRAGON_HONTEN'),
        /解析対象の店舗が見つかりません/,
      );
      await t.test('解析中に識別子が変わった店舗は、結果を保存せず既存の履歴も残す', async () => {
        const before = (await history()).rows;
        assert.ok(before.length);
        await assert.rejects(saveBbsAnalyticsResult(storeId, 'SUCCESS', 'OTHER'), /解析対象の店舗が見つかりません/);
        assert.deepEqual((await history()).rows, before);
      });
      await t.test('同じ店舗の成功結果を同時に保存しても、最後の1件だけを残す', async () => {
        await Promise.all(
          Array.from({ length: 5 }, () => saveBbsAnalyticsResult(storeId, 'SUCCESS', 'RED_DRAGON_HONTEN')),
        );
        assert.deepEqual(
          (await history()).rows.map(row => row.result_status),
          ['SUCCESS'],
        );
      });
      await t.test('待機中の接続をDB側で切断されても、次の取得では新しい接続を使う', async t => {
        const logged = t.mock.method(console, 'error', () => {});
        const terminated = await client.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
           WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid()`,
        );
        assert.ok(terminated.rowCount);
        // 直前の同時保存で複数の接続が待機しているため、すべての切断が伝わるまで待つ。
        while (logged.mock.callCount() < terminated.rowCount) await setTimeout(10);
        assert.equal((await findAnalysisStore(storeId))?.id, storeId);
      });
      await t.test('プールを閉じた後も新しい接続で履歴を取得できる', async () => {
        await closeDatabase();
        assert.notEqual(getDatabase(), db);
        assert.equal((await findAnalysisStore(storeId))?.recentlyExecuted, true);
      });
      await t.test('HIDE_OUT_TEN は除外後の全投稿を保存し、強制再実行でも重複登録しない', async t => {
        const id = randomUUID();
        await client.query(
          `INSERT INTO happing_bar_info (id, name, identifier, hp_bbs_url)
           VALUES ($1, 'JSON店舗', 'HIDE_OUT_TEN', 'https://example.org/bbs')`,
          [id],
        );
        await client.query("INSERT INTO bbs_excluded_author (bar_id, author_name) VALUES ($1, '店長')", [id]);
        const post = {
          number: 42,
          nickname: 'テスト',
          title: '題',
          message: '投稿',
          gender: '女性',
          createdAt: '2026-12-13T22:00:00.437Z',
        };
        const json = JSON.stringify({ posts: [{ nickname: '副店長' }, post, { ...post, number: 41 }] });
        const accessBbs = t.mock.fn(async () => json);
        const before = await findAnalysisStore(id);
        assert.deepEqual(before?.excludedAuthors, ['店長']);
        assert.equal(before?.latestPostNo, null);
        const startedAt = new Date();
        assert.equal(await analyzeBbs(id, { accessBbs }), json);
        assert.equal(await analyzeBbs(id, { accessBbs }), undefined);
        assert.equal(accessBbs.mock.callCount(), 1);
        await analyzeBbs(id, {
          skipRecentSuccess: false,
          accessBbs: async () =>
            JSON.stringify({
              posts: [
                { ...post, message: '変更後' },
                { ...post, number: 40 },
                { ...post, number: 40 },
              ],
            }),
        });
        const posts = await client.query(
          `SELECT bbs_internal_no, author_name, title, content, author_type, posted_at, created_at, analysis_status
           FROM single_bbs_info WHERE bar_id = $1 ORDER BY bbs_internal_no DESC`,
          [id],
        );
        for (const row of posts.rows) assert.ok(row.created_at >= startedAt && row.created_at <= new Date());
        assert.deepEqual(posts.rows[0].created_at, posts.rows[1].created_at);
        assert.deepEqual(
          posts.rows.map(({ created_at: _createdAt, ...fields }) => fields),
          ['42', '41', '40'].map(internalNo => ({
            bbs_internal_no: internalNo,
            author_name: post.nickname,
            title: post.title,
            content: post.message,
            author_type: 'WOMAN',
            analysis_status: null,
            posted_at: new Date(post.createdAt),
          })),
        );
        const history = await client.query('SELECT result_status FROM bbs_analytics_result WHERE bar_id = $1', [id]);
        assert.deepEqual(history.rows, [{ result_status: 'SUCCESS' }]);
        // 文字列ではなく数値として最大の番号を、店舗ごとに返す。
        await client.query(
          'UPDATE single_bbs_info SET bbs_internal_no = 100 WHERE bar_id = $1 AND bbs_internal_no = 40',
          [id],
        );
        assert.equal((await findAnalysisStore(id))?.latestPostNo, '100');

        // 来店履歴に登録して削除した投稿は、投稿が1件も残っていなくても続きから解析し、登録し直さない。
        await client.query(
          `INSERT INTO bbs_processed_visit (bar_id, bbs_internal_no, visit_date)
           SELECT bar_id, bbs_internal_no, '2026-12-14' FROM single_bbs_info WHERE bar_id = $1`,
          [id],
        );
        await client.query('DELETE FROM single_bbs_info WHERE bar_id = $1', [id]);
        assert.equal((await findAnalysisStore(id))?.latestPostNo, '100');
        const savedNos = async () =>
          (await client.query('SELECT bbs_internal_no FROM single_bbs_info WHERE bar_id = $1', [id])).rows.map(
            row => row.bbs_internal_no,
          );
        await analyzeBbs(id, { skipRecentSuccess: false, accessBbs: async () => JSON.stringify({ posts: [post] }) });
        assert.deepEqual(await savedNos(), []);
        await analyzeBbs(id, {
          skipRecentSuccess: false,
          accessBbs: async () => JSON.stringify({ posts: [post, { ...post, number: 101 }] }),
        });
        assert.deepEqual(await savedNos(), ['101']);
        await client.query('DELETE FROM single_bbs_info WHERE bar_id = $1', [id]);
      });
      await t.test('RED_DRAGON_HONTEN_2 は投稿日時を投稿Noとして保存し、次の解析で続きから取得する', async t => {
        const id = randomUUID();
        await client.query(
          `INSERT INTO happing_bar_info (id, name, identifier, hp_bbs_url)
           VALUES ($1, 'Firestore店舗', 'RED_DRAGON_HONTEN_2', 'https://example.org/')`,
          [id],
        );
        const postedAt = '2026-12-17T11:10:50.363Z';
        const fields = {
          name: { stringValue: '山田' },
          gender: { stringValue: 'male' },
          comment: { stringValue: '行きます' },
          timestamp: { timestampValue: postedAt },
        };
        const staff = { ...fields, gender: { stringValue: 'staff' }, comment: { stringValue: '長'.repeat(301) } };
        const json = JSON.stringify([{ document: { fields } }, { document: { fields: staff } }]);
        const accessBbs = t.mock.fn(async (_url: string, _body?: RequestBody) => json);
        for (let run = 0; run < 2; run++) {
          await analyzeBbs(id, { accessBbs, skipRecentSuccess: false, untilSavedPost: true });
        }
        const requests = accessBbs.mock.calls.map(call => String(call.arguments[1]));
        assert.doesNotMatch(requests[0], /GREATER_THAN/);
        assert.ok(requests[1].includes(postedAt));
        const { rows } = await client.query(
          'SELECT bbs_internal_no, author_name, title, content, author_type, posted_at FROM single_bbs_info WHERE bar_id = $1',
          [id],
        );
        assert.deepEqual(rows, [
          {
            bbs_internal_no: String(Date.parse(postedAt)),
            author_name: '山田',
            title: '',
            content: '行きます',
            author_type: 'MAN',
            posted_at: new Date(postedAt),
          },
        ]);
      });
      await t.test('識別子が未設定の店舗にも失敗の履歴を残す', async () => {
        const id = randomUUID();
        await client.query("INSERT INTO happing_bar_info (id, name) VALUES ($1, '識別子なし')", [id]);
        await assert.rejects(analyzeBbs(id), /識別子が設定されていません/);
        const { rows } = await client.query('SELECT result_status FROM bbs_analytics_result WHERE bar_id = $1', [id]);
        assert.deepEqual(rows, [{ result_status: 'ERROR' }]);
      });
      await t.test(
        '人数解析は全店舗の未解析の投稿だけを保存し、手動の設定と登録済みの来店情報を上書きしない',
        async () => {
          const [id, otherStore] = [randomUUID(), randomUUID()];
          await client.query("INSERT INTO happing_bar_info (id, name) VALUES ($1, '人数店舗'), ($2, '別の人数店舗')", [
            id,
            otherStore,
          ]);
          const addPost = async (no: number, content: string, status: string | null = null, bar = id) => {
            const { rows } = await client.query(
              `INSERT INTO single_bbs_info (bbs_id, bar_id, bbs_internal_no, author_name, title, content, author_type, posted_at, analysis_status)
             VALUES (gen_random_uuid(), $1, $2, '投稿者', '', $3, 'MAN', '2026-12-17 04:59:59+09', $4) RETURNING bbs_id`,
              [bar, no, content, status],
            );
            return rows[0].bbs_id as string;
          };
          const addVisit = (postId: string) =>
            client.query("INSERT INTO bbs_visit_info (bbs_id, visit_date, female_count) VALUES ($1, '2026-12-01', 5)", [
              postId,
            ]);
          await addPost(1, '行きます');
          await addPost(2, '友達と行きます');
          await addPost(3, '男2人で行きます', 'ERROR');
          await addVisit(await addPost(4, '行きます', 'MANUAL'));
          await addPost(5, '行きます', 'AUTO_AI');
          await addVisit(await addPost(6, '行きます'));
          const raced = await addPost(7, '行きます');
          const unknownGender = await addPost(8, '行きます');
          await client.query("UPDATE single_bbs_info SET author_type = 'OTHER' WHERE bbs_id = $1", [unknownGender]);
          await addPost(1, '行きます', null, otherStore);
          // 先のテストで登録した投稿を除き、件数を確認できるようにする。
          await client.query("UPDATE single_bbs_info SET analysis_status = 'MANUAL' WHERE bar_id NOT IN ($1, $2)", [
            id,
            otherStore,
          ]);

          const saved = async (bar = id) =>
            (
              await client.query(
                `SELECT bbs_internal_no::integer AS no, analysis_status AS status, visit_date::text AS date,
                      male_count AS male, female_count AS female, unknown_gender_count AS unknown
               FROM single_bbs_info LEFT JOIN bbs_visit_info USING (bbs_id) WHERE bar_id = $1 ORDER BY no`,
                [bar],
              )
            ).rows.map(row => Object.values(row));
          const before = await saved();
          assert.equal((await analyzeVisitors({ dryRun: true })).counted, 4);
          assert.deepEqual(await saved(), before);

          const summary = await analyzeVisitors({
            // 投稿の取得から保存までの間に、管理画面で手動保存された場合。
            findPosts: async () => {
              const posts = await findUncountedPosts();
              await client.query("UPDATE single_bbs_info SET analysis_status = 'MANUAL' WHERE bbs_id = $1", [raced]);
              await addVisit(raced);
              return posts;
            },
          });
          assert.equal(summary.saved, 4);
          assert.deepEqual(
            summary.review.map(post => post.internalNo),
            ['2'],
          );
          const expected = [
            [1, 'AUTO_RULE', '2026-12-16', 1, 0, 0],
            [2, 'ERROR', null, null, null, null],
            [3, 'ERROR', null, null, null, null],
            [4, 'MANUAL', '2026-12-01', 0, 5, 0],
            [5, 'AUTO_AI', null, null, null, null],
            [6, null, '2026-12-01', 0, 5, 0],
            [7, 'MANUAL', '2026-12-01', 0, 5, 0],
            [8, 'AUTO_RULE', '2026-12-16', 0, 0, 1],
          ];
          assert.deepEqual(await saved(), expected);
          assert.equal((await analyzeVisitors()).saved, 0);
          assert.deepEqual(await saved(), expected);
          assert.deepEqual(await saved(otherStore), [[1, 'AUTO_RULE', '2026-12-16', 1, 0, 0]]);
        },
      );
      await t.test('RUSK はイベントスレッドと投稿を重複なく登録し、人数解析で来店日を使い分ける', async () => {
        const id = randomUUID();
        await client.query(
          `INSERT INTO happing_bar_info (id, name, identifier, hp_bbs_url, post_type)
           VALUES ($1, '返信型店舗', 'RUSK', 'https://example.org/bbs/', 'REPLY')`,
          [id],
        );
        await client.query("INSERT INTO bbs_excluded_author (bar_id, author_name) VALUES ($1, '店舗')", [id]);
        const date = '2026/12/27(Sun) 23:00:00';
        const event = {
          no: 10,
          name: '店舗',
          title: '12月28日(月)の営業',
          date,
          replies: [{ no: 11, name: '花子', sex: '(女性)', date }],
        };
        const visitor = { no: 12, name: '太郎', sex: '(男性)', date };
        const run = (...threads: Parameters<typeof threadBbsHtml>[0]) =>
          analyzeBbs(id, {
            accessBbs: async () => threadBbsHtml(threads),
            skipRecentSuccess: false,
            untilSavedPost: true,
          });
        await run(event, visitor);
        assert.equal((await findAnalysisStore(id))?.latestPostNo, '12');
        // 登録済みの最大の投稿Noより小さくても、未登録の返信は同じスレッドに登録する。
        const late = { no: 9, name: '友子', sex: '(女性)', date, content: '友達と行きます' };
        // 来店日が同じでも、投稿Noが違えば別のスレッドとして登録する。
        const another = { ...event, no: 8, replies: [{ no: 13, name: '桃子', sex: '(女性)', date }] };
        await run({ ...event, replies: [...event.replies, late] }, another, visitor);
        const threads = await client.query(
          'SELECT bbs_internal_no::integer AS no, visit_date::text AS date FROM event_thread WHERE bar_id = $1 ORDER BY no',
          [id],
        );
        assert.deepEqual(threads.rows, [
          { no: 8, date: '2026-12-28' },
          { no: 10, date: '2026-12-28' },
        ]);

        assert.equal((await analyzeVisitors()).saved, 4);
        assert.equal((await analyzeVisitors()).saved, 0);
        const { rows } = await client.query(
          `SELECT post.bbs_internal_no::integer AS no, thread.bbs_internal_no::integer AS event, analysis_status AS status,
                  visit.visit_date::text AS date, male_count AS male, female_count AS female
           FROM reply_bbs_info post
           LEFT JOIN event_thread thread ON thread.thread_id = post.parent_thread_id
           LEFT JOIN bbs_visit_info visit ON visit.reply_bbs_id = post.bbs_id
           WHERE post.bar_id = $1 ORDER BY no`,
          [id],
        );
        assert.deepEqual(
          rows.map(row => Object.values(row)),
          [
            [9, 10, 'ERROR', null, null, null],
            [11, 10, 'AUTO_RULE', '2026-12-28', 0, 1],
            [12, null, 'AUTO_RULE', '2026-12-27', 1, 0],
            [13, 8, 'AUTO_RULE', '2026-12-28', 0, 1],
          ],
        );
      });
      await t.test('RUSK は集計で来店履歴に移した投稿と、来店日を過ぎて削除したスレッドを登録し直さない', async () => {
        const id = randomUUID();
        await client.query("INSERT INTO happing_bar_info (id, name, identifier) VALUES ($1, '返信型店舗2', 'RUSK')", [
          id,
        ]);
        const events = [
          { internalNo: '1', visitDate: '2026-12-28' },
          { internalNo: '2', visitDate: '2026-12-29' },
        ];
        const reply = (internalNo: string, eventNo: string | null) => ({
          internalNo,
          eventNo,
          postedAt: null,
          authorName: '花子',
          authorType: 'WOMAN' as const,
          title: '',
          content: '',
        });
        const saved = async () => {
          const { rows } = await client.query(
            `SELECT 'event' AS kind, bbs_internal_no::integer AS no, NULL::integer AS parent FROM event_thread WHERE bar_id = $1
             UNION ALL
             SELECT 'post', post.bbs_internal_no::integer, thread.bbs_internal_no::integer
             FROM reply_bbs_info post LEFT JOIN event_thread thread ON thread.thread_id = post.parent_thread_id
             WHERE post.bar_id = $1 ORDER BY kind, no`,
            [id],
          );
          return rows.map(row => Object.values(row));
        };
        const posts = [reply('3', '1'), reply('4', '2'), reply('5', null)];
        // 来店日は日本時間の5:00に過ぎる。
        const beforeFive = new Date('2026-12-29T04:59:59+09:00');
        const atFive = new Date('2026-12-29T05:00:00+09:00');
        await client.query(
          "INSERT INTO bbs_processed_visit (bar_id, bbs_internal_no, visit_date) VALUES ($1, 3, '2026-12-28')",
          [id],
        );
        await saveReplyBbs(id, { events, posts }, atFive);
        const upcoming = [
          ['event', 2, null],
          ['post', 4, 2],
          ['post', 5, null],
        ];
        assert.deepEqual(await saved(), upcoming);

        // 来店日を過ぎたスレッドも、未登録の返信がある間は親スレッドとして登録する。
        await saveReplyBbs(id, { events, posts: [...posts, reply('6', '1')] }, atFive);
        assert.deepEqual(await saved(), [['event', 1, null], ...upcoming, ['post', 6, 1]]);

        await client.query('DELETE FROM reply_bbs_info WHERE bar_id = $1', [id]);
        await client.query('DELETE FROM event_thread WHERE bar_id = $1', [id]);
        await saveReplyBbs(id, { events, posts: [] }, beforeFive);
        assert.deepEqual(await saved(), [
          ['event', 1, null],
          ['event', 2, null],
        ]);
      });
      const otherHistory = await client.query('SELECT result_status FROM bbs_analytics_result WHERE bar_id = $1', [
        otherId,
      ]);
      assert.deepEqual(otherHistory.rows, [{ result_status: 'PENDING' }]);
    } finally {
      await closeDatabase();
      if (previousDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = previousDatabaseUrl;
      }
    }
  },
);
