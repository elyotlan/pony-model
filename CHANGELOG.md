# Changelog

## 2026-12-26

### 睡眠遭遇战 0.1.6

- 将「到点后等待遭遇战就绪」的上限由 30 分钟放宽到 45 分钟，避免刚好从接近 30:00 的倒计时开启时因 tick 延迟卡在边界而超时；到点后仍每秒检查，倒计时结束显示 Ready/就绪后自动点击入口
- 补充倒计时中开启的端到端模拟：倒计时期间不点击，变为就绪后自动点击，随后进入战斗并启动 JPX

### 睡眠遭遇战 0.1.5

- 修复在战斗/谜题/最终结算页点「重新开启今晚循环」时被预检的「当前在战斗或谜题页」拦截，导致旧错误一直留在界面上的问题：现在可在当前页直接重新开启并接管这一轮
- 从战斗页重新开启时不再要求 HVUT 遭遇战入口、不重新点入口，直接把阶段置为 `battle` 并接管；JPX 为 `manual` 时立即启动
- 从谜题页开启则进入 `riddle` 并等待小马助手，从最终结算页开启则进入 `finishing`；离开页面后按正常流程安排下一次
- 预检失败（例如小马提醒自动战斗仍为 🟢）会同步刷新状态行里旧的 `blockedReason`，不再保留过期的「未读配置」等错误
- 补充测试：已在战斗/谜题/结算页重新开启、战斗页重开不点遭遇战入口、旧误停状态被清除、预检失败不显示旧原因

### 睡眠遭遇战 0.1.4

- 完全移除 JPX 设置读取与校验：不再读取 `jpx_cfgBattle`、`Auto finish battle` 或 `Auto next round`，不再因配置不存在/读取失败/读到关闭而拒绝开启或停止睡眠循环
- 进入战斗且 JPX 控件为 `manual` 时直接触发启动；是否开启自动结束与自动下一轮由用户自行确认
- 面板保留提醒文字：请自行确认 JPX 的 `Auto finish battle` + `Auto next round`、小马助手自动提交已开启、小马提醒自动战斗已关闭；脚本不读取这些设置
- 测试改为监听 `Storage.prototype.getItem`，确认睡眠脚本全程不读取 `jpx_cfgBattle`；并验证配置缺失、两个开关均为 false 时仍正常进入战斗并启动 JPX

### 睡眠遭遇战 0.1.3

- 修复页面初始就停在 HVUT 红色 `[1]` 倒计时（链接已保存但未进入）时，睡眠脚本只等 Ready、点开启后毫无动作的问题：识别红字倒计时为 `stored` 状态，到点直接点击入口，等价于人工点红色倒计时使用已保存链接跳转
- 普通非红字倒计时仍继续等待 Ready，不提前重新获取链接；进入后的 1.5 秒自动再点逻辑同样兼容 `stored` 状态
- 补充测试：初始红色倒计时可开启并进入战斗；普通倒计时不误点

### 睡眠遭遇战 0.1.2

- 修复点击 HVUT 遭遇战就绪入口后出现红色 `[1]` 倒计时、拿到链接却没跳转时一直等到 45 秒超时的问题：检测到按钮从 Loading/Ready 变成倒计时且 1.5 秒后仍未离开页面，就自动再点一次入口，让 HVUT 走 `clear=false → engage()` 直接使用已保存链接跳转
- 自动重试仅一次；第二次仍不进入时继续按原 45 秒总超时停止，并说明已自动重试点击过入口
- 不把「拿到链接但未跳转」误判为未获得链接，不影响 35 分钟重试逻辑；补充该情况的模拟测试
- 注意：该修复与人工点一下红色 `[1]` 按钮等价

### 睡眠遭遇战 0.1.1

- 修复非战斗页没有 `jpx_cfgBattle` 时被预检误判为“未找到 JPX-PLUS 的战斗配置”并拒绝开启：非战斗页不再检查 JPX 配置，界面显示“进入战斗后校验”
- 配置检查移到进入战斗且 JPX 控件出现后、首次触发 JPX 前；缺失配置或 `Auto finish battle` / `Auto next round` 未开启时不启动 JPX 并停止，错误信息指出具体缺项或配置未读到
- 该配置失败不计入「未获得链接」次数，不消耗 35 分钟重试；补充非战斗页无配置、战斗内配置出现/缺失/单开关关闭的模拟测试

