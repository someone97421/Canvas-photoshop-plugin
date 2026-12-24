// 打包时内联到预置 UXP 宿主的 importImageImpl，依赖由宿主传入。
export async function placeSmartObject(action, place, rect) {
  async function run(command) {
    const [result] = await action.batchPlay([command], { synchronousExecution: true });
    if (result._obj === 'error') throw new Error(result.message);
    return result;
  }

  if (rect && !(rect.right > rect.left && rect.bottom > rect.top)) {
    throw new Error('贴回区域尺寸无效');
  }
  await run(place);
  if (!rect) return;

  // 置入会受文件分辨率和 PS 自动缩放影响。读智能对象完整四角，避免透明留白被当成裁切边界。
  const layer = { _ref: 'layer', _enum: 'ordinal', _value: 'targetEnum' };
  const { smartObjectMore } = await run({
    _obj: 'get', _target: [{ _property: 'smartObjectMore' }, layer],
  });
  const corners = smartObjectMore?.transform;
  if (!Array.isArray(corners) || corners.length !== 8 || !corners.every(Number.isFinite)) {
    throw new Error('无法读取置入智能对象的完整边界');
  }
  const [left, top, , , right, bottom] = corners;
  if (right <= left || bottom <= top) throw new Error('置入智能对象尺寸无效');

  const percent = 100 * Math.min((rect.right - rect.left) / (right - left), (rect.bottom - rect.top) / (bottom - top));
  const dx = (rect.left + rect.right - left - right) / 2;
  const dy = (rect.top + rect.bottom - top - bottom) / 2;
  if (percent === 100 && dx === 0 && dy === 0) return;

  // 变换整个图层而非选区内像素，宿主在贴回后恢复目标选区。
  await run({ _obj: 'set', _target: [{ _ref: 'channel', _property: 'selection' }], to: { _enum: 'ordinal', _value: 'none' } });
  await run({
    _obj: 'transform', _target: [layer],
    freeTransformCenterState: { _enum: 'quadCenterState', _value: 'QCSAverage' },
    offset: {
      _obj: 'offset',
      horizontal: { _unit: 'pixelsUnit', _value: dx },
      vertical: { _unit: 'pixelsUnit', _value: dy },
    },
    width: { _unit: 'percentUnit', _value: percent },
    height: { _unit: 'percentUnit', _value: percent },
  });
}
