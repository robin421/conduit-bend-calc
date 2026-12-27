/**
 * WattFlow Tools offline trade tools cross-promotion matrix (pure, node-testable).
 *
 * All Play Store links carry strict Install Referrer UTM attribution:
 *   utm_source=conduitbender&utm_medium=cross_promo
 */
import type { TranslationKey } from '../i18n/dictionaries.ts';

export const CROSS_PROMO_SOURCE = 'conduitbender';
export const CROSS_PROMO_MEDIUM = 'cross_promo';
export const CONDUIT_BENDER_PACKAGE_ID = 'com.robin421.conduitbendcalc';

export interface TradeToolEntry {
  id:
    | 'conduitbender'
    | 'firstbend'
    | 'squarefootage'
    | 'measurequote'
    | 'hvacgauge'
    | 'wrenchquote'
    | 'structnote'
    | 'snapproof'
    | 'sheetmile';
  packageId: string;
  title: string;
  descriptionKey: TranslationKey;
}

export const ALL_WATTFLOW_TRADE_TOOLS: readonly TradeToolEntry[] = [
  {
    id: 'conduitbender',
    packageId: 'com.robin421.conduitbendcalc',
    title: 'Conduit Bender & EMT Pipe Calc',
    descriptionKey: 'tradeTools.conduitbender.desc',
  },
  {
    id: 'firstbend',
    packageId: 'com.firstbend.firstbend',
    title: 'FirstBend: Sheet Metal & Brake',
    descriptionKey: 'tradeTools.firstbend.desc',
  },
  {
    id: 'squarefootage',
    packageId: 'com.squarefoot.jobcalc',
    title: 'Square Foot Calculator & Quote',
    descriptionKey: 'tradeTools.squarefootage.desc',
  },
  {
    id: 'measurequote',
    packageId: 'com.measurequote.blueprint',
    title: 'MeasureQuote: Blueprint Calc',
    descriptionKey: 'tradeTools.measurequote.desc',
  },
  {
    id: 'hvacgauge',
    packageId: 'com.hvacgauge.ptpro',
    title: 'HvacGauge: HVAC Charge & P-T',
    descriptionKey: 'tradeTools.hvacgauge.desc',
  },
  {
    id: 'wrenchquote',
    packageId: 'com.wrenchquote.autoro',
    title: 'WrenchQuote: Auto Repair Quote',
    descriptionKey: 'tradeTools.wrenchquote.desc',
  },
  {
    id: 'structnote',
    packageId: 'com.structnote.app',
    title: 'StructNote: Checklist & Vault',
    descriptionKey: 'tradeTools.structnote.desc',
  },
  {
    id: 'snapproof',
    packageId: 'com.snapproof.jobreport',
    title: 'SnapProof: Job Photo Reports',
    descriptionKey: 'tradeTools.snapproof.desc',
  },
  {
    id: 'sheetmile',
    packageId: 'com.sheetmile.app',
    title: 'SheetMile: Mileage Tracker Log',
    descriptionKey: 'tradeTools.sheetmile.desc',
  },
] as const;

export const WATTFLOW_TRADE_TOOLS: readonly TradeToolEntry[] = ALL_WATTFLOW_TRADE_TOOLS.filter(
  (tool) => tool.packageId !== CONDUIT_BENDER_PACKAGE_ID,
);

/** @deprecated Use ALL_WATTFLOW_TRADE_TOOLS */
export const ALL_BILLIN_TRADE_TOOLS = ALL_WATTFLOW_TRADE_TOOLS;
/** @deprecated Use WATTFLOW_TRADE_TOOLS */
export const BILLIN_TRADE_TOOLS = WATTFLOW_TRADE_TOOLS;

export function buildTradeToolPlayUrl(
  packageId: string,
  source = CROSS_PROMO_SOURCE,
  medium = CROSS_PROMO_MEDIUM,
): string {
  const referrer = `utm_source=${source}&utm_medium=${medium}`;
  return `https://play.google.com/store/apps/details?id=${packageId}&referrer=${encodeURIComponent(referrer)}`;
}
