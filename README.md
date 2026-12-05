# Pony Model

HentaiVerse 手机端辅助脚本与小马验证码模型。

## 脚本

| 名称 | 文件 | 版本 | 说明 |
|---|---|---|---|
| HV小马提醒 | `scripts/Riddle-Notification.user.js` | 4.38 | 小马提醒、屏幕常亮、黑屏省电、结算亮屏、音频保活 |
| HV 手机竖屏 UI | `scripts/hv-portrait.user.js` | 0.9.88 | 将 HentaiVerse 固定横屏页面重排为手机竖屏 |
| HV 小马验证码助手 | `scripts/hv-pony-assist.user.js` | 5.3 | 在验证码选项旁显示模型置信度，只提示不提交 |

## 模型

| 文件 | 类型 | 说明 |
|---|---|---|
| `models/model_v5_fp32.onnx` | ONNX fp32 | 最新小马验证码分类模型，供 Assist 使用 |

旧模型 v1–v4 已移除，只保留 v5。

## 安装

使用 Tampermonkey 安装对应脚本：

- [HV小马提醒](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/Riddle-Notification.user.js)
- [HV 手机竖屏 UI](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-portrait.user.js)
- [HV 小马验证码助手](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-pony-assist.user.js)

脚本会通过各自的 `@updateURL` 自动检查更新。

## 目录结构

```text
pony-model/
├── README.md
├── CHANGELOG.md
├── scripts/
│   ├── Riddle-Notification.user.js
│   ├── hv-portrait.user.js
│   └── hv-pony-assist.user.js
└── models/
    └── model_v5_fp32.onnx
```

## 说明

- 旧文件 `HV Riddle Notification.user.js` / `HV Riddle Notification.js` 已删除。
- 原 `HV Riddle Notification` 用户请手动重新安装 `Riddle-Notification.user.js`。
- Assist 的模型地址已更新为 `models/model_v5_fp32.onnx`。
- 模型文件约 16 MB，Script 会优先从 jsDelivr 加载，失败后回退到 GitHub raw。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。