### 睡眠遭遇战 0.1.0

- 新增独立 `hv-sleep-encounter.user.js`：点击「开启今晚循环」立即开始第一轮，每轮完成并离开战斗后随机 35~45 分钟点击 HVUT 遭遇战入口
- 进入遭遇战后检测 JPX `manual` 状态，通过其控件指针事件启动一次；`auto` / `waiting` 不重复切换，谜题消失回到战斗或整页刷新后会重新接管
- 小马谜题期间暂停调度等待小马助手；超过 15 分钟谜题仍在则停止，不重试答案或刷新验证码
- 点击遭遇战后出现「未获得链接」：固定 35 分钟后重试；连续两次则停止并提示可能今日 24 轮已用完，**不保存也不推断本地每日次数**
- GM 存储保存跨页阶段和单标签租约；最终结算交给 JPX 自己的自动结束，不抢点结算
- 开启前检查 JPX 自动结束/自动下一轮设置、HVUT 遭遇战控件；检测到小马提醒自动战斗为开时拒绝或停止以避免冲突

## 2026-12-24

### 怪物分布统计（HVUT fork）1.6.1

- 「伤害分布」默认排序改为按怪物类型的平均伤害（总伤害 ÷ 命中次数）从高到低；平均伤害相同时按总伤害、再按类型名排序

## 2026-12-23

### 怪物分布统计（HVUT fork）1.6.0

- 在「训练师」后新增「伤害分布」：逐条解析 `#textlog` 的怪物→玩家受伤行，按怪物类型记录总伤害、命中次数和 10 种攻击类型的伤害
- 四列表格：`怪物类型 | 平均伤害 | 攻击类型 | 占比`；平均伤害 = 该类总伤害/命中次数，攻击类型显示该类内伤害最高的类型与百分比（如 `风70%`）
- 占比 = 该类总伤害/当前筛选后所有怪物总伤害；攻击类型百分比的分母是该类自身总伤害，不是全局总伤害
- 伤害统计随世界/战斗类型/难度筛选合并，也支持「排除原生怪」；旧累计数据保留，伤害从本版开始累计
- textlog 用前后快照追加检测，AJAX 重写/整表替换同一批旧行时不重复计；支持十种伤害类型（含圣/暗/虚空）

## 2026-12-22

### Riddle Notification 4.45

- JPX AJAX 换轮后重新接管自动战斗的延迟由固定 20ms 改为 100–1000ms 均匀随机（`CFG.autoRearmMinMs` / `CFG.autoRearmMaxMs`）
- 真正整页加载仍固定等待 500ms；手动切换按钮不增加延迟

### Vision Assist 5.14

- 图像分类模型切换到 v9：`labels_v8` 全量 1351 条，随机水平/竖直翻转增强（四方向各 25%，水平+竖直=180°），全量重训 48 epoch
- 输入仍为 `1×3×422×768`、输出仍为 `[N,6]` logits，v5 阈值不变，仍为原图单次推理、不加 TTA
- 模型目录只保留 `model_v9_fp32.onnx`，旧 v5/v6 移除

## 2026-12-21

### Portrait UI 0.9.108

- 修复 JPX 每轮 AJAX 合成 `DOMContentLoaded` 时重复执行初始化：`onReady()` 增加一次性初始化标记，`buildShell()` 增加 `#hvm-top` 已存在保护
- 避免 54 份重复顶栏叠在一起，只保留第一份带体力和 HVUT 遭遇战内容的顶栏；战斗换轮和网络卡顿后不再被空顶栏盖住

### Portrait UI 0.9.107

- 兼容彩虹小马 (My Little Pony) 插件的选项参考图：竖屏 UI 下把 `#riddler1 label[data-mlp]` 里附加的固定 PNG 从块级大图收紧为行内缩略图（最大 48px），六项不再被撑成高块
- 只匹配彩虹小马插件自己标记的 `data-mlp` 标签，不改插件本体，也不影响主谜题图、锐化/旋转/拖拽功能；没有该插件时规则不生效
- 离线模拟 357px 宽：开启彩虹小马选项图时选项区 192→121px，主谜题图尺寸不变

## 2026-12-20

### Vision Assist 5.13

