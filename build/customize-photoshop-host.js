import { readFile, writeFile } from 'fs/promises';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { placeSmartObject } from '../capabilities/resourcing/src/ps-adapter/actions/place-smart-object.js';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const hostPath = resolve(scriptDir, '../packages/sdppp-photoshop/plugin/sdppp/photoshop.html');
const marker = '<!-- canvas-host-customized-v10 -->';
const iconPreviousMarker = '<!-- canvas-host-customized-v9 -->';
const brandPreviousMarker = '<!-- canvas-host-customized-v8 -->';
const previousMarker = '<!-- canvas-host-customized-v7 -->';

const replacements = [
  {
    name: '顶部品牌点击入口',
    before: "'onClick':()=>{var _0x2c9ca9=_0x944c83;AboutDialogStore[_0x2c9ca9(0x1b53)]({'show':!0x0});},",
    after: "'style':{'cursor':'default'},",
  },
  {
    name: '顶部品牌名称',
    before: "'children':_0x592a45})",
    after: "'children':'逐帧加载 FrameLoading'})",
  },
  {
    name: '制作人弹窗挂载',
    before: "jsxRuntimeExports['jsx'](AboutDialog,{}),",
    after: '',
  },
];

const main = "function Main(){var _0x285042=_0x4aa918;const _0x284b3d=reactExports['useRef'](null);return jsxRuntimeExports[_0x285042(0x1f31)](_0x285042(0x16bd),{'className':_0x285042(0x96d),'children':[jsxRuntimeExports[_0x285042(0x1f4f)](SDPPPProvider,{'contentWebviewRef':_0x284b3d,'children':jsxRuntimeExports[_0x285042(0x1f4f)](Header,{})}),jsxRuntimeExports[_0x285042(0x1f4f)](_0x285042(0x13ae),{'className':_0x285042(0x201e),'ref':_0x284b3d,'id':_0x285042(0x3df)}),jsxRuntimeExports[_0x285042(0x1f4f)](Footer,{})]});}";

export function addCanvasDownloadHeaders(html) {
  const before = 'const _0x1a4915=await fetch(_0x33bae1);';
  const after = "const _0x1a4915=await fetch(_0x33bae1,_0x53cb0c.headers?{headers:_0x53cb0c.headers}:undefined);if(_0x1a4915.status===401&&_0x53cb0c.headers?.['x-canvas-nas-session'])throw new Error('NAS 登录已失效，请在画布设置中重新输入密码登录后重试');";
  if (html.includes(after)) return html;
  if (html.split(before).length !== 2) throw new Error('无法应用 Photoshop 宿主定制：下载请求头');
  return html.replace(before, after);
}

export function fitPlacedSmartObject(html) {
  // 保留原始置入描述符和蒙版逻辑；即使变换失败，也要恢复选区。
  const descriptor = "'freeTransformCenterState':{'_enum':'quadCenterState','_value':_0x2ff713(0x2995)}};";
  const restore = "_0x1cd6f0&&await selectBoundaryRectOnDocument({'boundary':_0x1cd6f0,'document':_0x56847b});";
  const start = html.indexOf(descriptor);
  const end = html.indexOf("},{'commandName':_0x1308d1(0x20ab)", start);
  const before = html.slice(start + descriptor.length, end);
  const original = before.startsWith('if(_0x1cd6f0){const _0x1b7f19=')
    && before.includes("await photoshop['action']['batchPlay']([_0x543c50],{'synchronousExecution':!0x0}),");
  if (start < 0 || end < 0 || (!original && !before.startsWith('try{await (async function placeSmartObject('))) {
    throw new Error('无法应用 Photoshop 宿主定制：智能对象原位贴回');
  }
  const mask = "_0x50bb48&&await selectFromMaskUriOnDocument({'maskUri':_0x50bb48,'document':_0x56847b})";
  if (!before.includes(mask) || !before.includes(restore)) throw new Error('无法应用 Photoshop 宿主定制：原位贴回蒙版和选区');
  return html.slice(0, start + descriptor.length)
    + `try{await (${placeSmartObject})(photoshop.action,_0x543c50,_0x1cd6f0&&boundaryRectToSelectionCoordinates(_0x1cd6f0,_0x52f2b1,_0x42607b));${mask};}finally{${restore}}`
    + html.slice(end);
}

