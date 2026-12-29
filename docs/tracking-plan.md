# Tracking Plan（Amplitude，v1.12.5 起）

唯一事实来源：事件名白名单 `src/lib/growthEvents.ts`（growth 事件）+ 本表；属性白名单 `src/lib/amplitudeCore.ts` `ALLOWED_EVENT_PROPERTY_KEYS`（不在白名单的属性会被丢弃）。禁止上传 PII、用户输入尺寸、历史内容、收据或支付 token。

> 注意：`src/lib/analytics.ts` 的 `trackEvent()` 只发 Web gtag，**不进 Amplitude**，原生端是 no-op。需要进 Amplitude 的事件必须走 `logAmplitudeEvent` 或 `trackGrowthEvent`。

## 解读口径（必读）

- **按 `app_version` 切分**。价格诊断字段从 1.12.5 起才有；`pro_paywall_price_status` 从 1.12.2 起才有。
- **价格成功率按人算**：同一人任意一次 `price_loaded = true` 即算成功。2.1.3 之后的版本断网会自动重试，一次打开可能报两条（`open` + `auto_retry`），按次数算不可比。显示手机上存的旧价格时仍是 `price_loaded = false`，另带 `from_cache = true`。
- **`bender_changed` 在 2.1.3 及之前偏低**：选中内置弯管器时，列表里切换管材、管径和搜索会立刻被弹回，几乎选不到 Rigid。跨版本不可比。
- **`history_saved` 是自动保存**（`trigger: 'auto'`，结果出现 800ms 后写入），不代表用户主动保存。复用率 = `history_reused` 用户 / 有 ≥2 次计算会话的用户。
- **`calculation_completed` 用 1000ms 防抖**，输入中途停顿也会记一次，因此偏高。
- **留存看 28 天内第 2 次计算会话**，不看 D1/D7（弯管按工单发生）。
- **测试设备**：release 构建的侧载测试包也会上报。在 Amplitude 建「Internal devices」cohort 后，统计时排除。

## 漏斗与事件

### 1. 核心计算
| 事件 | 触发 | 关键属性 | 平台 |
|---|---|---|---|
| `calculator_open` | 计算器屏挂载 | `tool_name`, `bend_type`, `platform` | Android + Web（1.12.5 起） |
| `calculation_completed` | 结果签名变化，1000ms 防抖。Web 工具页跟随实时显示的结果，不需要点 Save to history（2026-12-23 起；之前只在点保存或切换选项时触发，口径不可比） | `tool_name`, `unit_system`, `unit_mode`, `platform`, `page_slug`, `page_path` | 全部 |
| `activation_completed` | 设备首次 `calculation_completed` | 同上 | 全部 |
| `result_copied` | 点 Copy result | `tool_name`（已统一归一化为 `offset`/`stub`/`three_point_saddle`/`four_point_saddle`/`rolling_offset`/`kicked_90`） / `source` | 全部 |
| `unit_system_changed` | 切换单位 | `from`, `to` | 全部 |
| `home_starter_tapped` | 首页「Start here」示例（v2.0 起 Native 直达工作台，仅 Web 触发） | `tool_name`, `unit_mode` | Web only (v2.0+) |

### 1.5 v2.0 / v2.1 工作台与个性化交互
| 事件 | 触发 | 关键属性 | 平台 |
|---|---|---|---|
| `bend_tab_switched` | 点击顶部弯形快切条切换弯形 | `from`, `to`, `source='top_strip'`, `action='pos_0..pos_5'` | Android / Mobile |
| `bend_tab_order_changed` | 智能排序引导曝光/采纳/关闭、手动调序、按频次一键排序、恢复默认 | `action` (`prompt_shown`/`prompt_accepted`/`prompt_dismissed`/`manual_move`/`pin_first`/`auto_sort`/`reset_default`), `source` (`strip_banner`/`strip_button`/`strip_long_press`/`settings`), `tool_name` | 全部 |
| `bender_sheet_opened` | 打开全局弯管器设置底盘 | `source` (`workbench_header`/`settings`) | 全部 |
| `bender_changed` | 切换弯管器预设、已校准档案、自定义档案或 Stub 快捷管径 | `source` (`workbench_sheet`/`settings_sheet`/`stub_quick`), `mode` (`EMT`/`Rigid`), `action` (`preset`/`calibrated`/`custom`) | 全部 |
| `bender_custom_entry_viewed` / `bender_custom_entry_tapped` | 弯管器列表里「添加自己的弯管器」入口曝光 / 点击；每次打开列表，两个位置各记一次曝光 | `source` (`workbench_sheet`/`settings_sheet`), `entry_point` (`bender_list` 固定行 / `bender_search_empty` 搜索无结果), `action` (`paywall` 未购 / `form` 已购直接进添加页)。不带弯管器名称和尺寸 | 全部（2.1.3 之后） |
| `fraction_keypad_used` | 关闭内置 1/16" 分数键盘且发生过有效编辑（单次会话聚合 1 条，绝不每键上报） | `tool_name`, `unit_mode`, `action` (`digits_only`/`with_fraction`/`with_16ths`/`with_nudge`) | Android / iOS |
| `diagram_expanded` | 点击常驻双视图 CAD 图解右上角放大全屏按钮 | `tool_name`, `bend_type` | 全部 |
| `feasibility_badge_tapped` | 点击遥测卡 `Feasible`/`Tight`/`Impossible` 状态徽章打开详情 | `tool_name`, `outcome` | 全部 |
| `bottom_tab_switched` | 底部 4 个主 Tab 之间切换 | `from`, `to` (`Bend`/`Reference`/`History`/`Settings`) | Android / Mobile |