- 修复常态预先开启自动提交后，小马出现时状态条不显示/不刷新倒计时：`check()` 现在也调用 `autoTick()`，由 DOM 变化（页面倒计时每 100ms 重绘）和 1 秒巡检带动刷新，不再只依赖可能被其他脚本清掉的 200ms interval
- 小马出现期间无论自动提交开关开/关都显示倒计时；无小马时继续移除状态栏并隐藏倒计时，不保留旧倒计时
- 无小马清理时无论是否已识别过图片都会移除状态条；补充离线测试覆盖 check 的 DOM 刷新入口与无小马隐藏
- 说明：`end_time` 仍为读数主来源，数字解析为兜底；本次复现指向刷新触发链而非读数公式

### Vision Assist 5.12

- GM 菜单拆成「自动提交预测：开/关」和「自动提交倒计时秒数：N 秒（点击修改）」，两项都不要求当前有小马，可提前设置好
- 开关是纯开关：不读倒计时、不弹输入，平时就能打开；保存后等小马出现自动开始计时，刷新/换题仍保持
- 倒计时秒数可在平时单独输入（1-99，默认 1）；当前有小马且已开启时会按新秒数立即重算
- 开启/关闭或修改秒数都会清除上一轮状态和待提交定时器；小马出现后再按 `end_time` 重新挂计时
- 状态条倒计时保持常驻显示，与自动提交开关无关
- 补充测试：无小马时提前开启、秒数设置、持久化状态恢复、换题和菜单项标签

### Vision Assist 5.11

- 倒计时优先读取页面内嵌脚本的 `end_time` + `time_skew`，用与游戏相同的公式和时钟算出剩余秒数与本机绝对截止时刻
- `end_time` 读不到时回退到 12b.png 雪碧数字解析；两者都不可用时只显示「未读到」，不再猜测截止时间或按固定秒数提交
- GM 菜单改为「倒计时自动提交：开（剩余 N 秒）/关」；开启时只输入倒计时剩余几秒（不能超过当前剩余秒数），移除「出现后 N 秒」模式及 afterSec 配置
- 旧配置中的 after 模式被忽略，沿用已保存的 remainSec（默认 1 秒）；开关状态保留
- 自动提交由绝对截止时刻计算触发点，换新小马重新计时；状态条倒计时不再依赖自动提交开关，出现小马就显示
- 新增 `@grant unsafeWindow` 以读取页面全局的 `end_time` / `time_skew`；补充合成测试覆盖时钟偏差、读取优先级、数字兜底、换题与未启用状态

### Vision Assist 5.10

- 修复倒计时 0~9 秒读取不到：个位数时游戏只渲染一个 12b.png 数字格，读取函数现在同时接受一位和两位数字
- 单位数按雪碧偏移直接取 0~9；两位数仍按 float:right 反转后合成；其他异常结构仍返回未读到
- 个位数时状态条恢复显示实际剩余秒数，并可按剩余秒数触发自动提交；开启提示也按“倒数几秒”处理
- 修正“未读到”提示里“两位数字”的旧说明

## 2026-12-19

### Vision Assist 5.9

- GM 菜单新增「最后一秒自动提交预测：开/关」，默认关；配置存 GM（hvpony_autosubmit_v1），主站/alt 统一
- 读取 #riddlecounter 两位数字（12b.png 雪碧偏移，DOM 反转），不校验 0~30，支持 30/60 秒；状态条显示「倒计时 19s」或「倒计时 未读到」
- 打开选项时按当前是否可读倒计时提示输入：可读→倒数几秒；不可读→几秒后；范围 1-99；当前小马可立即生效
- 自动提交按位合并：用户已勾选 OR 预测（预测 2 按 0）；不覆盖用户选项；合并全 0 不提交
- 预测必须属于当前图片；用户手动提交、小马消失、选项关闭均取消；换新小马自动重新计时
- 倒计时可读时按剩余秒数触发；读不到时按正数计时兜底；兼容 30/60 秒与中途读取失败
- 自动提交走正常 submit，samples 照常保存；提交后状态条保留「已提交」

### HV Stamina Range 0.2.10

- 修复 0.2.9 回归：始终注册 DOMContentLoaded 监听，JPX AJAX 合成 DCL 继续触发 main 累加战斗回合
- 初始 main 仅在 readyState 非 loading 时立即执行，保留 document-idle 下正常初始化
- 保持 0.2.9 手动重置弹窗、基数不匹配按取消、两位小数显示

### HV Stamina Range 0.2.9

