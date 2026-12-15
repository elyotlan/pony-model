# Pony Model

手机端页面辅助脚本与图像分类模型。

## 脚本

| 名称 | 文件 | 版本 | 说明 |
|---|---|---|---|
| 提醒助手 | `scripts/Riddle-Notification.user.js` | 4.41 | 页面提醒、屏幕常亮、音频保活、结算亮屏 |
| 竖屏 UI | `scripts/hv-portrait.user.js` | 0.9.100 | 手机端页面布局重排与触屏导航 |
| 图像分类助手 | `scripts/hv-pony-assist.user.js` | 5.6 | 在目标区域旁显示图像分类置信度，只提示不提交 |

## 模型

| 文件 | 类型 | 说明 |
|---|---|---|
| `models/model_v6_fp32.onnx` | ONNX fp32 | 最新图像分类模型，供图像分类助手使用 |
| `models/model_v5_fp32.onnx` | ONNX fp32 | 旧版回退模型，v6 实战验证后移除 |

模型目录在 v6 验证期间临时保留 v5，回退用；验证完成后只保留 v6。

## 安装

使用 Tampermonkey 安装对应脚本：

- [提醒助手](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/Riddle-Notification.user.js)
- [竖屏 UI](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-portrait.user.js)
- [图像分类助手](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-pony-assist.user.js)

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

- 旧版文件已删除，使用旧版脚本的用户请手动重新安装新文件。
- 图像分类助手的模型地址已更新为 `models/model_v5_fp32.onnx`。
- 模型文件约 16 MB，会优先从 jsDelivr 加载，失败后回退到 GitHub raw。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。
