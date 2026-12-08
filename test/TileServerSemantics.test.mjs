// タイルの答えは 3 通りで、取り違えると地図に穴が残る。
//
// 「ここには何も無い」は本物の答えで、透明なタイルを返してよい。キャッシュされて
// 構わないし、データが変われば URL の version が動いて引き直される。
// 「いま描けなかった」は違う。これを透明なタイルで答えると、地図ライブラリは
// それを覚え、二度と要求しない。隣のタイルのはみ出し分だけが残るので、穴の縁で
// アイコンが半分に切れて見える。
//
// ここが見ているのは Service Worker の応答だけ。ios-sdk の LocalTileServer と
// android-sdk-core の LocalTileServerSemanticsTest が同じ 3 値を確かめている。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../dist/tile-sw.js', import.meta.url), 'utf8');

/**
 * ワーカーを素の JS として読み込み、fetch のリスナーだけ取り出す。
 *
 * OffscreenCanvas は与えない。与えなければ `canRenderOffscreen()` が偽になり、
 * ページ（メインスレッド）へ回す経路に入る。空と失敗の区別が要るのはそこ。
 */
function loadWorker({ client, timers = { setTimeout, clearTimeout } }) {
    const listeners = new Map();
    // ワーカーが開いたポートは、閉じるまでイベントループを掴んだままになる
    // （node --test の子プロセスが終われなくなる）。作った端を控えておいて、
    // テストごとに閉じる。
    const channels = [];
    class TrackedMessageChannel extends MessageChannel {
        constructor() {
            super();
            channels.push(this);
        }
    }
    const self = {
        addEventListener: (type, fn) => listeners.set(type, fn),
        clients: {
            get: async () => client,
            matchAll: async () => (client ? [client] : []),
        },
        skipWaiting: () => {},
        registration: { waiting: null },
    };
    const context = {
        self,
        Response,
        URL,
        MessageChannel: TrackedMessageChannel,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        console: { log: () => {}, warn: () => {}, debug: () => {}, error: () => {} },
    };
    context.globalThis = context;
    vm.createContext(context);
    vm.runInContext(source, context);
    return {
        onFetch: listeners.get('fetch'),
        close: () => {
            for (const channel of channels) {
                channel.port1.close();
                channel.port2.close();
            }
        },
    };
}

/** 1 枚分の fetch を投げ、返ってきた Response を待つ。 */
function fetchTile(onFetch, pathname = '/__tiles/route/256/10/1/2.png', headers = new Headers(), signal = undefined) {
    return new Promise((resolve, reject) => {
        onFetch({
            request: { url: `https://example.test${pathname}`, headers, signal },
            clientId: 'client-1',
            respondWith: (value) => Promise.resolve(value).then(resolve, reject),
        });
    });
}

/** `tile-request` に決まった答えを返すページ。 */
function pageAnswering(answer) {
    return {
        type: 'window',
        focused: true,
        postMessage: (message, transfer) => {
            const port = transfer[0];
            // ポートの相手側は SW 内の port1。MessageChannel は非同期なので、
            // そのまま postMessage すれば onmessage が発火する。
            port.postMessage(answer);
        },
    };
}

test('何も無いタイルは透明な絵として 200 で返る', async () => {
    const worker = loadWorker({ client: pageAnswering({ result: null, outcome: 'empty' }) });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    const body = new Uint8Array(await response.arrayBuffer());
    assert.ok(body.length > 0, '本体が空では地図が描けない');
    assert.deepEqual([...body.slice(0, 4)], [137, 80, 78, 71], 'PNG のシグネチャ');
});

test('描けなかったタイルは 503 で返り、キャッシュされない', async () => {
    const worker = loadWorker({ client: pageAnswering({ result: null, outcome: 'failed' }) });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('retry-after'), '1');
});

test('答えるページが居ないときも、空ではなく失敗として返る', async () => {
    const worker = loadWorker({ client: null });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 503);
});

test('古いページ（outcome を送らない）は今まで通り空として扱う', async () => {
    const worker = loadWorker({ client: pageAnswering({ result: null }) });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 200);
});

test('描けたタイルはその中身が返る', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const worker = loadWorker({ client: pageAnswering({ result: png, outcome: 'tile' }) });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 200);
    const body = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual([...body], [...png]);
});

