# Conduit Bend Calc — Privacy Policy Sync & Google Play Data Safety Guide

> Applicable builds: **v2.1.5 (vc23/vc24)** and **v2.1.6 (vc25)** (`com.robin421.conduitbendcalc`)  
> Updated: **December 31, 2026**  
> Official Privacy Policy URL (canonical): **https://bendcalc.wattflow.net/privacy**  
> Legacy Google Sites URL: `https://sites.google.com/view/conduit-bender-privacy`

---

## 1. Google Sites 同步文案（可直接全选粘贴）

将以下完整英文正文复制粘贴到 Google Sites 页面 `https://sites.google.com/view/conduit-bender-privacy`（完全替换原有内容，移除旧主体 `Billin (Success Link Overseas HK Limited)` 与矛盾表述，并同步双付费方案、Amplitude、Firebase Analytics/Crashlytics 及应用内反馈表单）：

```markdown
Privacy Policy — Conduit Bend Calc

Conduit Bend Calc (also listed on Google Play as Conduit Bending & Fill Calc, package com.robin421.conduitbendcalc)
Published by WattFlow
Effective date: December 31, 2026
Official Privacy Policy URL: https://bendcalc.wattflow.net/privacy

This Privacy Policy applies to the Conduit Bend Calc Android app and the website at https://bendcalc.wattflow.net. Conduit Bend Calc is designed as an offline-first electrical conduit bending and NEC reference calculator for field electricians. It requires no account, displays no third-party ads, and we never sell your personal information.

1. No Accounts and On-Device Storage
You do not need to register, sign in, or provide your name, phone number, street address, or precise location to use the Android app or web calculators. Your calculation inputs (such as offset heights, conduit sizes, amperages, and distances), bend history, custom bender profiles, and calibration records are stored strictly on your own device using local storage (AsyncStorage on Android and browser local storage on the web) and are never uploaded to our servers.

You can remove this local data at any time by clearing your history inside the app, clearing your browser storage, or uninstalling the app.

2. Analytics and Crash Reporting
To understand which calculators are used, improve reliability, and fix crashes, the app and website use the following limited analytics and diagnostics services:

• Amplitude (Android & Web): Records anonymous, low-cardinality product interaction events (such as opening the app or a calculator, completing a calculation, switching unit systems or language, paywall and purchase-funnel status, app version, build info, and installer source). Amplitude uses a randomly generated anonymous device_id and session_id, along with approximate location (city/region level) derived from IP address. Events are filtered through a strict allowlist and never include typed measurements, project notes, or personally identifiable information (PII).
• Firebase Analytics (Android) & Google Analytics 4 (Web): Records anonymous usage events (such as screens/pages viewed, calculation completed, unit system changed, and Pro screen viewed), a random app-instance identifier, basic device and app metadata (model, OS version, app version, language), and approximate location derived from IP address. These services are provided by Google under Google's Privacy Policy and are not used by us for third-party advertising or cross-app ad tracking.
• Firebase Crashlytics (Android): In production builds, collects crash logs, stack traces, device and OS state at the time of a crash, and a Crashlytics Installation UUID / Firebase Installation ID solely to diagnose and fix stability issues. Crash data is automatically purged by Firebase on a rolling retention schedule (approximately 90 days).

The app contains no advertising networks or third-party ads, and we do not sell your data.

3. Optional Pro Plans via Google Play Billing
All core bending and reference calculators work free of charge. On Android, we offer two optional, non-renewing Pro plans:

• 30-Day Pro Pass (cbc_pro_30d): A one-time, non-renewing pass that unlocks all Pro features for 30 days. It expires automatically after 30 days and does not auto-renew or charge you again.
• Lifetime Pro (cbc_pro_lifetime): A one-time purchase that permanently unlocks all Pro features.

All payments and billing details are processed entirely by Google Play Billing. WattFlow never sees, collects, or stores your credit card number or billing account information. The app queries Google Play only to verify your purchase entitlement and purchase timestamp (to calculate 30-day pass expiry and restore purchases after reinstalling), and caches a non-personal entitlement flag locally so Pro continues to work offline.

4. Voluntary Feedback (In-App & Web)
Both the in-app Feedback screen on Android and the web feedback form at https://bendcalc.wattflow.net/feedback are processed by our Feedback Hub. Only when you voluntarily submit feedback do we receive:

• The feedback category and message you write
• An optional email address, only if you choose to provide one
• Basic technical diagnostics: product identifier (conduit), app version, operating system/API level (or Web), and app language

Calculation history, custom bender profiles, and payment details are never attached to feedback submissions. Please avoid entering sensitive personal information in your feedback message.

5. Data Security, Retention, and Deletion
• Encryption in transit: All network requests sent to Amplitude, Firebase, Google Play, and our Feedback Hub are encrypted in transit over HTTPS/TLS.
• Local data: Cleared anytime from inside the app, via browser storage settings, or by uninstalling the app.
• Analytics and crash data: Uses random or installation-scoped identifiers not linked to your real-world identity. Crashlytics reports expire automatically after approximately 90 days.
• Feedback deletion: To request deletion of a feedback submission or optional email address you provided, email admin@wattflow.net with your ticket ID or the email address used.

6. Children's Privacy
Conduit Bend Calc is a professional trade tool built for electricians and electrical apprentices. It is not directed to children under 13 (or the applicable age of digital consent in your jurisdiction), and we do not knowingly collect personal information from children. If you believe a child has submitted personal information via our feedback form, contact admin@wattflow.net and we will remove it.

7. Changes and Contact
This Privacy Policy is permanently hosted at https://bendcalc.wattflow.net/privacy. If it changes, the updated version will be posted there with a new effective date.

Publisher / Developer: WattFlow
Email: admin@wattflow.net
Feedback Form: https://bendcalc.wattflow.net/feedback
```

