/** 分类事件白名单；函数签名不接受输入尺寸、收据或支付 token。 */
export type GrowthEvent =
  | 'pro_hint_viewed' | 'pro_hint_dismissed' | 'offset_compare_opened' | 'offset_compare_all_tapped'
  | 'pro_hint_tapped' | 'offset_compare_presented' | 'pro_paywall_viewed'
  | 'pro_plan_selected' | 'pro_plans_presented' | 'pro_details_opened'
  | 'review_request_attempted' | 'review_store_open' | 'review_request_result'
  | 'pro_checkout_started' | 'pro_purchase_result' | 'pro_next_step_started' | 'pro_preview_changed'
  | 'pro_restore_started' | 'pro_restore_result' | 'pro_paywall_dismissed'
  | 'pro_buy_tapped' | 'pro_retry_tapped' | 'pro_paywall_sku_loaded' | 'pro_paywall_price_status' | 'pro_entitlement_granted'
  | 'pro_paywall_demo_interacted'
  | 'calibration_try_started' | 'calibration_result_previewed' | 'calibration_save_gated' | 'calibration_draft_auto_applied'
  | 'history_saved' | 'history_exported' | 'history_reused' | 'history_item_reused' | 'bender_calibrated' | 'result_copied'
  | 'feedback_opened' | 'feedback_submitted' | 'feedback_submit_failed'
  | 'cross_promo_tapped'
  | 'home_starter_tapped'
  | 'bend_tab_switched' | 'bend_tab_order_changed'
  | 'bender_sheet_opened' | 'bender_changed'
  | 'bender_custom_entry_viewed' | 'bender_custom_entry_tapped'
  | 'fraction_keypad_used' | 'diagram_expanded' | 'feasibility_badge_tapped'
  | 'bottom_tab_switched';
export interface GrowthEventParams {
  source?: string;
  trigger_source?: string;
  /** 付费页的真实入口，取值见 proFlow.ts ProEntryPoint。 */
  entry_point?: string;
  outcome?: string;
  scene?: string;
  action?: string;
  mode?: string;
  from?: string;
  to?: string;
  delta_bucket?: string;
  has_personal_data?: boolean;
  has_hidden_history?: boolean;
  bend_type?: string;
  unit_system?: string;
  unit_mode?: string;
  tool_name?: string;
  sku_status?: string;
  price_loaded?: boolean;
  pass_price_loaded?: boolean;
  plans_shown?: string;
  pro_experience?: 'task_v1';
  has_alternative?: boolean;
  check_scope?: 'clearance' | 'clearance_and_mark';
  difference_shown?: boolean;
  selected_plan?: 'lifetime' | 'pass' | 'none';
  dismiss_method?: string;
  product_id?: string;
  failure_reason?: string;
  error_code?: string;
  /** Billing 响应码名称（低基数，见 iap.ts billingResponseFromError）。 */
  billing_response?: string;
  /** 价格加载失败阶段：connect / query。 */
  stage?: string;
  /** 事件触发方式，如 history_saved 的 'auto' | 'manual'。 */
  trigger?: string;
  save_trigger?: 'auto' | 'manual';
  load_ms?: number;
  /** 这一轮价格查询的第几次尝试（1 起）。 */
  attempt?: number;
  /** 上报时页面显示的是不是缓存价格。 */
  from_cache?: boolean;
  /** 从打开付费页到上报一共过了多久。 */
  wait_ms?: number;
}