- 重置弹窗：两个小数输入框（下限/上限），留空使用默认 stamina~stamina+0.99
- 支持手动范围如 20.80~20.90；范围校验 base <= min <= max <= base+0.99，最多两位小数
- 刷新后由 reset_override 消费：基数一致才应用手动范围；基数变化时按取消处理，保留旧数据只刷新
- 显示固定两位小数；保留 outOfRange 红色、>=60 蓝色和单值显示
- 基于 szu 原作 0.2.8 本地修改；仅新增 @downloadURL/@updateURL

## 2026-12-17

### 延迟探针 1.7.6

- HUD 折叠/展开状态记入 localStorage，刷新后保持；折叠时只显示 Late，点击展开
- 状态上限补齐：reqs 500 / transitions 300 / pages 100 / events 300 / longtasks 100
- saveState 超过约 2.5MB 时进一步裁剪旧 reqs/events/transitions，避免 sessionStorage 配额溢出
- 更新版本时保留当前 session 抓包（允许旧 schema 读取）
- 折叠状态与位置仅占 localStorage 极小空间；抓包数据在 sessionStorage，按标签页隔离，关标签页即清除

### Portrait UI 0.9.106

- 恢复 fitPaperDoll()（之前直接 return；纸娃娃缩放重新生效，可用 CSS 自行隐藏）
- 新增 JPX auto-slim：auto/waiting 时忽略仅 #textlog 内的 mutation、全量 hvmSyncNow 节流到 500ms、暂停 guardDebuffs / patchCards / expbar observer
- 离开 auto（含 AJAX 换页瞬间的 manual）立即同步刷新被暂停部分，不做 300ms 迟滞
- html 增加 hvm-auto-slim class，方便自定义在自动战斗时隐藏元素

### 延迟探针 1.7.5

- 修复 page-get 识别：GET 当前页面（如 https://alt.hentaiverse.org/）未匹配 s=Battle 时被记为 other，导致换页统计为 0
- 同源同 pathname 的 GET（同 query / 空 query / s=Battle）归为 page-get；资源请求不变
- 竖屏 + TPS 4.12 数据：sendToLoadstart 中位 1ms；tpsWait 中位 1ms；floor/window/slot 最大 1–2ms；localReact 中位 13ms

### TPS Trick 4.12 fork 与延迟探针 1.7.4

- TPS 4.12 基于 Buglight 4.11：acquireSlot 改事件驱动（去掉 5ms 轮询），暴露 __HV_TPS.lastTiming；253ms 下限、1000ms 窗口、串行语义不变
- 延迟探针 1.7.4 读取 lastTiming：新增 tpsWait / tpsFloor / tpsWindow / tpsSlot / tpsRecheck / tpsCallLag / loadstartLag
- 横屏 + Buglight 数据：sendToLoadstart 中位 2ms；TPS 等待仅 floor，window/slot 为 0

### 延迟探针 1.7.3

- 收录 scripts/hv-latency-lite.user.js 1.7.3，支持通过 raw 地址安装/更新
- 将 queueDelay 更名为 sendToLoadstart：tStart - t0，即 send() 调用到 loadstart 事件的时间，不等于 TPS 排队
- 1.7.2 已含保存/HUD 防抖、probeCost、启动空闲与换页中断单独统计
- 移除 TPS Trick 镜像；TPS Trick 为 Buglight 作品，请从原作者处获取

### Riddle-Notification 4.44-plus

- JPX AJAX 换页派发的合成 DOMContentLoaded 提前到 20ms 后再恢复自动（原 500ms）；真实整页加载仍保留 500ms
- 实测合成 DCL 后恢复自动从 511ms 降到 20ms；每轮 XHR 换页少等约 470–490ms
- 不改变急停、按钮、结算、外部手动停止的响铃逻辑

## 2026-12-16

### Portrait UI 0.9.101

- 战斗时恢复 36px 顶部窄条：菜单按钮、精力插件、遭遇战倒计时
- 隐藏原版精力图标/数值、等级、人格/齿轮；战斗侧边栏入口改由顶栏菜单提供
- 不影响 Riddle Notification；右下控制框仍保留
- 普通页面顶栏保持不变

### Riddle-Notification 4.43

- 修复每轮都响：JPX 每轮 AJAX 重建战斗会短暂把状态重置为 manual，auto→manual 不再触发铃声
- 急停仍然只在 auto→waiting 时响
- Notification 按钮停自动、战斗结束 finishbattle 各自响一次，重复行为不变
- 外部手动停止 auto→manual 不再响铃

