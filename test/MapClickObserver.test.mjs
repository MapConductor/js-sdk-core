import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BaseMapViewController, createGeoPoint } from '../dist/index.mjs';

/**
 * 地図クリックを横で聞く口（addMapClickObserver）。
 *
 * android-sdk の `MapClickObserverTest`、ios-sdk の `MapClickObserverTests` と 1 対 1 で対応する。
 *
 * - アプリのリスナーの後に、登録順で全員に届く（emitMapClick / notifyMapClick のどちらでも）。
 * - オーバーレイが取ったクリックは届かない（アプリのリスナーと同じ）。
 * - 返り値の関数で聞くのをやめる。
 */
class Controller extends BaseMapViewController {
  click(point) { this.notifyMapClick(point); }
}

test('observers hear map clicks after the app, and stop when told', () => {
  const c = new Controller();
  const heard = [];
  c.setMapClickListener((p) => heard.push(['app', p.latitude]));
  const stopA = c.addMapClickObserver((p) => heard.push(['a', p.latitude]));
  c.addMapClickObserver((p) => heard.push(['b', p.latitude]));
  c.emitMapClick(createGeoPoint({ latitude: 1, longitude: 0 }));
  c.click(createGeoPoint({ latitude: 2, longitude: 0 }));
  stopA();
  c.emitMapClick(createGeoPoint({ latitude: 3, longitude: 0 }));
  assert.deepEqual(heard, [['app', 1], ['a', 1], ['b', 1], ['app', 2], ['a', 2], ['b', 2], ['app', 3], ['b', 3]]);
});

test('a click an overlay takes is not a map click for the observers either', () => {
  const c = new Controller();
  const heard = [];
  c.addMapClickObserver((p) => heard.push(p.latitude));
  c.dispatchMarkerTap = () => true;
  c.dispatchTap(createGeoPoint({ latitude: 1, longitude: 0 }));
  c.dispatchMarkerTap = () => false;
  c.dispatchOverlayTap = () => false;
  c.dispatchTap(createGeoPoint({ latitude: 2, longitude: 0 }));
  assert.deepEqual(heard, [2]);
});
