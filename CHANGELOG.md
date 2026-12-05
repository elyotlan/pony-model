# Changelog

## 2026-12-05

### 目录整理

- 脚本统一移动到 `scripts/`
- 模型统一移动到 `models/`
- 只保留最新模型 `model_v5_fp32.onnx`
- 删除旧模型 `model_v1_fp32.onnx` 到 `model_v4_fp32.onnx`

### Riddle-Notification 4.38

- 文件由 `HV Riddle Notification.user.js` 重命名为 `Riddle-Notification.user.js`
- 脚本名改为 **HV小马提醒**
- 更新地址改为 `scripts/Riddle-Notification.user.js`
- 增加默认关闭的过层提示音和战斗结束提示音
- 保留 4.32 的 RE 倒计时、音频保活、页面显隐等功能
- 使用 MutationObserver 处理 riddle / finishbattle 触发

### HV Portrait 0.9.88

- 文件移动到 `scripts/hv-portrait.user.js`
- 增加 `@downloadURL` / `@updateURL`
- 保留竖屏观察器版本

### HV Pony Assist 5.3

- 文件移动到 `scripts/hv-pony-assist.user.js`
- 模型地址改到 `models/model_v5_fp32.onnx`
- 更新地址改为 `scripts/hv-pony-assist.user.js`
- 保留 v5 模型和现有提示逻辑
