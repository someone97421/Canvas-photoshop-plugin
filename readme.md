# Canvas Photoshop Plugin

基于 SD-PPP 2.0 的自用 Photoshop 插件 fork，用于连接 XuanshangCanvas 后端，同时保留 ComfyUI 与 RunningHub 兼容能力。

## 当前结构

- Photoshop Webview 入口：`packages/sdppp-photoshop/src/index.tsx`
- Photoshop UXP 宿主入口：`packages/sdppp-photoshop/plugin/`
- ComfyUI Web 扩展入口：`typescripts/modules/comfy/src/comfy-entry.mts`
- ComfyUI Python 入口：`__init__.py`
- 共享协议与状态：`typescripts/src/`

完整开发边界、构建限制和 XuanshangCanvas 接入约定见 `AGENTS.md`。

## 连接画布

在 Photoshop 插件中选择画布 Provider，再打开画布设置。

- **本地画布**沿用原有连接方式。输入本地后端地址后连接，也可以点击「查找画布」。
- **NAS 画布**需要配套支持 Photoshop 插件登录的新版 NAS 网关。选择「NAS 画布」，填写 NAS 网关地址，再用普通成员或组管理员的账号和密码登录。连接后选择要保存生成节点的项目。

插件只保存 NAS 会话和账号，不保存密码。同一地址和账号可以留空密码刷新能力。会话失效后，请重新输入密码登录。

## 开发命令

```bash
pnpm tscheck
pnpm dev
```

`pnpm build` 会重建 Photoshop Webview、完整 UXP 插件包、ComfyUI Web 扩展和一般分发包。

Photoshop 安装包为 `static/sd-ppp2_PS.ccx`（也保留同内容的 `static/sd-ppp2_PS.zip` 便于调试），内含 XuanshangCanvas、ComfyUI、RunningHub、OpenAI/Gemini 通用接口与 Replicate Provider。

## License

BSD 3-Clause。保留原项目版权声明，详见 `LICENSE` 与 `NOTICE`。