### Riddle-Notification 4.42

- 急停（JPX auto → waiting）播放自动→手动单音
- 战斗结束（finishbattle）改用同一单音，不再用旧 BATTLE_END_TONE
- Notification 按钮自动→手动时，若 JPX 为 auto 同步发 M 停自动；waiting 不发 M
- 去掉时间窗口去重；急停/按钮/结束各自由单一触发点负责响一次
- 每轮 continue 图片不响，只有 finishbattle 整场结算响

### Portrait UI 0.9.105

- 捕获 HVUT 战斗页注入的 RE 倒计时（#csp 下绝对定位 div），搬进战斗顶栏并取消绝对定位
- HVUT 战斗倒计时缺失时，用 Riddle Notification 控制框或共享 RE 倒计时兜底显示
- 顶栏仍是菜单 + 精力插件 + 遭遇倒计时，横排显示
- 兼容 HVUT 的 RE / mm:ss [n] / Expired / Ready 文本

### Portrait UI 0.9.104

- 战斗顶栏只显示精力插件；没有原版精力读数时不显示原版图标/数值
- 移除按范围反推原版精力的回退逻辑
- 保留内联隐藏覆盖，确保精力插件可见

### Portrait UI 0.9.103

- 战斗顶部窄条横排显示：原版精力图标 + 整数精力 + 精力插件范围
- 战斗页原生精力读数不存在时，用精力插件范围取整得到原版整数，图标使用原版样式回退
- 修复精力 chip 内联 display:none 导致的插件不可见；普通页面也按相同规则恢复显示
- 菜单和遭遇倒计时保持原布局

### Portrait UI 0.9.102

- 修复战斗顶栏精力插件不显示：战斗中强制显示仅含精力数值的 chip，覆盖内联 display:none
- 顶栏仍是菜单 + 精力插件 + 遭遇倒计时，原版精力图标/数值继续隐藏

### Vision Assist 5.8

- samples 成为唯一数据源；删除 mistakes 的查看/导出/清空与独立写入
- 删除工具栏「存误判」、GM「自动存黄色」、manual 分类
- 新增「查看全部样本」，筛选：全部 / 正确 (ok) / 误判 (hard+soft)
- 自动保存同 src 更新已有记录，不再跳过；旧 mistakes 一次性迁移进 samples
- 旧手动/边界记录按 pred/answer 重新归类，无答案的标为未标注（只在全部显示）

### Vision Assist 5.7

- 模型切换到 v6
- 新增自动保存全部验证码样本与用户选项，默认开启，菜单/状态条可开关
- 样本按图片 src 去重，单独存入 IndexedDB samples，不影响误判记录
- 新增「导出全部样本」「清空全部样本」菜单；导出 JSON 含 model / pred / probs / answer / kind / 图片
- 增加自动存样本开关状态持久化

## 2026-12-11

### Portrait UI 0.9.100

- 点击精力时触发 HVUT 的懒加载，恢复体力面板显示 Caffeinated Candy / Energy Drink 数量
- 修复只显示“使用恢复物品”但物品列表为空的问题

### Portrait UI 0.9.99

