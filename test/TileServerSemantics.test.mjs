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
function loadWorker({ client, timers = { setTimeout, clearTimeout }, globals = {} }) {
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
        ...globals,
    };
    context.globalThis = context;
    vm.createContext(context);
    vm.runInContext(source, context);
    return {
        onFetch: listeners.get('fetch'),
        onMessage: listeners.get('message'),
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

// 失敗したタイルに ✕ を描く（LocalTileServer.configure({ showFailedTiles })）。
// 既定は今まで通り 503 で、地図が要求し直す。✕ は絵なので地図に残り、要求し直されない。
// 空のタイル（透明）と失敗したタイル（✕）を見分けるための、開発中だけの設定。

/** 線を引いた回数と、出来上がった絵の大きさを控える OffscreenCanvas。 */
function fakeCanvas() {
    const drawn = { sizes: [], lines: 0, strokes: 0 };
    class OffscreenCanvas {
        constructor(width, height) {
            this.width = width;
            this.height = height;
        }
        getContext() {
            return {
                beginPath() {},
                moveTo() {},
                lineTo() { drawn.lines++; },
                stroke() { drawn.strokes++; },
            };
        }
        async convertToBlob() {
            drawn.sizes.push(this.width);
            return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, this.width & 255])], { type: 'image/png' });
        }
    }
    return { drawn, OffscreenCanvas };
}

/** 先に `deadline` で期限と ✕ の可否を伝え、それから `answer` を返すページ。 */
function pageSaying(deadline, answer) {
    const seen = { aborts: 0 };
    return {
        seen,
        type: 'window',
        focused: true,
        postMessage: (message, transfer) => {
            const port = transfer[0];
            port.onmessage = (event) => {
                if (event.data?.type === 'abort') seen.aborts++;
            };
            port.postMessage({ type: 'deadline', timeoutMs: 5000, ...deadline });
            if (answer) port.postMessage(answer);
        },
    };
}

test('ページが ✕ を許したタイルは、描けなければ ✕ の絵で返り、キャッシュされない', async () => {
    const canvas = fakeCanvas();
    const worker = loadWorker({
        client: pageSaying({ showFailed: true }, { result: null, outcome: 'failed' }),
        globals: { OffscreenCanvas: canvas.OffscreenCanvas },
    });
    const response = await fetchTile(worker.onFetch, '/__tiles/route/256/10/1/2@2x.png');
    worker.close();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-mc-tile-outcome'), 'failed');
    assert.deepEqual(canvas.drawn.sizes, [512], 'タイルの一辺 × 画素比の大きさで描く');
    assert.equal(canvas.drawn.lines, 2, '対角線 2 本');
});

// ベクタータイルのようにデータを配る経路で ✕ の PNG を返すと、読む側はそれを
// 「中身の無いタイル」と読み、透明な絵を作って地図に残してしまう（ブラウザで確認済み）。
test('ページが ✕ を許さないタイル（データの経路）は、showFailedTiles でも 503 のまま', async () => {
    const canvas = fakeCanvas();
    const worker = loadWorker({
        client: pageSaying({ showFailed: false }, { result: null, outcome: 'failed' }),
        globals: { OffscreenCanvas: canvas.OffscreenCanvas },
    });
    worker.onMessage({ data: { type: 'sw-config', config: { showFailedTiles: true } } });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 503);
    assert.equal(canvas.drawn.sizes.length, 0);
});

test('何も言わないページ（古いページ）のタイルには ✕ を描かない', async () => {
    const canvas = fakeCanvas();
    const worker = loadWorker({
        client: pageAnswering({ result: null, outcome: 'failed' }),
        globals: { OffscreenCanvas: canvas.OffscreenCanvas },
    });
    worker.onMessage({ data: { type: 'sw-config', config: { showFailedTiles: true } } });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 503);
});

test('答えるページが居ないときは、経路が絵かデータか分からないので ✕ を描かない', async () => {
    const canvas = fakeCanvas();
    const worker = loadWorker({ client: null, globals: { OffscreenCanvas: canvas.OffscreenCanvas } });
    worker.onMessage({ data: { type: 'sw-config', config: { showFailedTiles: true } } });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 503);
});

test('打ち切ったタイルも ✕ になり、ページには中止を伝える', async () => {
    const canvas = fakeCanvas();
    const page = pageSaying({ showFailed: true }, null);
    const fast = { setTimeout: (fn, ms) => setTimeout(fn, ms >= 5000 ? 10 : ms), clearTimeout };
    const worker = loadWorker({ client: page, timers: fast, globals: { OffscreenCanvas: canvas.OffscreenCanvas } });
    const response = await fetchTile(worker.onFetch);
    await new Promise((r) => setTimeout(r, 20));
    worker.close();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-mc-tile-outcome'), 'failed');
    assert.equal(page.seen.aborts, 1);
});

test('地図が捨てた要求には ✕ を描かない', async () => {
    const canvas = fakeCanvas();
    const page = pageSaying({ showFailed: true }, null);
    const worker = loadWorker({ client: page, globals: { OffscreenCanvas: canvas.OffscreenCanvas } });
    const map = new AbortController();
    const pending = fetchTile(worker.onFetch, undefined, undefined, map.signal);
    await new Promise((r) => setTimeout(r, 20));
    map.abort();
    const response = await pending;
    worker.close();
    assert.equal(response.status, 503);
    assert.equal(canvas.drawn.sizes.length, 0);
});

