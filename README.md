# Pony Model

手机端页面辅助脚本与图像分类模型。

## 脚本

| 名称 | 文件 | 版本 | 说明 |
|---|---|---|---|
| 提醒助手 | `scripts/Riddle-Notification.user.js` | 4.45 | 页面提醒、屏幕常亮、音频保活、结算亮屏、AJAX 换页随机延迟恢复自动 |
| 睡眠遭遇战 | `scripts/hv-sleep-encounter.user.js` | 0.1.0 | 每轮完成后随机等 35~45 分钟自动点 HVUT 遭遇战并启动 JPX；未获得链接固定 35 分钟后重试，连续两次则停止 |
| 竖屏 UI | `scripts/hv-portrait.user.js` | 0.9.108 | 手机端页面布局重排与触屏导航；JPX auto 省电/降载；恢复纸娃娃缩放；彩虹小马选项参考图紧凑显示 |
| 图像分类助手 | `scripts/hv-pony-assist.user.js` | 5.14 | 置信度标注；v9 模型；GM 可选倒计时剩余 N 秒自动提交（开关与秒数分开设置，可提前开启，默认关，合并用户已勾选）；有小马时状态条显示倒计时，无小马隐藏；samples 唯一数据源 |
| 延迟探针 | `scripts/hv-latency-lite.user.js` | 1.7.6 | 回合/换页延迟、事件时间线、TPS 计时拆分、折叠记忆 Late、状态上限 |
| 怪物分布统计（HVUT 原作 fork） | `scripts/怪物分布统计（HVUT）.user.js` | 1.6.1 | 怪物类型/攻击类型/属性/PL/训练师累计；新增怪物→玩家伤害分布（默认按平均伤害从高到低、类内最高攻击类型、总伤害占比） |
| 精力范围 | `scripts/HV-Stamina-Range.user.js` | 0.2.10 | 估算当前精力范围；重置可手填上下限；修复 JPX AJAX 回合；原作者 szu |
| TPS 节流（Buglight 原作 fork） | `scripts/HV-TPS-Trick.user.js` | 4.12.0 | 4.11 + 事件驱动槽位 + lastTiming；253ms/窗口/串行语义不变 |

## 模型

| 文件 | 类型 | 说明 |
|---|---|---|
| `models/model_v9_fp32.onnx` | ONNX fp32 | 最新图像分类模型，供图像分类助手使用 |

模型目录只保留最新 v9。v9 使用全部 1351 条 labels_v8 数据、随机水平/竖直翻转增强（含 180°）训练 48 epoch；输入 `1×3×422×768`、输出 `[N,6]` logits，阈值不变。

## 安装

使用 Tampermonkey 安装对应脚本：

- [提醒助手](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/Riddle-Notification.user.js)
- [睡眠遭遇战](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-sleep-encounter.user.js)
- [竖屏 UI](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-portrait.user.js)
- [图像分类助手](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-pony-assist.user.js)
- [延迟探针](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/hv-latency-lite.user.js)
- [怪物分布统计（HVUT）](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/%E6%80%AA%E7%89%A9%E5%88%86%E5%B8%83%E7%BB%9F%E8%AE%A1%EF%BC%88HVUT%EF%BC%89.user.js)
- [精力范围](https://raw.githubusercontent.com/elyotlan/pony-model/main/scripts/HV-Stamina-Range.user.js)

脚本会通过各自的 `@updateURL` 自动检查更新。

## 睡眠遭遇战

安装 `hv-sleep-encounter.user.js` 后，在 HentaiVerse 页面左下角点「开启今晚循环」：

- 第一轮立即开始；之后每轮完成并离开战斗后随机等 **35~45 分钟**再点下一次
- 点击 HVUT 的遭遇战按钮后弹「未获得链接」：固定 35 分钟后重试；连续两次仍未获得链接则停止，视为今日次数已用完（不做本地 24 次计数）
- 进入后只在 JPX 为 manual 时启动一次；小马谜题交给小马助手，等待期间不刷新、不新进遭遇战
- 依赖：HVUT 遭遇战提醒、JPX 的 `Auto finish battle` 和 `Auto next round`、小马助手的自动提交；开启前需关闭小马提醒自己的自动战斗（避免两边同时控制 JPX）
- 建议在电脑浏览器保持运行；脚本会显示阶段、下次时间、失败原因，可随时「停止循环」

## 目录结构

```text
pony-model/
├── README.md
├── CHANGELOG.md
├── scripts/
│   ├── Riddle-Notification.user.js
│   ├── hv-sleep-encounter.user.js
│   ├── hv-portrait.user.js
│   ├── hv-pony-assist.user.js
│   ├── hv-latency-lite.user.js
│   ├── HV-TPS-Trick.user.js
│   └── HV-Stamina-Range.user.js
└── models/
    └── model_v9_fp32.onnx
```

## 说明

- 旧版文件已删除，使用旧版脚本的用户请手动重新安装新文件。
- 图像分类助手 5.14 已切换到 `models/model_v9_fp32.onnx`；阈值、输入尺寸和前处理保持不变。
- 图像分类助手 5.7 默认自动保存每道验证码图片和你的选项到本地 `samples`；可在菜单或状态条按钮关闭。
- 模型文件约 16 MB，会优先从 jsDelivr 加载，失败后回退到 GitHub raw。
- TPS Trick 4.12 为基于 Buglight 4.11 的本地 fork（仅增加计时与槽位事件驱动，节流语义不变）；原作 Buglight。

- HV Stamina Range 基于 szu 原作 0.2.8 本地修改（0.2.9）：重置弹窗可手填上下限；原作来源为 Tampermonkey 备份。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。
