# Pony Model

手机端页面辅助脚本与图像分类模型。

## 脚本

| 名称 | 文件 | 版本 | 说明 |
|---|---|---|---|
| 提醒助手 | `scripts/Riddle-Notification.user.js` | 4.44 | 页面提醒、屏幕常亮、音频保活、结算亮屏、AJAX 换页快速恢复自动 |
| 竖屏 UI | `scripts/hv-portrait.user.js` | 0.9.108 | 手机端页面布局重排与触屏导航；JPX auto 省电/降载；恢复纸娃娃缩放；彩虹小马选项参考图紧凑显示 |
| 图像分类助手 | `scripts/hv-pony-assist.user.js` | 5.13 | 置信度标注；GM 可选倒计时剩余 N 秒自动提交（开关与秒数分开设置，可提前开启，默认关，合并用户已勾选）；有小马时状态条显示倒计时，无小马隐藏；samples 唯一数据源 |
| 延迟探针 | `scripts/hv-latency-lite.user.js` | 1.7.6 | 回合/换页延迟、事件时间线、TPS 计时拆分、折叠记忆 Late、状态上限 |
| 精力范围 | `scripts/HV-Stamina-Range.user.js` | 0.2.10 | 估算当前精力范围；重置可手填上下限；修复 JPX AJAX 回合；原作者 szu |
| TPS 节流（Buglight 原作 fork） | `scripts/HV-TPS-Trick.user.js` | 4.12.0 | 4.11 + 事件驱动槽位 + lastTiming；253ms/窗口/串行语义不变 |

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
- [延迟探针](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-latency-lite.user.js)
- [精力范围](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/HV-Stamina-Range.user.js)

脚本会通过各自的 `@updateURL` 自动检查更新。

## 目录结构

```text
pony-model/
├── README.md
├── CHANGELOG.md
├── scripts/
│   ├── Riddle-Notification.user.js
│   ├── hv-portrait.user.js
│   ├── hv-pony-assist.user.js
│   ├── hv-latency-lite.user.js
│   ├── HV-TPS-Trick.user.js
│   └── HV-Stamina-Range.user.js
└── models/
    ├── model_v6_fp32.onnx
    └── model_v5_fp32.onnx
```

## 说明

- 旧版文件已删除，使用旧版脚本的用户请手动重新安装新文件。
- 图像分类助手已切换到 `models/model_v6_fp32.onnx`；v5 暂时保留用于回退。
- 图像分类助手 5.7 默认自动保存每道验证码图片和你的选项到本地 `samples`；可在菜单或状态条按钮关闭。
- 模型文件约 16 MB，会优先从 jsDelivr 加载，失败后回退到 GitHub raw。
- TPS Trick 4.12 为基于 Buglight 4.11 的本地 fork（仅增加计时与槽位事件驱动，节流语义不变）；原作 Buglight。

- HV Stamina Range 基于 szu 原作 0.2.8 本地修改（0.2.9）：重置弹窗可手填上下限；原作来源为 Tampermonkey 备份。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。