- 统一用怪物卡/快捷栏判断实际战斗，不再用 URL 的 s=Battle
- 战斗选择页使用普通页缩放，实际战斗才使用战斗缩放
- 修复随机遭遇后带 Battle URL 回到人物页时误用战斗配置
- 清理重复的 :has(#pane_monster .btm1) 兜底样式

### Portrait UI 0.9.98

- 缩放拆成普通页与战斗页两套配置，主世界/异世界共用普通页配置
- 战斗页首次使用继承普通页缩放，手动调整后独立
- 战斗页恢复左上角 ☰ 侧边栏入口
- 战斗侧边栏复用原抽屉，只显示世界切换、工具和显示

### Portrait UI 0.9.97

- 精力图标改用游戏原版图标，不缩放、不留闪电兜底
- 原版图标随原生状态图片更新
- 精力和图标同一排，精力插件单独下一排

### Portrait UI 0.9.96

- 修复 HVUT 装备分类跳转按钮在 zoom 下每次只滚一部分的问题
- 点击后按实际 zoom 补正 #equiplist 的 scrollTop
- 一次点击直接跳到目标分类

### Portrait UI 0.9.95

- HVUT 设置页 footer 在底栏高度变化后重新计算位置
- 观察 hvm-tabs、hvut-bottom 和 footer 尺寸变化，避免使用过期偏移
- 空 toastPane 外层改为 pointer-events:none，不再拦截保存按钮点击
- 节流后的延迟同步，等待底部栏布局稳定

### Portrait UI 0.9.94

- HVUT 设置页 footer 改为按滚动容器与固定栏的实际重叠量抬高，避免浮到中间
- 保留精力量程插件的内联颜色，不再移除 style 导致红/蓝状态色丢失
- 精力量程仍保持顶部 chip 的布局

### Portrait UI 0.9.93

- 修复 HVUT 设置页底部保存按钮被固定底栏遮挡
- sticky footer 按 hvm-tabs 和 hvut-bottom 高度动态抬高
- 计算考虑 #csp 的 zoom，窗口变化时重新同步

### Riddle-Notification 4.41

- 删除任意点击解锁音频的逻辑
- 不再通过 sessionStorage 自动恢复音频
- 保留音频按钮和 Alt+S 手动解锁
- 首次解锁、手动→自动、自动→手动仍使用对应短音

### Vision Assist 5.6

- 状态条新增拖动把手，使用 Pointer Events + Pointer Capture
- 拖动位置保存到 localStorage，刷新后恢复
- 使用 visualViewport 做边界限制，不吸附边缘
- 拖动超过 4px 才移动，不影响状态和存误判点击

### Riddle-Notification 4.40

- 手动 → 自动切换播放三连音第一声
- 自动 → 手动切换播放三连音第二声
- 首次解锁仍只播放第一声
- 真正小马提醒仍播放完整三连音

### Riddle-Notification 4.39

- 任意点击解锁音频时只播放三连音的第一声
- 正常小马提醒仍播放完整三连音
- 保持音频解锁和保活逻辑不变

### Portrait UI 0.9.92

- 清理旧版提醒横幅的无效 CSS
- 不再包含 #hv-riddle-banner 相关样式

### Vision Assist 5.5

- 徽章恢复为 label 外侧的 inline 布局，不再绝对定位覆盖选项
- 固定状态条从底部移到竖屏顶栏下方，避开谜题答案区
- 状态条改为横向布局，保留模型状态和存误判按钮
- 不向 #riddlemaster 插入节点，不改变谜题面板布局

## 2026-12-10

### Vision Assist 5.4

- 状态条和存误判按钮改为固定悬浮条，竖屏时自动抬高避开底部标签栏
- 徽章改为绝对定位，不再占用 label 宽度
- 不向 #riddlemaster 插入任何节点
- 实测有无脚本时谜题面板高度均为 453px，参考图/提交/倒计时位置一致
- 布局影响为零，仅更新版本与说明

## 2026-12-05

### 目录整理

- 脚本统一移动到 `scripts/`
- 模型统一移动到 `models/`
- 只保留最新模型 `model_v5_fp32.onnx`
- 移除旧模型文件

### Riddle-Notification 4.38

- 文件重命名为 `Riddle-Notification.user.js`
- 更新地址改为 `scripts/Riddle-Notification.user.js`
- 增加默认关闭的过层提示音和结束提示音
- 保留倒计时、音频保活、页面显隐等功能
- 使用 MutationObserver 处理提醒与结束触发

### Portrait UI 0.9.91

- 市场页 HVUT 侧栏改为正常流布局
- 同步售价、同步要价、编辑价格按钮不再被底部固定栏遮挡
- 按钮自适应横向排列

### Portrait UI 0.9.90

- 结算外层改为透明背景
- 收益统计左右空白区域不再遮挡战斗区域
- 保留统计框自身背景

### Portrait UI 0.9.89

- 结算区域收益统计按可用宽度等比缩放
- 缩放范围 0.85–1.4
- 表格和字号保留原始比例，不再压成固定 8–9px

### Portrait UI 0.9.88

- 文件移动到 `scripts/hv-portrait.user.js`
- 增加 `@downloadURL` / `@updateURL`
- 保留现有布局与观察器逻辑

### Vision Assist 5.3

- 文件移动到 `scripts/hv-pony-assist.user.js`
- 模型地址改到 `models/model_v5_fp32.onnx`
- 更新地址改为 `scripts/hv-pony-assist.user.js`
- 保留最新模型和现有提示逻辑
