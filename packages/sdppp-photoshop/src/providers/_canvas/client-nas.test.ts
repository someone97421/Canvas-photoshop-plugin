import { beforeEach, describe, expect, it, vi } from 'vitest';
const host = vi.hoisted(() => ({ fetch: vi.fn(), register: vi.fn(), taskOptions: null as any }));
vi.mock('@sdppp/common', () => ({ sdpppSDK: { plugins: {
    photoshop: { proxiedFetch: host.fetch }, fetchProxy: { registerProxyDomains: host.register },
} } }));
vi.mock('../base/Task', () => ({ Task: class {
    constructor(_id: string, options: unknown) { host.taskOptions = options; }
} }));
import { CanvasClient, loginCanvasNas } from './client';
const ok = (data: unknown) => ({ success: true, status: 200, data: { success: true, data } });
beforeEach(() => { host.fetch.mockReset(); host.register.mockReset(); host.taskOptions = null; });

describe('Photoshop NAS 请求', () => {
    it('使用插件登录协议，读取账号令牌而非 Cookie', async () => {
        host.fetch.mockResolvedValue(ok({ role: 'user', username: 'alice', token: 'alice-token' }));
        expect(await loginCanvasNas('http://nas:48050/', ' ALICE ', 'password')).toEqual({ username: 'alice', token: 'alice-token' });
        expect(host.fetch).toHaveBeenCalledWith(expect.objectContaining({
            url: 'http://nas:48050/__gateway/api/login', method: 'POST', bodyType: 'json',
            body: { username: 'alice', password: 'password', remember: true, client: 'photoshop' },
        }));
    });
    it('旧网关或管理员响应不会伪装成连接成功，登录错误原样展示', async () => {
        host.fetch.mockResolvedValueOnce(ok({ role: 'user', redirect: '/' }));
        await expect(loginCanvasNas('http://nas', 'alice', 'password')).rejects.toThrow('请更新 NAS');
        host.fetch.mockResolvedValueOnce(ok({ role: 'admin' }));
        await expect(loginCanvasNas('http://nas', 'admin', 'password')).rejects.toThrow('管理员账号');
        host.fetch.mockResolvedValueOnce({ success: false, status: 401, data: { success: false, error: '账号或密码错误' } });
        await expect(loginCanvasNas('http://nas', 'alice', 'bad')).rejects.toThrow('账号或密码错误');
    });
    it('同一地址的客户端各自固定账号，本地请求不附带 NAS 凭据', async () => {
        host.fetch.mockResolvedValue(ok([]));
        const alice = new CanvasClient('http://nas', 'alice-token');
        const bob = new CanvasClient('http://nas', 'bob-token');
        await alice.listProjects(); await bob.listProjects(); await alice.listProjects();
        await new CanvasClient('http://local').listProjects();
        expect(host.fetch.mock.calls.map(([request]) => request.headers['x-canvas-nas-session']))
            .toEqual(['alice-token', 'bob-token', 'alice-token', undefined]);
    });
    it('健康检查、上传和上传后轮询均携带固定会话', async () => {
        host.fetch.mockResolvedValueOnce({ success: true, status: 200, data: { status: 'ok' } })
            .mockResolvedValueOnce(ok({ id: 'asset' }))
            .mockResolvedValueOnce(ok({ id: 'asset', status: 'ready' }));
        const client = new CanvasClient('http://nas', 'alice-token');
        await client.getStatus();
        await client.uploadAsset('project', { type: 'resource', resource: 'uxp://content/image', fileName: 'image.png' });
        for (const [request] of host.fetch.mock.calls) expect(request.headers['x-canvas-nas-session']).toBe('alice-token');
        expect(host.fetch.mock.calls[1][0].bodyType).toBe('formData');
    });
    it('任务轮询、取消和结果下载保持原账号，凭据不进入 URL', async () => {
        host.fetch.mockResolvedValue(ok({ id: 'task', modelId: 'model' }));
        const task = await new CanvasClient('http://nas', 'alice-token').run('project', 'node');
        expect(task).toBeDefined();
        await host.taskOptions.statusGetter('task');
        await host.taskOptions.canceler('task');
        host.fetch.mockResolvedValue(ok([{ id: 'output', filename: 'result.png', thumbnailPath: 'thumb.webp' }]));
        const output = await host.taskOptions.resultGetter('task', { rawData: {
            status: 'succeeded', result: { outputAssetIds: ['output'], outputPaths: ['result.png'] },
        } });
        for (const [request] of host.fetch.mock.calls) expect(request.headers['x-canvas-nas-session']).toBe('alice-token');
        expect(output[0].headers).toEqual({ 'x-canvas-nas-session': 'alice-token' });
        expect(output[0].url).not.toContain('token');
        expect(output[0].thumbnail).toBeUndefined();
    });
    it('会话失效时要求重新登录，不重试或改连其他账号', async () => {
        host.fetch.mockResolvedValue({ success: false, status: 401, data: { error: '未登录或登录已失效' } });
        const client = new CanvasClient('http://nas', 'expired');
        await expect(client.getStatus()).rejects.toThrow('重新输入密码');
        await expect(client.listProjects()).rejects.toThrow('重新输入密码');
        await expect(client.uploadAsset('project', { type: 'resource', resource: 'uxp://content/image', fileName: 'image.png' }))
            .rejects.toThrow('重新输入密码');
        expect(host.fetch).toHaveBeenCalledTimes(3);
    });
});
