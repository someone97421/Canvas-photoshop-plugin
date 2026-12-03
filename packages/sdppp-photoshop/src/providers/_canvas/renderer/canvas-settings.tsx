import { Alert, Button, Flex, Input, Select, Tooltip, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { canvasStore, DEFAULT_CANVAS_LOCAL_URL } from './canvas.store';
import { canvasConnectionStore, connectCanvas } from './canvas-connection';
import { canvasRunStore } from './canvas-run';

type ConnectionMode = 'local' | 'nas';

export function CanvasSettings() {
    const { backendUrl, nasSession, projectId, projects, setProjectId } = canvasStore();
    const { loading, status, error } = canvasConnectionStore();
    const preparing = canvasRunStore((state) => state.preparing);
    const [mode, setMode] = useState<ConnectionMode>(nasSession ? 'nas' : 'local');
    const [localUrl, setLocalUrl] = useState(nasSession ? DEFAULT_CANVAS_LOCAL_URL : backendUrl);
    const [nasUrl, setNasUrl] = useState(nasSession ? backendUrl : '');
    const [username, setUsername] = useState(nasSession?.username ?? '');
    const [password, setPassword] = useState('');
    const savedUsername = nasSession?.username;
    useEffect(() => {
        if (savedUsername) {
            setMode('nas');
            setNasUrl(backendUrl);
            setUsername(savedUsername);
        } else {
            setMode('local');
            setLocalUrl(backendUrl);
        }
    }, [backendUrl, savedUsername]);

    const busy = preparing || loading;
    const isNas = mode === 'nas';
    const draftUrl = isNas ? nasUrl : localUrl;
    const matchesConnection = draftUrl.trim().replace(/\/+$/, '') === backendUrl
        && (isNas ? username.trim().toLowerCase() === savedUsername : !nasSession);
    const submit = (discover = false) => {
        if (canvasConnectionStore.getState().loading || canvasRunStore.getState().preparing) return;
        if (isNas) {
            setPassword('');
            void connectCanvas(nasUrl, false, { mode: 'nas', username, password });
        } else {
            void connectCanvas(localUrl, discover, { mode: 'local' });
        }
    };

    return <Flex vertical gap={10} className="canvas-settings-page">
        <Flex gap={6}>
            <Select<ConnectionMode> aria-label="画布连接方式" value={mode} disabled={busy}
                options={[{ value: 'local', label: '本地画布' }, { value: 'nas', label: 'NAS 画布' }]}
                onChange={(value) => { setMode(value); setPassword(''); }} />
            {isNas && <Tooltip trigger={['hover', 'focus', 'click']}
                title="填写 NAS 网关地址，使用普通成员或组管理员账号。地址和账号未变时可留空密码刷新，登录失效后请重新输入密码。插件不保存密码。">
                <Button aria-label="NAS 连接说明">?</Button>
            </Tooltip>}
        </Flex>
        <Input aria-label={isNas ? 'NAS 网关地址' : '画布后端地址'} value={draftUrl} disabled={busy}
            onChange={(event) => (isNas ? setNasUrl : setLocalUrl)(event.target.value)}
            placeholder={isNas ? 'NAS 网关地址' : '画布后端地址'} />
        {isNas && <>
            <Input aria-label="NAS 账号" placeholder="NAS 账号" autoComplete="off" value={username}
                disabled={busy} onChange={(event) => setUsername(event.target.value)} />
            <Input.Password aria-label="NAS 密码" placeholder="NAS 密码" autoComplete="off" value={password}
                disabled={busy} onChange={(event) => setPassword(event.target.value)} />
        </>}
        <Flex gap={6}>
            <Button loading={loading} disabled={busy || (isNas && (!nasUrl.trim() || !username.trim()))}
                onClick={() => submit()}>{isNas ? '登录 / 刷新能力' : '连接 / 刷新能力'}</Button>
            {!isNas && <Button disabled={busy} onClick={() => submit(true)}>查找画布</Button>}
        </Flex>
        <Select aria-label="画布项目" value={matchesConnection ? projectId || undefined : undefined}
            placeholder="选择节点保存到哪个画布项目"
            options={projects.map((project) => ({ value: project.id, label: project.name }))}
            disabled={busy || !matchesConnection || !projects.length} onChange={setProjectId} />
        {status && <Typography.Text type="secondary">{status}</Typography.Text>}
        {error && <Alert type="error" showIcon message={error} />}
    </Flex>;
}