/** 先に期限を伝え、`answerAfter` ms 後に答える（null なら答えない）ページ。 */
function pageWithDeadline(timeoutMs, answerAfter, answer) {
    const seen = { aborts: 0 };
    return {
        seen,
        type: 'window',
        focused: true,
        postMessage: (message, transfer) => {
            const port = transfer[0];
            port.onmessage = (event) => {
                if (event.data?.type === 'abort') seen.aborts++;
            };
            port.postMessage({ type: 'deadline', timeoutMs });
            if (answerAfter != null) setTimeout(() => port.postMessage(answer), answerAfter);
        },
    };
}

test('ページが長めの期限を伝えれば、既定の打ち切りを過ぎても待つ', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9]);
    // 既定の 5 秒は 10 ms に縮め、ページが伝える 300 ms はそのまま。
    const fast = { setTimeout: (fn, ms) => setTimeout(fn, ms === 5000 ? 10 : ms), clearTimeout };
    const page = pageWithDeadline(300, 80, { result: png, outcome: 'tile' });
    const worker = loadWorker({ client: page, timers: fast });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 200);
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [...png]);
    assert.equal(page.seen.aborts, 0);
});

test('伝えた期限を過ぎたら打ち切る', async () => {
    const page = pageWithDeadline(60, null);
    const worker = loadWorker({ client: page });
    const started = Date.now();
    const response = await fetchTile(worker.onFetch);
    const waited = Date.now() - started;
    await new Promise((r) => setTimeout(r, 20));
    worker.close();
    assert.equal(response.status, 503);
    assert.ok(waited >= 50 && waited < 1000, `60 ms で打ち切るはずが ${waited} ms`);
    assert.equal(page.seen.aborts, 1);
});

test('期限 Infinity なら打ち切らない', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 7]);
    const fast = { setTimeout: (fn, ms) => setTimeout(fn, ms >= 5000 ? 10 : ms), clearTimeout };
    const page = pageWithDeadline(Infinity, 80, { result: png, outcome: 'tile' });
    const worker = loadWorker({ client: page, timers: fast });
    const response = await fetchTile(worker.onFetch);
    worker.close();
    assert.equal(response.status, 200);
});

test('timeoutMs は正の数か Infinity だけ受け付ける', async () => {
    const { LocalTileServer } = await import('../dist/index.mjs');
    const server = LocalTileServer.startServer();
    const provider = { renderTile: () => null };
    for (const bad of [0, -1, NaN]) {
        assert.throws(() => server.configure({ timeoutMs: bad }), RangeError);
        assert.throws(() => server.register('bad-route', provider, { timeoutMs: bad }), RangeError);
    }
    assert.equal(server.hasProvider('bad-route'), false, '受け付けなかった経路は登録しない');
    server.register('slow-route', provider, { timeoutMs: Infinity });
    server.configure({ timeoutMs: 30_000, showFailedTiles: false });
    server.unregister('slow-route');
    server.configure({ timeoutMs: 5000 });
});

/**
 * ページ側の LocalTileServer を、偽の Service Worker の下で動かす。
 * tile-request を 1 件送り、ページがポートに返したものを全部集める。
 */
async function askPage(server, pathname) {
    const replies = [];
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => replies.push(event.data);
    pageListeners.message({ data: { type: 'tile-request', pathname }, ports: [channel.port2] });
    await new Promise((r) => setTimeout(r, 20));
    channel.port1.close();
    channel.port2.close();
    return replies;
}

const pageListeners = {};

test('ページは経路ごとに期限と ✕ の可否を伝え、データの経路には ✕ を許さない', async () => {
    const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
            serviceWorker: {
                controller: { postMessage: () => {} },
                register: () => Promise.resolve(),
                addEventListener: (type, fn) => { pageListeners[type] = fn; },
            },
        },
    });
    globalThis.location = new URL('https://example.test/');
    const { LocalTileServer } = await import('../dist/index.mjs');
    const server = LocalTileServer.startServer();
    try {
        server.startServiceWorker('/tile-sw.js');
        const failing = { renderTile: () => { throw new Error('boom'); } };
        server.register('pictures', failing);
        server.register('vectors', failing, { content: 'data', timeoutMs: 20_000 });

        // 既定のまま（5 秒、✕ なし）なら何も言わない。
        let replies = await askPage(server, '/__tiles/pictures/256/1/0/0.png');
        assert.equal(replies.filter((m) => m.type === 'deadline').length, 0);

        server.configure({ showFailedTiles: true });
        replies = await askPage(server, '/__tiles/pictures/256/1/0/0.png');
        assert.deepEqual(
            replies.find((m) => m.type === 'deadline'),
            { type: 'deadline', timeoutMs: 5000, showFailed: true, config: { showFailedTiles: true } },
        );
        assert.equal(replies.at(-1).outcome, 'failed');

        replies = await askPage(server, '/__tiles/vectors/256/1/0/0.png');
        const deadline = replies.find((m) => m.type === 'deadline');
        assert.equal(deadline.showFailed, false, 'データを ✕ の絵で答えてはいけない');
        assert.equal(deadline.timeoutMs, 20_000);
    } finally {
        server.configure({ showFailedTiles: false });
        server.unregister('pictures');
        server.unregister('vectors');
        delete globalThis.location;
        if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
    }
});