---

## 2. Google Play Console Data Safety 逐项填报指南

> 适用版本：**v2.1.5** 及 **v2.1.6 (vc25)**。填报入口：Play Console → **Policy and programs** → **App content** → **Data safety**。

### 2.1 顶层问题（Overview）

| 问题 | 选择 | 说明 |
| --- | --- | --- |
| Does your app collect or share any of the required user data types? | **Yes** | 默认开启 Firebase Analytics、Crashlytics、Amplitude，并提供应用内反馈表单。 |
| Is all of the user data collected by your app encrypted in transit? | **Yes** | Amplitude (`https://api2.amplitude.com/2/httpapi`)、Firebase、Google Play Billing、Feedback Hub 全部走 HTTPS/TLS。 |
| Do you provide a way for users to request that their data is deleted? | 按当前架构选 **No account creation**（不提供账号体系） | 无账号注册/登录，因此无需填写“Account deletion URL”；隐私政策第 5 节已写明通过 `admin@wattflow.net` 删除反馈记录。 |

### 2.2 数据类型逐项勾选表（Data types）

| Play 分类 → 数据项 | Collected | Shared | Processed ephemerally | Required / Optional | Purpose | 对应 SDK / 代码依据 |
| --- | --- | --- | --- | --- | --- | --- |
| **Location → Approximate location** | Yes | No | No | Required | Analytics | Firebase Analytics 与 Amplitude 由 IP 推导的粗略地区/城市级位置（`src/lib/firebase.ts`, `src/lib/amplitude.ts`）。 |
| **Personal info → Email address** | Yes | No | No | Optional（仅用户主动填写） | Developer communications / App functionality | 应用内反馈页可选邮箱字段（`src/components/feedbackScreenContent.tsx`）。 |
| **Financial info → Purchase history** | Yes | No | No | Optional（仅付费用户涉及） | App functionality, Analytics | Google Play Billing 查询 `cbc_pro_30d` / `cbc_pro_lifetime` 权益与购买时间，以及匿名付费漏斗事件（`src/lib/iap.ts`, `src/lib/proPass.ts`, `src/lib/paywallTelemetry.ts`）。 |
| **App activity → App interactions** | Yes | No | No | Required | Analytics | Firebase Analytics 与 Amplitude 记录 `screen_view`、`calculator_open`、`calculation_completed`、`unit_system_changed`、`pro_paywall_viewed` 等低基数交互事件（`src/lib/firebase.ts`, `src/lib/amplitudeCore.ts`）。 |
| **App activity → Other user-generated content** | Yes | No | No | Optional（仅用户主动提交） | App functionality | 应用内反馈页用户填写的反馈正文与分类（`src/components/feedbackScreenContent.tsx`）。 |
| **App info and performance → Crash logs** | Yes | No | No | Required | Analytics, App functionality | Firebase Crashlytics 正式版收集崩溃堆栈（`src/lib/firebase.ts`）。 |
| **App info and performance → Diagnostics** | Yes | No | No | Required | Analytics, App functionality | Crashlytics 设备/系统状态、Billing 错误响应码诊断、反馈页版本/OS/语言诊断。 |
| **Device or other IDs → Device or other IDs** | Yes | No | No | Required | Analytics, App functionality | Amplitude 随机 `device_id` / `session_id`、Firebase App Instance ID / FID、Crashlytics Installation UUID。 |

> **说明**：所有上述数据均不会“出售”给第三方，也不会用于第三方广告投放；若 Play Console 询问是否向服务商“Shared”，按照 Google Play 官方定义，为开发者提供数据处理服务（service provider）的 Analytics / Crashlytics / Feedback 托管方**不计为 Shared**（选 **No**）。

### 2.3 隐私政策 URL 切换步骤

1. 打开 Google Play Console → 选择 **Conduit Bending & Fill Calc (`com.robin421.conduitbendcalc`)**。
2. 进入 **Policy and programs → App content → Privacy policy**。
3. 将原链接 `https://sites.google.com/view/conduit-bender-privacy` 替换为：
   ```text
   https://bendcalc.wattflow.net/privacy
   ```
4. 保存并提交审核。
5. 建议同时将第 1 节文案粘贴更新到旧 Google Sites 页面，避免存量外链或审核缓存仍看到旧版 `Billin` 内容。

### 2.4 Advertising ID / AdServices 备注（后续版本可选收紧）

- `v2.1.6 (vc25)` 已在 `app.json`（`blockedPermissions`）与 `android/app/src/main/AndroidManifest.xml`（`tools:node="remove"`）中移除 `com.google.android.gms.permission.AD_ID`。
- 但检查 `conduit-bend-calc-2.1.6-vc25.aab` 合并清单可见，Firebase Analytics 仍默认注入以下权限与元配置：
  - `android.permission.ACCESS_ADSERVICES_AD_ID`
  - `android.permission.ACCESS_ADSERVICES_ATTRIBUTION`
  - `google_analytics_adid_collection_enabled`
  - `google_analytics_default_allow_ad_storage`
  - `google_analytics_default_allow_ad_user_data`
  - `google_analytics_default_allow_ad_personalization_signals`
- 若 Play Console 在提交审核时提示 Advertising ID / AdServices 相关声明或不一致，建议在下一个二进制版本中通过 `AndroidManifest.xml` 显式将这些 meta-data 设为 `false` 并用 `tools:node="remove"` 移除 AdServices 权限（本次仅同步政策与声明，未改动 Android 构建代码）。
