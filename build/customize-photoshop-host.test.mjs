import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fitPlacedSmartObject, addCanvasDownloadHeaders } from './customize-photoshop-host.js';
import { placeSmartObject } from '../capabilities/resourcing/src/ps-adapter/actions/place-smart-object.js';

test('预置 Photoshop 宿主下载支持请求头，重复定制不重复注入', async () => {
  const html = await readFile(new URL('../packages/sdppp-photoshop/plugin/sdppp/photoshop.html', import.meta.url), 'utf8');
  const customized = addCanvasDownloadHeaders(html);
  assert.ok(customized.includes('fetch(_0x33bae1,_0x53cb0c.headers?{headers:_0x53cb0c.headers}:undefined)'));
  assert.ok(customized.includes("_0x1a4915.status===401&&_0x53cb0c.headers?.['x-canvas-nas-session']"));
  assert.equal(addCanvasDownloadHeaders(customized), customized);
});

test('宿主实现改变时阻止漏打下载支持的安装包', () => {
  assert.throws(() => addCanvasDownloadHeaders('<html></html>'), /下载请求头/);
});

test('预置宿主以实测置入尺寸替换 DPI 估算，保留选区恢复且可重复打包', async () => {
  const html = await readFile(new URL('../packages/sdppp-photoshop/plugin/sdppp/photoshop.html', import.meta.url), 'utf8');
  const customized = fitPlacedSmartObject(addCanvasDownloadHeaders(html));
  assert.equal(fitPlacedSmartObject(customized), customized);
  const start = customized.indexOf('async function importImageImpl(');
  const source = customized.slice(start, customized.indexOf('async function getMaskImpl(', start));
  assert.ok(source.includes(placeSmartObject.toString()));
  assert.ok(!source.includes('dpiScale'));
  assert.match(source, /finally\{_0x1cd6f0&&await selectBoundaryRectOnDocument/);
  assert.doesNotThrow(() => new Function(source));
  assert.throws(() => fitPlacedSmartObject('<html></html>'), /原位贴回/);
});

function mockPhotoshop(transform) {
  const commands = [];
  const action = { async batchPlay([command]) {
    commands.push(command);
    return command._obj === 'get' ? [{ smartObjectMore: { transform } }] : [{}];
  } };
  return { action, commands };
}

const place = { _obj: 'placeEvent' };
const rect = { left: 100, top: 200, right: 450, bottom: 550 };

test('同一个 350px 选区，置入尺寸受分辨率或 PS 自动适配影响时仍贴回 350px', async () => {
  for (const size of [1024, 1024 * 72 / 300, 1024 * 300 / 72, 256]) {
    const { action, commands } = mockPhotoshop([0, 0, size, 0, size, size, 0, size]);
    await placeSmartObject(action, place, rect);
    assert.deepEqual(commands.map(c => c._obj), ['placeEvent', 'get', 'set', 'transform']);
    const transform = commands.at(-1);
    assert.ok(Math.abs(transform.width._value * size / 100 - 350) < 1e-8);
    assert.deepEqual(transform.width, transform.height);
    assert.equal(size / 2 + transform.offset.horizontal._value, 275);
    assert.equal(size / 2 + transform.offset.vertical._value, 375);
  }
});

test('横图等比居中，不拉伸到方形选区，保留亚像素偏移', async () => {
  const { action, commands } = mockPhotoshop([20.5, 50, 720.5, 50, 720.5, 400, 20.5, 400]);
  await placeSmartObject(action, place, rect);
  const transform = commands.at(-1);
  assert.equal(transform.width._value, 50);
  assert.equal(transform.height._value, 50);
  assert.equal(transform.offset.horizontal._value, -95.5);
  assert.equal(transform.offset.vertical._value, 150);
});

test('无边界只置入，尺寸和位置已匹配时不再变换', async () => {
  const { action, commands } = mockPhotoshop([100, 200, 450, 200, 450, 550, 100, 550]);
  await placeSmartObject(action, place);
  assert.deepEqual(commands, [place]);
  await placeSmartObject(action, place, rect);
  assert.deepEqual(commands.map(c => c._obj), ['placeEvent', 'placeEvent', 'get']);
});

test('置入失败或尺寸无效时不变换原图层', async () => {
  const { action, commands } = mockPhotoshop([]);
  await assert.rejects(placeSmartObject(action, place, rect), /完整边界/);
  assert.deepEqual(commands.map(c => c._obj), ['placeEvent', 'get']);
  await assert.rejects(placeSmartObject({ batchPlay: async () => [{ _obj: 'error', message: '置入失败' }] }, place, rect), /置入失败/);
});