### 2. 复用
| 事件 | 触发 | 关键属性 |
|---|---|---|
| `history_saved` | 自动写入历史 | `bend_type`, `unit_system`, `trigger='auto'` |
| `history_reused` | 回填历史参数 | `source` = `history_tab` / `home_continue`（1.12.5 起），`bend_type`, `unit_system` |
| `history_exported` | 导出历史（Pro） | — |

### 3. Calibration
| 事件 | 触发 | 关键属性 |
|---|---|---|
| `calibration_try_started` | **进入**校准屏（不代表已开始测量） | `source`（入口），`mode` = quick/full |
| `calibration_result_previewed` | 首次得出有效实测结果（免费） | `source`, `mode`, `delta_bucket` |
| `calibration_save_gated` | 免费用户点保存 → 跳转付费墙 | `source`, `mode` |
| `bender_calibrated` | Pro 用户保存成功 | `source` |
| `calibration_draft_auto_applied` | 购买后自动应用草稿 | — |

`source = paywall_try_free` 是从付费墙进来的低意图流量，计算转化率时要和主动入口分开。

### 4. Pro 商业化
| 事件 | 触发 | 关键属性 |
|---|---|---|
| `pro_paywall_viewed` | 付费墙曝光 | `trigger_source`, `entry_point`, `scene`, `sku_status`, `price_loaded`（打开时刻） |
| `pro_paywall_price_status` | 每次打开或重试，在第一次查询结束后；若那次没拿到且还有自动重试，拿到价格或次数用完时再补报一条 | `action` = `open` / `retry` / `auto_retry`, `price_loaded`, `failure_reason`, `error_code`, **`billing_response`**, **`stage`**（1.12.5 起）, `load_ms`（本次等待；`auto_retry` 从打开付费页算起）, `attempt`（这一轮第几次查询）, `from_cache`, `wait_ms`（从打开付费页算起） |
| `pro_paywall_sku_loaded` | 从加载中变为可用或不可用 | `sku_status` |
| `pro_retry_tapped` / `pro_buy_tapped` | 点击重试 / 购买 | `scene`, `sku_status`, `product_id`（购买时选中的方案） |
| `pro_checkout_started` | 已拉起 Play 结账 | `source`, `scene` |
| `pro_purchase_result` | 结账终态 | `outcome` = purchased / cancelled / failed / pending / blocked_no_price / restored, `error_code` |
| `pro_entitlement_granted` | 授予权益 | `outcome` |
| `pro_restore_started` / `pro_restore_result` | 恢复购买 | `outcome` = found / not_found / failed；failed 时带 `error_code`, `billing_response` 或 `failure_reason='timeout'` |
| `pro_paywall_dismissed` | 关闭付费墙 | `dismiss_method` |
| `pro_preview_changed` / `pro_paywall_demo_interacted` / `pro_next_step_started` | 付费墙内交互 | `scene`, `action` |

**来源属性**（2.1.3 之后）：上表付费流程各事件统一带 `trigger_source`、`source`、`scene`、`entry_point`（`pro_paywall_viewed` 不带 `source`）。`trigger_source` 与 `source` 同值，都沿用旧值（设置页按钮一直记为 `direct`）；要区分具体入口用 `entry_point`：
`settings`（设置页按钮） · `bender_list`（弯管器列表固定行） · `bender_search_empty`（搜索无结果） · `history`（历史上限或导出） · `bend_alternatives`（替代方案） · `calibration_save`（校准保存） · `bender_setup`（弯管器设置页内的解锁按钮） · `pending_resume`（继续未完成的购买） · `first_run`（新用户首次结果后自动弹出，每次安装最多一次） · `pass_expired`（通行证到期提示） · `pass_upgrade`（通行证用户在设置页升级买断） · `other`。
计算主动打开付费页的转化率时要排除 `first_run`。

**方案**（T104 起）：购买类事件的 `product_id` = `cbc_pro_lifetime`（买断）或 `cbc_pro_30d`（30 天通行证，不自动续费）。算收入时必须按 `product_id` 拆开。
例外：上次付款待确认、重启后才到账的购买没有来源属性。

