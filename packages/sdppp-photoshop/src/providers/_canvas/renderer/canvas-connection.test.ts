import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
    catalogs: new Map<string, () => Promise<unknown[]>>(),
    discover: vi.fn(async (url: string) => url),
    login: vi.fn(async (_url: string, username: string, _password: string) => ({ username, token: `token-${username}` })),
    status: vi.fn(async (_url: string, _token?: string) => ({ version: 'test' })),
    projects: vi.fn(async (url: string, _token?: string) => [{ id: url, name: url }]),
    preparing: false,
    storage: null as string | null,
    setStorage: vi.fn(async (_input: { key: string; value: string }) => {}),
}));
vi.mock('@sdppp/common', () => ({ sdpppSDK: { plugins: { photoshop: {
    getStorage: async () => ({ value: mocks.storage }), setStorage: mocks.setStorage, removeStorage: async () => {},
} } } }));
vi.mock('./canvas-run', () => ({ canvasRunStore: { getState: () => ({ preparing: mocks.preparing }) } }));
vi.mock('../client', () => ({
    discoverCanvasBackend: mocks.discover,
    loginCanvasNas: mocks.login,
    CanvasClient: class {
        constructor(readonly baseUrl: string, readonly token?: string) {}
        getStatus() { return mocks.status(this.baseUrl, this.token); }
        listImageCapabilities() { return mocks.catalogs.get(this.token ?? this.baseUrl)?.() ?? Promise.resolve([]); }
        listProjects() { return mocks.projects(this.baseUrl, this.token); }
    },
}));
import { canvasProjectKey, canvasStore } from './canvas.store';
import { canvasConnectionStore, connectCanvas, initializeCanvasConnection } from './canvas-connection';
beforeEach(() => {
    vi.clearAllMocks();
    mocks.catalogs.clear(); mocks.preparing = false; mocks.storage = null;
    canvasStore.setState({ backendUrl: 'http://original', nasSession: null, projects: [], capabilities: [], projectId: '', modelId: '', nodeType: '', providerId: '' });
});
describe('画布连接事务', () => {
    it('重复挂载只初始化一次，不重复发现后端', async () => {
        await Promise.all([initializeCanvasConnection(), initializeCanvasConnection()]);
        expect(mocks.status).toHaveBeenCalledOnce();
        expect(mocks.discover).toHaveBeenCalledOnce();
    });
    it('迟到的旧请求不覆盖新服务和目录', async () => {
        let finish!: (value: any[]) => void;
        const started = new Promise<void>((resolve) => {
            mocks.catalogs.set('http://old', () => new Promise((resolveCatalog) => { finish = resolveCatalog; resolve(); }));
        });
        const old = connectCanvas('http://old');
        await started;
        await connectCanvas('http://new');
        finish([]); await old;
        expect(canvasStore.getState()).toMatchObject({ backendUrl: 'http://new', projectId: 'http://new' });
        expect(canvasConnectionStore.getState()).toMatchObject({ ready: true, loading: false });
    });
    it('区分服务在线与能力目录失败，失败不发布半份目录', async () => {
        mocks.catalogs.set('http://broken', async () => { throw new Error('图片能力未注册'); });
        await connectCanvas('http://broken');
        expect(canvasConnectionStore.getState()).toMatchObject({ ready: false, error: '加载图片能力失败：图片能力未注册' });
        expect(canvasStore.getState().backendUrl).toBe('http://original');
    });
    it('NAS 初始化用已保存的会话恢复项目，不查找本机', async () => {
        const nasSession = { username: 'alice', token: 'restored' };
        mocks.storage = JSON.stringify({ version: 1, state: { backendUrl: 'http://nas', nasSession, projectId: 'saved' } });
        mocks.projects.mockResolvedValueOnce([{ id: 'first', name: '首个项目' }, { id: 'saved', name: '保存的项目' }]);
        vi.resetModules();
        const connection = await import('./canvas-connection');
        const { canvasStore: restoredStore } = await import('./canvas.store');
        await Promise.all([connection.initializeCanvasConnection(), connection.initializeCanvasConnection()]);
        expect(mocks.discover).not.toHaveBeenCalled();
        expect(mocks.login).not.toHaveBeenCalled();
        expect(mocks.status).toHaveBeenCalledOnce();
        expect(mocks.status).toHaveBeenCalledWith('http://nas', 'restored');
        expect(restoredStore.getState()).toMatchObject({ backendUrl: 'http://nas', nasSession, projectId: 'saved' });
        expect(connection.canvasConnectionStore.getState().ready).toBe(true);
    });
    it('同地址同账号复用会话，切换账号重新选项目', async () => {
        const nasSession = { username: 'alice', token: 'old-token' };
        canvasStore.setState({ backendUrl: 'http://nas', nasSession, projectId: 'saved' });
        const projects = [{ id: 'first', name: '首个项目' }, { id: 'saved', name: '同 ID 项目' }];
        mocks.projects.mockResolvedValueOnce(projects).mockResolvedValueOnce(projects);
        await connectCanvas(' http://nas/ ', true, { mode: 'nas', username: ' ALICE ' });
        expect(mocks.login).not.toHaveBeenCalled();
        expect(mocks.discover).not.toHaveBeenCalled();
        expect(mocks.status).toHaveBeenCalledWith('http://nas', 'old-token');
        expect(canvasStore.getState().projectId).toBe('saved');
        await connectCanvas('http://nas', false, { mode: 'nas', username: ' Bob ', password: 'new-password' });
        expect(mocks.login).toHaveBeenCalledWith('http://nas', 'bob', 'new-password');
        expect(canvasStore.getState()).toMatchObject({ backendUrl: 'http://nas', projectId: 'first', nasSession: { username: 'bob', token: 'token-bob' } });
    });
    it('NAS 切换失败、会话过期和地址改变时保留原连接', async () => {
        const nasSession = { username: 'alice', token: 'old-token' };
        canvasStore.setState({ backendUrl: 'http://nas', nasSession, projectId: 'saved', projects: [{ id: 'saved', name: '原项目', updatedAt: 0 }] });
        const committed = canvasStore.getState();
        mocks.login.mockRejectedValueOnce(new Error('账号或密码错误'));
        await connectCanvas('http://nas', false, { mode: 'nas', username: 'bob', password: 'bad' });
        expect(canvasConnectionStore.getState().error).toContain('账号或密码错误');
        expect(canvasStore.getState()).toBe(committed);
        mocks.catalogs.set('token-bob', async () => { throw new Error('图片目录加载失败'); });
        await connectCanvas('http://nas', false, { mode: 'nas', username: 'bob', password: 'good' });
        expect(canvasConnectionStore.getState().error).toContain('图片目录加载失败');
        expect(canvasStore.getState()).toBe(committed);
        mocks.status.mockRejectedValueOnce(new Error('NAS 登录已失效，请在画布设置中重新输入密码登录'));
        await connectCanvas(undefined, true);
        expect(canvasConnectionStore.getState().error).toContain('重新输入密码登录');
        expect(canvasStore.getState()).toBe(committed);
        mocks.status.mockClear();
        await connectCanvas('http://other', true);
        expect(canvasConnectionStore.getState().error).toContain('请输入 NAS 密码');
        expect(mocks.status).not.toHaveBeenCalled();
        expect(mocks.discover).not.toHaveBeenCalled();
        expect(canvasStore.getState()).toBe(committed);
    });
    it('迟到的 NAS 登录不覆盖本地连接，本地切换清除原会话', async () => {
        canvasStore.setState({ backendUrl: 'http://nas', nasSession: { username: 'alice', token: 'old-token' } });
        let finish!: (session: { username: string; token: string }) => void;
        const started = new Promise<void>((resolve) => {
            mocks.login.mockImplementationOnce(() => new Promise((resolveLogin) => { finish = resolveLogin; resolve(); }));
        });
        const old = connectCanvas('http://nas', false, { mode: 'nas', username: 'bob', password: 'password' });
        await started;
        await connectCanvas('http://local', true, { mode: 'local' });
        finish({ username: 'bob', token: 'late-token' });
        await old;
        expect(mocks.status).toHaveBeenCalledOnce();
        expect(mocks.status).toHaveBeenCalledWith('http://local', undefined);
        expect(canvasStore.getState()).toMatchObject({ backendUrl: 'http://local', projectId: 'http://local', nasSession: null });
        expect(canvasConnectionStore.getState()).toMatchObject({ ready: true, loading: false, error: '' });
    });
    it('只在连接成功后保存会话，持久化不包含密码', async () => {
        mocks.setStorage.mockClear();
        let finish!: (projects: { id: string; name: string }[]) => void;
        const started = new Promise<void>((resolve) => {
            mocks.projects.mockImplementationOnce(() => new Promise((resolveProjects) => { finish = resolveProjects; resolve(); }));
        });
        const pending = connectCanvas('http://nas', false, { mode: 'nas', username: 'alice', password: 'secret-password' });
        await started;
        expect(mocks.setStorage).not.toHaveBeenCalled();
        expect(canvasStore.getState()).toMatchObject({ backendUrl: 'http://original', nasSession: null, projectId: '' });
        finish([{ id: 'nas-project', name: 'NAS 项目' }]);
        await pending;
        expect(mocks.setStorage).toHaveBeenCalledOnce();
        const { value } = mocks.setStorage.mock.calls[0][0];
        expect(JSON.parse(value).state).toMatchObject({ backendUrl: 'http://nas', projectId: 'nas-project', nasSession: { username: 'alice', token: 'token-alice' } });
        expect(value).not.toContain('password');
    });
    it('草稿键区分 NAS 账号，换 token 时沿用原草稿键', () => {
        const key = (username: string, token = 'token') => canvasProjectKey('http://nas', 'project', { username, token });
        expect(key('alice')).not.toBe(key('bob'));
        expect(key('alice')).toBe(key('alice', 'renewed-token'));
        expect(canvasProjectKey('http://nas', 'project', null)).toBe('http://nas::project');
    });
    it('参考图准备期间不改变连接', async () => {
        mocks.preparing = true;
        await connectCanvas('http://new');
        expect(mocks.status).not.toHaveBeenCalled();
    });
    it('旧草稿迁移保留参数和参考图，并按后端地址隔离', async () => {
        const migrated: any = await canvasStore.persist.getOptions().migrate!({
            backendUrl: 'http://saved', providerId: 'p', nodeType: 'n', modelId: 'm',
            commonValuesByProject: { project: { prompt: '保留提示词', __canvasReferenceImages: ['asset'] } },
            valuesByModel: { 'project::n::m': { resolution: '4K' } },
        }, 0);
        expect(migrated.commonValuesByProject['http://saved::project']).toEqual({ prompt: '保留提示词', __canvasReferenceImages: ['asset'] });
        expect(migrated.valuesByModel['http://saved::project::n::m']).toEqual({ resolution: '4K' });
        expect(migrated.selectionByProvider.p).toEqual({ nodeType: 'n', modelId: 'm' });
    });
    it('损坏的持久化数据显示错误，不永久卡在初始化', async () => {
        mocks.storage = '{invalid'; vi.resetModules();
        const connection = await import('./canvas-connection');
        await connection.initializeCanvasConnection();
        expect(connection.canvasConnectionStore.getState().error).toContain('无法读取已保存');
        expect(connection.canvasConnectionStore.getState().loading).toBe(false);
        expect(mocks.status).not.toHaveBeenCalled();
        await connection.connectCanvas('http://manual');
        expect(connection.canvasConnectionStore.getState().ready).toBe(true);
    });

});