export async function customizePhotoshopHost() {
  const original = await readFile(hostPath, 'utf8');
  let html = fitPlacedSmartObject(addCanvasDownloadHeaders(original));
  if (html.includes(marker)) {
    if (html !== original) await writeFile(hostPath, html);
    return;
  }

  if (html.includes(iconPreviousMarker)) {
    html = replaceHeaderIcon(html).replace(iconPreviousMarker, marker);
    await writeFile(hostPath, html);
    return;
  }

  if (html.includes(previousMarker) || html.includes(brandPreviousMarker)) {
    html = addSettingsButton(html)
      .replace("'children':'这是一个画布'})", "'children':'逐帧加载 FrameLoading'})")
      .replace(previousMarker, marker)
      .replace(brandPreviousMarker, marker);
    html = replaceHeaderIcon(html);
    await writeFile(hostPath, html);
    return;
  }

  for (const replacement of replacements) {
    if (!html.includes(replacement.before)) {
      throw new Error(`无法应用 Photoshop 宿主定制：${replacement.name}`);
    }
    html = html.replace(replacement.before, replacement.after);
  }

  const aboutSection = /function About\(\)\{.*?\}const ComfyConnectDialogStore=/;
  if (aboutSection.test(html)) {
    html = html.replace(aboutSection, 'const ComfyConnectDialogStore=');
  } else if (html.includes('function About()') || html.includes('AboutDialogStore')) {
    throw new Error('无法应用 Photoshop 宿主定制：制作人页面及弹窗定义');
  }

  const mainSection = /function Main\(\)\{.*?\}sdpppX\[/;
  if (!mainSection.test(html)) {
    throw new Error('无法应用 Photoshop 宿主定制：主页面渲染');
  }
  html = html.replace(mainSection, `${main}sdpppX[`);

  html = html.replace('<head>', `<head>\n${marker}`);
  html = addSettingsButton(html);
  html = replaceHeaderIcon(html);
  await writeFile(hostPath, html);
}

function replaceHeaderIcon(html) {
  const headerStart = html.indexOf('function Header(){');
  const headerEnd = html.indexOf('const sdkNode', headerStart);
  if (headerStart < 0 || headerEnd < 0) throw new Error('无法应用 Photoshop 宿主定制：品牌图标 Header');
  const header = html.slice(headerStart, headerEnd);
  const previousIcon = "jsxRuntimeExports[_0x944c83(0x1f4f)](_0x944c83(0x16f5),{'width':0x37,'src':_0x4b04bb==_0x944c83(0x243e)||_0x4b04bb=='kPanelBrightnessMediumGray'?_0x944c83(0x13c):_0x944c83(0x4ee),'alt':_0x944c83(0x10cd),'className':_0x944c83(0x1634)})";
  const brandIcon = "jsxRuntimeExports['jsx']('img',{'src':'../icons/frameloading-logo.png','alt':'逐帧加载 FrameLoading','width':28,'height':28,'style':{'width':'28px','height':'28px','objectFit':'contain','flexShrink':0}})";
  if (!header.includes(previousIcon)) throw new Error('无法应用 Photoshop 宿主定制：顶部品牌图标');
  return html.slice(0, headerStart) + header.replace(previousIcon, brandIcon) + html.slice(headerEnd);
}

function addSettingsButton(html) {
  const headerEnd = "})]})]});";
  const button = "jsxRuntimeExports['jsx']('button',{'id':'canvas-settings-button','title':'设置','aria-label':'设置','onClick':()=>mcpMesh['store']['setState']({'canvasSettingsOpenNonce':Date.now()}),'style':{'width':'52px','minWidth':'52px','height':'28px','minHeight':'28px','flexShrink':0x0,'boxSizing':'border-box','display':'flex','alignItems':'center','justifyContent':'center','textAlign':'center','whiteSpace':'nowrap','overflow':'visible','margin':'0 4px','padding':'0 8px','border':'0','borderRadius':'4px','backgroundColor':'#d9d9d9','color':'#262626','cursor':'pointer','fontSize':'12px','lineHeight':'28px'},'children':'设置'})";
  const headerStart = html.indexOf('function Header(){');
  const headerEndIndex = html.indexOf('const sdkNode', headerStart);
  if (headerStart < 0 || headerEndIndex < 0) throw new Error('无法应用 Photoshop 宿主定制：设置按钮 Header');
  const header = html.slice(headerStart, headerEndIndex);
  const buttonStart = header.indexOf("jsxRuntimeExports['jsx']('button',{'id':'canvas-settings-button'");
  if (buttonStart >= 0) {
    const buttonEnd = header.indexOf(headerEnd, buttonStart);
    if (buttonEnd < 0) throw new Error('无法应用 Photoshop 宿主定制：设置按钮结束位置');
    return html.slice(0, headerStart)
      + header.slice(0, buttonStart)
      + button
      + header.slice(buttonEnd + 2)
      + html.slice(headerEndIndex);
  }
  if (!header.includes(headerEnd)) throw new Error('无法应用 Photoshop 宿主定制：设置按钮位置');
  return html.slice(0, headerStart)
    + header.replace(headerEnd, `}),${button}]})]});`)
    + html.slice(headerEndIndex);
}
