# T112 · 从免费计算到 Pro 使用

目标是看有多少用户完成首次付费并回到原任务。单独观察收入、取消和退款，避免仅靠点击量决定是否调价。沿用现有的 Amplitude 和 Firebase 接入，未调整商品、标价或付费规则。

[22 个关键事件的字段与触发条件](./t112-pro-events.csv) · [真机验收与待修问题](../validation/t112-phone.md)

## 统计范围

- 选择 Conduit Bend Calc 的 Android 项目。正式用户按 `app_env=production`、`installer_source=google_play`、`is_internal_tester=false` 筛选，同时按实际发布版本和时间分组。排除开发、侧载、内部测试及网页端。
- 新原生版本的 `pro_*`、`offset_compare_*`、`review_request_*` 事件带 `pro_experience=task_v1`。仅在相关步骤筛选这个字段。首次激活 `activation_completed` 沿用既有 Amplitude 事件，未加该字段。把版本条件用于全漏斗。
- 按去重用户看顺序转化。同一人的跨设备或重装可能被重复计算，用 Google Play 的新买家、有效订单、退款和净收入核对最终结果。客户端的 `purchased` 表示收到成功回调，不能直接代替收入。排除恢复、等待、取消和失败。
- 不上报高度、角度数值、间距、校准数值、输入文本、订单号、凭证或支付令牌。页面初次出现时若本地状态未知，对应字段缺省。不要把缺省当作 `false`。沿用的 `has_personal_data` 仅表示有待应用的校准草稿，`has_hidden_history` 表示历史超过免费可见的 10 条。

## 建议先看这四组数

| 问题 | 按顺序查看的事件 | 如何解读 |
| --- | --- | --- |
| 有更多用户付费吗 | 首次 `activation_completed` → 7 天内 `pro_purchase_result` 且 `outcome=purchased` | 每周同时看新增买家绝对数、激活人数和转化率。只比较已满 7 天的激活批次，另看老用户购买。 |
| 回访提示有用吗 | `pro_hint_viewed` → `pro_hint_tapped` → `offset_compare_presented` 且 `mode=free` → `offset_compare_all_tapped` | 限定 `tool_name=offset`。提示关闭看 `pro_hint_dismissed`。主动展开可通过 `offset_compare_opened.source=manual` 另看。评分接口返回不代表用户已评分。 |
| 付费页在哪一步流失 | `pro_paywall_viewed` → `pro_plans_presented` → `pro_buy_tapped` → `pro_checkout_started` → `pro_purchase_result` | 同次访问按 `entry_point` 和 `scene` 拆分。用 `plans_shown` 比较双档和单档，购买阶段再按 `product_id` 拆分。购买结果另看 24 小时窗口以覆盖延迟回调。 |
| 付费后任务完成了吗 | `pro_purchase_result` 成功 → `pro_entitlement_granted` 且 `outcome=purchased` → `pro_next_step_started` → `offset_compare_presented` 且 `mode=pro` | 最后一步只适用于角度对比入口。继续按钮表示操作意图，对比内容实际渲染后才记呈现。恢复记录单看 `pro_restore_result`。 |

## 排查漏斗

- `pro_paywall_viewed` 在首次渲染时记录，跳过已解锁或待支付的结果页。新版时点比旧版更早，可能多计以前快速离开的用户。不要把版本切换日的展示变化一概当作需求变化。
- 取价结果看 `pro_paywall_price_status`，区分打开、手动重试和自动重试。快速离开可能没有取价结果。首帧已经有有效商品时，方案呈现可以早于取价结果。买断看 `price_loaded`，通行证看 `pass_price_loaded`。仅通行证可售时也能正常购买。
- 每次进页对每种实际展示的方案组合记录一次 `pro_plans_presented`。记录首次选中项和是否展示差价。点击已选项不触发 `pro_plan_selected`。权益与常见问题分别在首次展开时记一次 `pro_details_opened`。这些行为都不是成交的必经步骤。
- `pro_paywall_dismissed.action` 区分 `close`、`keep_free`、`back`、`store_cancelled`。商店取消可能同时有交易结果和页面离开事件，按交易结果计取消，避免重复相加。
- 对比每次展开按显示模式去重，购买返回从免费切到 Pro 时再记一次。后续编辑尺寸不重复计算展示。`check_scope` 表示呈现时检查了直管段，或同时检查了第一标记位置。
- 发布后先确认正式项目收到新字段和新事件，再比较完整观察周期。这次在独立测试包中核验了客户端记录，尚未验证新版生产入库。