// ページ側の図形タイル（ShapeTileSet.fetchTile）は、ワーカーが描くタイルを自分で fetch し直す。
// 再起動して図形を忘れたワーカーがそれをまたページへ回すと、ページとワーカーが同じタイルを
// 延々と投げ合い、数分でブラウザがメモリを使い果たした（1 分に数万件の要求）。
test('ページからの読み直しは、知らない経路ならページへ戻さず missing で返る', async () => {
    let asked = 0;
    const page = pageAnswering({ result: null, outcome: 'empty' });
    const worker = loadWorker({ client: { ...page, postMessage: (...a) => { asked++; page.postMessage(...a); } } });
    const response = await fetchTile(worker.onFetch, undefined, new Headers({ 'X-MC-Tile-Relay': '1' }));
    worker.close();
    assert.equal(asked, 0, 'ページへ回すとページがまた fetch してループになる');
    assert.equal(response.status, 503, '空として答えると地図がその穴を覚えてしまう');
    assert.equal(response.headers.get('x-mc-tile-route'), 'missing');
    assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('地図からの要求は、知らない経路でも今まで通りページへ回る', async () => {
    let asked = 0;
    const page = pageAnswering({ result: null, outcome: 'empty' });
    const worker = loadWorker({ client: { ...page, postMessage: (...a) => { asked++; page.postMessage(...a); } } });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(asked, 1);
    assert.equal(response.status, 200);
});

// 地図がズームやパンで要らなくなったタイルを描き続けると、画面に残るタイルがその後ろで
// 待たされる。ピンチ 1 回で途中のズームのタイルが数十枚積まれ、5 秒の打ち切りで失敗に
// なって地図がまた要求する（Pixel 5a で 1 回のピンチに 6 秒以上）。地図が要求を捨てたら
// ページに伝え、待つのもやめる。ただし Chromium はページ側の中止を SW の request.signal に
// 伝えないので、そこでは下の 5 秒打ち切りの中止だけが届く。

/** 答えず、届いたポートと、そのポートに来た中止の知らせを控えるページ。 */
function pageHolding() {
    const seen = { requests: 0, aborts: 0 };
    return {
        seen,
        type: 'window',
        focused: true,
        postMessage: (message, transfer) => {
            seen.requests++;
            transfer[0].onmessage = (event) => {
                if (event.data?.type === 'abort') seen.aborts++;
            };
        },
    };
}

test('地図が要求を捨てたら、ページに中止を伝えて待たずに返る', async () => {
    const page = pageHolding();
    const worker = loadWorker({ client: page });
    const map = new AbortController();
    const started = Date.now();
    const pending = fetchTile(worker.onFetch, undefined, undefined, map.signal);
    await new Promise((r) => setTimeout(r, 20));
    map.abort();
    await pending;
    await new Promise((r) => setTimeout(r, 20));
    worker.close();
    assert.ok(Date.now() - started < 1000, '5 秒の打ち切りを待ってはいけない');
    assert.equal(page.seen.requests, 1);
    assert.equal(page.seen.aborts, 1, 'ページが描くのをやめられるように知らせる');
});

// Chromium は地図が捨てた要求を SW に伝えない（FetchEvent の signal が発火しない）。
// そこで頼れるのは 5 秒の打ち切りだけで、打ち切った後もページが描き続けると、
// 地図が要求し直した同じタイルをもう一度描くことになる。
test('5 秒で打ち切ったら、ページにも中止を伝える', async () => {
    const page = pageHolding();
    // 5 秒を待たずに打ち切らせる。
    const fast = {
        setTimeout: (fn, ms) => setTimeout(fn, ms >= 5000 ? 10 : ms),
        clearTimeout,
    };
    const worker = loadWorker({ client: page, timers: fast });
    const response = await fetchTile(worker.onFetch);
    await new Promise((r) => setTimeout(r, 20));
    worker.close();
    assert.equal(response.status, 503, '地図が要求し直せるように失敗で返す');
    assert.equal(page.seen.aborts, 1, 'ページが答えを描き続けないように知らせる');
});

test('捨てられた後の要求はページへ回さない', async () => {
    const page = pageHolding();
    const worker = loadWorker({ client: page });
    const map = new AbortController();
    map.abort();
    await fetchTile(worker.onFetch, undefined, undefined, map.signal);
    worker.close();
    assert.equal(page.seen.requests, 0);
});

test('ページは中止の知らせを provider に渡し、捨てられた要求は描かない', async () => {
    const { LocalTileServer } = await import('../dist/index.mjs');
    const server = LocalTileServer.startServer();
    const seen = [];
    server.register('cancel-route', { renderTile: (request, signal) => { seen.push(signal); return null; } });
    try {
        const live = new AbortController();
        await server.handleFetchOutcome('cancel-route', { x: 0, y: 0, z: 0 }, live.signal);
        assert.equal(seen[0], live.signal);

        const gone = new AbortController();
        gone.abort();
        const outcome = await server.handleFetchOutcome('cancel-route', { x: 0, y: 0, z: 0 }, gone.signal);
        assert.equal(outcome.kind, 'failed', '空と答えると地図が穴を覚える');
        assert.equal(seen.length, 1);
    } finally {
        server.unregister('cancel-route');
    }
});