**`billing_response`**（由原生错误文案还原，见 `iap.ts` `billingResponseFromError`）：
`SERVICE_DISCONNECTED` · `NETWORK_ERROR` · `SERVICE_UNAVAILABLE` · `BILLING_UNAVAILABLE`（常见于 Play 未登录、地区不支持或 Play 商店版本过旧） · `FEATURE_NOT_SUPPORTED` · `ITEM_UNAVAILABLE` · `DEVELOPER_ERROR` · `ERROR` · `PLAY_SERVICES_UNAVAILABLE`（设备无 GMS） · `AUTO_INIT_FAILED` · `CONNECTION_FALSE` · `OTHER`。

`not_found` 是商店连接成功、但该账号没有购买记录，**不是故障**。

### 5. Web → Play
| 事件 | 触发 | 关键属性 |
|---|---|---|
| `google_play_cta_clicked` | 任意 Web 端 Play 下载入口（iOS 不显示任何入口） | `source` = seo_tool_cta / download_banner / post_calc_card / paysheet / pro_preview 等，`page_slug`, `cta_placement`（计算后卡片为 `post_calc_result`），`os_family`, `utm_*`, `play_utm_*` |
| `seo_nav_clicked` / `web_quick_calc_*` / `web_banner_dismissed` | Web 导航与小工具 | — |

安装归因：App 端没有读取 Install Referrer，需要用 Play Console「获取 → 来源」按 `utm_campaign` 查看。

**Web 公共归因属性**（2026-12-23 起，所有 Web 事件自动携带，来源 `src/lib/webPageContext.ts`，静态文章页在 `scripts/gen-seo-pages.py` 同步实现）：
- `page_path`：事件发生页的路径，不含 query；
- `entry_source`：会话入口，UTM 优先，否则按来源域名归类（google / bing / chatgpt / … / referral / internal / direct）；
- `landing_path`：会话首个页面；
- `referrer_domain`：来源域名，只有域名。

`seo_landing_viewed` 只在静态文章页触发；工具页和首页看 `screen_view` + `page_path`。静态页和 SPA 共用 device_id 与 session_id，可以直接做会话漏斗。Web 工具页保存历史上报的是 `seo_history_saved`，不是 `history_saved`。

**T97 新增**（所有 Web 事件自动携带，来源 `src/lib/webClient.ts` + `webPageContext.ts`，静态文章页由 `gen-seo-pages.py` 同步实现）：
- `page_slug`、`os_family`（ios / android / windows / macos / …）、`device_category`、`app_lang`；没有来源时 `referrer_domain` = `direct`；
- `utm_*` = **访客自己的来源**，取会话首次触达值（sessionStorage）；`play_utm_*` = **我们写进 Play 商店链接的参数**。T97 之前 `google_play_cta_clicked.utm_source` 存的是后者（如 `web_seo`），旧图表的这类筛选要改用 `play_utm_source`；
- `calculation_completed.source`：`seo_embedded_calc`（文章页内嵌小计算器）/ `seo_tool`（工具页）/ `home_quick_calc`（首页快捷计算）/ `calculator_screen`（完整计算器）；另带 `bend_type`、`conduit_size`。`conduit_size` 只报标准规格；没选为 `not_selected`，自定义弯管器只报 `custom`，不上传用户起的名字；
- 预填示例不计数，用户改动后才计。离开页面或切后台时立即补发尚未到 1 秒的那一次。切换单位会算一次新计算。

**内部与机器人流量**：
- 直接不发送：localhost、`*.pages.dev`、`navigator.webdriver`、已识别的爬虫 UA；
- 发送但打标：`is_internal_tester`（在正式站打开一次 `?internal=1` 即可长期标记本浏览器，`?internal=0` 取消）、`is_automation`（无语言、窗口尺寸为 0、非真人触发的点击）。两者同时是事件属性和用户属性；
- 统计口径：漏斗图一律加 `is_internal_tester != true` 且 `is_automation != true`；
- 盲区：使用正常 UA 且模拟真实点击的机器人在前端无法识别。发布 Shorts 后几分钟内的零星 Play 点击应视为疑似链接检查，不要据此判断转化率。

**iOS Web**：全部功能免费（`access = unlocked`），不显示下载引导，因此计算 Play 点击率时分母要排除 `os_family = ios`。

### 6. 其它
`review_request_*`（v2.1 起 Native 空闲触发 `source` 新增 `workbench_switch` / `tab_idle` / `copy_result`，且弹窗打开时自动阻塞不打扰）、`review_store_open`（`source` 支持 `home` / `reference` / `settings`）、`feedback_*`、`cross_promo_tapped`（`source` 支持 `home` / `reference` / `settings`）、`language_changed`。

## User properties
`is_pro`, `unit_system`, `app_lang`, `is_internal_tester`, `is_automation`（白名单 `ALLOWED_USER_PROPERTY_KEYS`）。`app_version` 和 `platform` 随每个事件上报。

## 新增事件流程
1. 在 `growthEvents.ts` 加事件名，新属性同时加到 `GrowthEventParams` 和 `ALLOWED_EVENT_PROPERTY_KEYS`。
2. 更新本表：触发条件、属性、所属漏斗。
3. 写纯函数测试，断言 params。
