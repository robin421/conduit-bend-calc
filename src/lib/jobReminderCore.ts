export type DeepLinkCalcRoute =
  | 'Offset'
  | 'Stub'
  | 'ThreePointSaddle'
  | 'FourPointSaddle'
  | 'RollingOffset'
  | 'Kicked90'
  | 'ConduitFill';

const EXACT_ROUTES: ReadonlySet<DeepLinkCalcRoute> = new Set([
  'Offset',
  'Stub',
  'ThreePointSaddle',
  'FourPointSaddle',
  'RollingOffset',
  'Kicked90',
  'ConduitFill',
]);

const ROUTE_ALIASES: Record<string, DeepLinkCalcRoute> = {
  offset: 'Offset',
  stub: 'Stub',
  'stub-up': 'Stub',
  '90-stub': 'Stub',
  saddle: 'ThreePointSaddle',
  saddle3: 'ThreePointSaddle',
  threepointsaddle: 'ThreePointSaddle',
  '3-point-saddle': 'ThreePointSaddle',
  saddle4: 'FourPointSaddle',
  fourpointsaddle: 'FourPointSaddle',
  '4-point-saddle': 'FourPointSaddle',
  rolling: 'RollingOffset',
  rollingoffset: 'RollingOffset',
  'rolling-offset': 'RollingOffset',
  kicked90: 'Kicked90',
  'kicked-90': 'Kicked90',
  fill: 'ConduitFill',
  conduitfill: 'ConduitFill',
  'conduit-fill': 'ConduitFill',
  conduit_fill: 'ConduitFill',
};

export function parseDeepLinkRoute(raw: string | null | undefined): DeepLinkCalcRoute | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (trimmed.includes('://')) {
    const withoutScheme = trimmed.split('://')[1] ?? '';
    const withoutQuery = withoutScheme.split(/[?#]/)[0] ?? '';
    const segments = withoutQuery.split('/').filter(Boolean);
    candidate = segments[segments.length - 1] ?? '';
  }

  if (EXACT_ROUTES.has(candidate as DeepLinkCalcRoute)) {
    return candidate as DeepLinkCalcRoute;
  }
  const normalized = candidate.toLowerCase();
  return ROUTE_ALIASES[normalized] ?? null;
}
