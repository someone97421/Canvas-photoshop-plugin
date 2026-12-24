// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ImagePreview from '../../../tsx/components/ImagePreview';

const host = vi.hoisted(() => ({ thumbnail: vi.fn(), original: vi.fn() }));
vi.mock('@sdppp/common', () => ({ sdpppSDK: { plugins: { photoshop: {
    'fileResource.thumbnail': host.thumbnail, getImageBase64: host.original,
} } } }));

const thumb = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPgikqZBgACmQFfaCphEAAAAABJRU5ErkJggg==';
const original = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGPgikqZBsIACqkCvStml+0AAAAASUVORK5CYII=';
const output = { source: 'canvas', url: 'https://nas/outputs/project/asset?filename=result.png' };
let root: Root;
let panel: HTMLDivElement;
const render = (previewResource?: string, thumbnail?: string) => act(async () => {
    root.render(<ImagePreview images={[{ ...output, previewResource, thumbnail }]} currentIndex={0} />);
});
const card = () => panel.querySelector('img')!;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    panel = document.createElement('div');
    document.body.append(panel);
    root = createRoot(panel);
    host.thumbnail.mockReset().mockResolvedValue({ thumbnail: thumb });
    host.original.mockReset().mockResolvedValue({ base64: original });
});
afterEach(async () => {
    await act(async () => root.unmount());
    panel.remove();
    vi.unstubAllGlobals();
});

describe('NAS 画布 PNG 结果预览', () => {
    it('只用本地缩略图显示卡片，点击才读取同一资源的原图', async () => {
        await render('asset-a');
        expect(host.thumbnail).toHaveBeenCalledWith({ resource: 'asset-a', maxSize: 512 });
        expect(card().src).toBe(thumb);
        expect(host.original).not.toHaveBeenCalled();
        await act(async () => card().click());
        expect(host.original).toHaveBeenCalledWith({ token: 'asset-a' });
        expect(document.querySelector('.ant-image-preview-img')?.getAttribute('src')).toBe(original);
        expect(card().src).toBe(thumb);
    });
    it('缩略图破图时只读一次本地原图，不请求需要登录的地址', async () => {
        await render('asset-a', thumb);
        expect(host.thumbnail).not.toHaveBeenCalled();
        await act(async () => { card().dispatchEvent(new Event('error')); });
        expect(card().src).toBe(original);
        expect(host.original).toHaveBeenCalledOnce();
    });
    it('宿主无法读取缩略图和原图时显示错误，结束等待', async () => {
        host.thumbnail.mockRejectedValueOnce(new Error('无法生成缩略图'));
        host.original.mockResolvedValueOnce({ error: '资源已释放' });
        await render('asset-a');
        expect(panel.querySelector('[role="alert"]')?.textContent).toBe('资源已释放');
        expect(panel.querySelector('.ant-spin')).toBeNull();
    });
    it('宿主仅返回文件占位图时改用原图，解码失败时明确报错', async () => {
        await render('asset-a', 'data:image/svg+xml,%3Csvg%2F%3E');
        expect(card().src).toBe(original);
        await act(async () => { card().dispatchEvent(new Event('error')); });
        expect(panel.querySelector('[role="alert"]')?.textContent).toContain('预览');
        expect(host.original).toHaveBeenCalledOnce();
    });
    it('缩略图读取失败时可显示原图，切换后不回写旧结果', async () => {
        let resolve!: (value: { base64: string }) => void;
        host.thumbnail.mockResolvedValueOnce({ error: '无法生成缩略图' });
        host.original.mockReturnValueOnce(new Promise(done => { resolve = done; }));
        await render('asset-a');
        expect(host.original).toHaveBeenCalledOnce();
        await render('asset-b');
        await act(async () => resolve({ base64: original }));
        expect(card().src).toBe(thumb);
    });
    it('普通画布继续使用已有缩略图', async () => {
        await render(undefined, 'https://canvas/thumbnails/result.jpg');
        expect(card().src).toBe('https://canvas/thumbnails/result.jpg');
        expect(host.thumbnail).not.toHaveBeenCalled();
        expect(host.original).not.toHaveBeenCalled();
    });
});
