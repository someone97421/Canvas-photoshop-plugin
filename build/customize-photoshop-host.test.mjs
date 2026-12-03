import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { addCanvasDownloadHeaders } from './customize-photoshop-host.js';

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
