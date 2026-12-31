#!/usr/bin/env python3
"""Inject SEO tags into expo web export + write robots.txt/sitemap.xml.

Usage: python3 scripts/inject-web-seo.py dist/ https://bendcalc.wattflow.net [--ga4-id G-XXXX] [--cf-beacon TOKEN]

The GA4 measurement ID can also come from the GA4_ID env var. When no ID is
given, no GA4 code is emitted (pages stay analytics-free). The ID is never
hardcoded; it is injected at build time only.

The Cloudflare Web Analytics beacon token can also come from the
CF_BEACON_TOKEN env var. It must be 32 lowercase hex characters. When no token
is given, no beacon is emitted. The token is never hardcoded; it is injected at
build time only.
Replaces the old /tmp/seo-inject.py (deleted during /tmp cleanup 2026-09-29).
"""
from __future__ import annotations

import datetime
import html
import json
import os
import re
import sys
from urllib.parse import quote, urlparse

EXPORT_DIR = sys.argv[1].rstrip("/")
BASE_URL = sys.argv[2].rstrip("/")
BASE_HOST = urlparse(BASE_URL).netloc or "bendcalc.wattflow.net"
ANDROID_PACKAGE = "com.robin421.conduitbendcalc"
PLAY_URL = f"https://play.google.com/store/apps/details?id={ANDROID_PACKAGE}"


def build_play_url(campaign: str, content: str, medium: str = "home_static") -> str:
    clean_campaign = re.sub(r"[^a-z0-9_-]", "", campaign.lower())
    clean_content = re.sub(r"[^a-z0-9_-]", "", content.lower())
    clean_medium = re.sub(r"[^a-z0-9_-]", "", medium.lower())
    referrer = (
        f"utm_source=web_seo&utm_medium={clean_medium}"
        f"&utm_campaign={clean_campaign}&utm_content={clean_content}"
    )
    return f"{PLAY_URL}&referrer={quote(referrer, safe='')}"


PLAY_URL_HOME = build_play_url("home", "home_static")
PLAY_URL_HOME_ES = build_play_url("home_es", "home_static")

GA4_TEMPLATE = """<script async src="https://www.googletagmanager.com/gtag/js?id={gid}"></script>
<script>
window.dataLayer = window.dataLayer || [];
function gtag(){{dataLayer.push(arguments);}}
gtag('js', new Date());
gtag('config', '{gid}');
</script>"""


def resolve_ga4_id(argv: list) -> str | None:
    for i, a in enumerate(argv):
        if a == "--ga4-id" and i + 1 < len(argv):
            candidate = argv[i + 1].strip()
            break
    else:
        candidate = (os.environ.get("GA4_ID") or "").strip()
    if candidate and re.fullmatch(r"G-[A-Z0-9]{4,}", candidate):
        return candidate
    if candidate:
        print(f"warning: ignoring malformed GA4 ID {candidate!r}", file=sys.stderr)
    return None


def resolve_cf_beacon(argv: list) -> str | None:
    for i, a in enumerate(argv):
        if a == "--cf-beacon" and i + 1 < len(argv):
            candidate = argv[i + 1].strip()
            break
    else:
        candidate = (os.environ.get("CF_BEACON_TOKEN") or "").strip()
    if candidate and re.fullmatch(r"[0-9a-f]{32}", candidate):
        return candidate
    if candidate:
        print(f"warning: ignoring malformed CF beacon token {candidate!r}", file=sys.stderr)
    return None


GA4_ID = resolve_ga4_id(sys.argv)
GA4_SNIPPET = GA4_TEMPLATE.format(gid=html.escape(GA4_ID)) if GA4_ID else ""

CF_BEACON_TEMPLATE = (
    "<script defer src='https://static.cloudflareinsights.com/beacon.min.js' "
    "data-cf-beacon='{{\"token\": \"{token}\"}}'></script>"
)
CF_BEACON_TOKEN = resolve_cf_beacon(sys.argv)
CF_BEACON_SNIPPET = (
    CF_BEACON_TEMPLATE.format(token=html.escape(CF_BEACON_TOKEN))
    if CF_BEACON_TOKEN
    else ""
)

TITLE = "Conduit Bend Calc \u2014 Free Conduit Bending Calculator | WattFlow"
DESC = (
    "Free conduit bending calculator for electricians: offset bends, 90\u00b0 stubs, "
    "3-point and 4-point saddles, rolling offsets and kicked 90s. Mark spacing, "
    "shrink and take-up in inches or metric. Get Conduit Bend Calc Pro on Google "
    "Play to calibrate measurements to your actual bender."
)
KEYWORDS = (
    "conduit bending calculator, offset bend calculator, stub up calculator, "
    "3 point saddle calculator, 4 point saddle calculator, rolling offset "
    "calculator, electrician bender app, EMT bending"
)

GSC_VERIFY = (os.environ.get("GSC_VERIFY") or "").strip()
BING_VERIFY = (os.environ.get("BING_VERIFY") or "").strip()

WEBSITE_JSONLD = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "Conduit Bend Calc",
    "url": f"{BASE_URL}/",
    "publisher": {
        "@type": "Organization",
        "name": "WattFlow",
        "url": "https://wattflow.net",
    },
}

MOBILE_APP_JSONLD = {
    "@context": "https://schema.org",
    "@type": "MobileApplication",
    "name": "Conduit Bend Calc",
    "operatingSystem": "Android",
    "applicationCategory": "UtilitiesApplication",
    "installUrl": PLAY_URL,
    "downloadUrl": PLAY_URL,
    "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD",
        "description": "Free conduit bending calculator with optional Pro bender calibration upgrade.",
    },
    "publisher": {
        "@type": "Organization",
        "name": "WattFlow",
        "url": "https://wattflow.net",
    },
}


def jsonld_tag(data: dict) -> str:
    payload = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    return f'<script type="application/ld+json">{payload}</script>'


VERIFY_TAGS = ""
if GSC_VERIFY:
    VERIFY_TAGS += f'<meta name="google-site-verification" content="{html.escape(GSC_VERIFY)}" />\n'
if BING_VERIFY:
    VERIFY_TAGS += f'<meta name="msvalidate.01" content="{html.escape(BING_VERIFY)}" />\n'

SEO_BLOCK = f"""<title>{html.escape(TITLE)}</title>
<meta name="description" content="{html.escape(DESC)}" />
<meta name="keywords" content="{html.escape(KEYWORDS)}" />
<link rel="canonical" href="{BASE_URL}/" />
<link rel="alternate" hreflang="en" href="{BASE_URL}/" />
<link rel="alternate" hreflang="es" href="{BASE_URL}/es/" />
<link rel="alternate" hreflang="x-default" href="{BASE_URL}/" />
<link rel="alternate" href="android-app://{ANDROID_PACKAGE}/https/{BASE_HOST}/" />
<meta property="al:android:package" content="{ANDROID_PACKAGE}" />
<meta property="al:android:url" content="{BASE_URL}/" />
<meta property="al:android:app_name" content="Conduit Bend Calc" />
{VERIFY_TAGS}<meta property="og:type" content="website" />
<meta property="og:site_name" content="WattFlow" />
<meta property="og:title" content="{html.escape(TITLE)}" />
<meta property="og:description" content="{html.escape(DESC)}" />
<meta property="og:url" content="{BASE_URL}/" />
<meta property="og:image" content="{BASE_URL}/og-image.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="{BASE_URL}/og-image.png" />
<meta name="twitter:title" content="{html.escape(TITLE)}" />
<meta name="twitter:description" content="{html.escape(DESC)}" />
{jsonld_tag(WEBSITE_JSONLD)}
{jsonld_tag(MOBILE_APP_JSONLD)}
"""

TITLE_ES = "Calculadora de Doblez Conduit EMT y NEC | WattFlow"
DESC_ES = (
    "Calculadora gratis de doblado de tubo conduit EMT y rígido: desplazamiento, "
    "doblez de 90°, silla de 3 y 4 puntos, contracción y llenado NEC."
)
KEYWORDS_ES = (
    "calculadora de offset conduit, doblador de tubo conduit, silla de 3 puntos conduit, "
    "calculadora de llenado de conducto nec, doblez de 90 grados EMT, desplazamiento conducto"
)
assert len(TITLE_ES) <= 60, f"TITLE_ES too long: {len(TITLE_ES)}"
assert len(DESC_ES) <= 160, f"DESC_ES too long: {len(DESC_ES)}"

WEBSITE_JSONLD_ES = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "Conduit Bend Calc",
    "inLanguage": "es",
    "url": f"{BASE_URL}/es/",
    "publisher": {
        "@type": "Organization",
        "name": "WattFlow",
        "url": "https://wattflow.net",
    },
}

MOBILE_APP_JSONLD_ES = {
    "@context": "https://schema.org",
    "@type": "MobileApplication",
    "name": "Conduit Bend Calc",
    "inLanguage": "es",
    "operatingSystem": "Android",
    "applicationCategory": "UtilitiesApplication",
    "installUrl": PLAY_URL_HOME_ES,
    "downloadUrl": PLAY_URL_HOME_ES,
    "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD",
        "description": "Calculadora gratuita de doblado de conducto EMT y rígido con calibración opcional Pro de doblador.",
    },
    "publisher": {
        "@type": "Organization",
        "name": "WattFlow",
        "url": "https://wattflow.net",
    },
}

SEO_BLOCK_ES = f"""<title>{html.escape(TITLE_ES)}</title>
<meta name="description" content="{html.escape(DESC_ES)}" />
<meta name="keywords" content="{html.escape(KEYWORDS_ES)}" />
<meta name="robots" content="index,follow" />
<link rel="canonical" href="{BASE_URL}/es/" />
<link rel="alternate" hreflang="en" href="{BASE_URL}/" />
<link rel="alternate" hreflang="es" href="{BASE_URL}/es/" />
<link rel="alternate" hreflang="x-default" href="{BASE_URL}/" />
<link rel="alternate" href="android-app://{ANDROID_PACKAGE}/https/{BASE_HOST}/es/" />
<meta property="al:android:package" content="{ANDROID_PACKAGE}" />
<meta property="al:android:url" content="{BASE_URL}/es/" />
<meta property="al:android:app_name" content="Conduit Bend Calc" />
{VERIFY_TAGS}<meta property="og:type" content="website" />
<meta property="og:site_name" content="WattFlow" />
<meta property="og:title" content="{html.escape(TITLE_ES)}" />
<meta property="og:description" content="{html.escape(DESC_ES)}" />
<meta property="og:url" content="{BASE_URL}/es/" />
<meta property="og:image" content="{BASE_URL}/og-image.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="{BASE_URL}/og-image.png" />
<meta name="twitter:title" content="{html.escape(TITLE_ES)}" />
<meta name="twitter:description" content="{html.escape(DESC_ES)}" />
{jsonld_tag(WEBSITE_JSONLD_ES)}
{jsonld_tag(MOBILE_APP_JSONLD_ES)}
"""

HOME_STATIC_HTML = f"""<!-- static-seo-home-start -->
<div class="static-seo-home" style="min-height:100vh;background:#F5F8FB;color:#0F2B46;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;line-height:1.5;">
  <header style="background:#0F2B46;color:#FFFFFF;padding:14px 24px;border-bottom:3px solid #F4C317;">
    <div style="max-width:1120px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
      <strong style="font-size:18px;letter-spacing:0.2px;">Conduit Bend Calc</strong>
      <span style="font-size:13px;color:#F4C317;font-weight:600;">EMT · IMC · Rigid Bending Calculator</span>
    </div>
  </header>
  <main style="max-width:1120px;margin:0 auto;padding:24px;">
    <h1 style="margin:0 0 8px;font-size:24px;line-height:1.25;color:#0F2B46;">Conduit Bend Calc — Free Conduit Bending Calculator</h1>
    <p style="margin:0 0 20px;color:#475569;max-width:760px;">Free electrical conduit bending calculator for EMT, IMC, and Rigid conduit: offset bends, 90&deg; stub-ups, 3-point and 4-point saddles, rolling offsets, kicked 90s, shrink, and take-up in imperial inches or metric mm.</p>
    <nav aria-label="Interactive bending calculators" style="margin-bottom:24px;">
      <h2 style="font-size:16px;margin:0 0 12px;color:#0F2B46;">Interactive Calculators</h2>
      <ul style="list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/offset/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Offset Bend Calculator</a><span style="font-size:13px;color:#475569;">Mark spacing and shrink for 10&deg;, 15&deg;, 22.5&deg;, 30&deg;, 45&deg;, and 60&deg; offsets.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/stub-up/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">90&deg; Stub-Up Calculator</a><span style="font-size:13px;color:#475569;">Take-up deduct and mark placement for EMT, IMC, and Rigid conduit.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/3-point-saddle/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">3-Point Saddle Calculator</a><span style="font-size:13px;color:#475569;">45&deg;/22.5&deg; and 60&deg;/30&deg; center shrink, side spacing, and bend diagram.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/conduit-fill/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">NEC Conduit Fill Calculator</a><span style="font-size:13px;color:#475569;">Max THHN wires and 40%/31%/53% fill check for EMT, IMC, Rigid, and PVC40.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/4-point-saddle/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">4-Point Saddle Calculator</a><span style="font-size:13px;color:#475569;">Four marks and total shrink over square obstacles and ductwork.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/shrink/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Conduit Shrink Calculator</a><span style="font-size:13px;color:#475569;">Shrink per inch and total run allowance before cutting.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/rolling-offset/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Rolling Offset Calculator</a><span style="font-size:13px;color:#475569;">True offset &radic;(rise&sup2; + roll&sup2;), mark spacing, rotation angle, and shrink.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/kicked-90/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Kicked 90&deg; Calculator</a><span style="font-size:13px;color:#475569;">90&deg; stub take-up mark, kick mark distance from back of 90&deg;, and total gain.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/wire-size/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">NEC Wire Size Calculator</a><span style="font-size:13px;color:#475569;">NEC Table 310.16 AWG ampacity for copper &amp; aluminum, 60/75/90&deg;C, and 125% load.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/voltage-drop/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">NEC Voltage Drop Calculator</a><span style="font-size:13px;color:#475569;">Single-phase and three-phase NEC 3% / 5% drop check with automatic AWG upsize.</span></li>
      </ul>
    </nav>
    <nav aria-label="Bending guides and charts" style="margin-bottom:20px;">
      <h2 style="font-size:16px;margin:0 0 10px;color:#0F2B46;">Conduit Bending Guides &amp; Charts</h2>
      <ul style="list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:8px;">
        <li><a href="/conduit-bending-calculator/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Conduit Bending Calculator Guide</a></li>
        <li><a href="/conduit-bending-chart/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Conduit Bending Multiplier &amp; Shrink Chart</a></li>
        <li><a href="/hand-bender-markings/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Hand Bender Markings Guide</a></li>
        <li><a href="/conduit-bending-formula/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Conduit Bending Formulas</a></li>
        <li><a href="/how-to-bend-emt-conduit/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">How to Bend EMT Conduit</a></li>
        <li><a href="/offset-multiplier-guide/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Offset Multiplier Guide</a></li>
      </ul>
    </nav>
    <p class="play-cta" style="margin:0;"><a href="{html.escape(PLAY_URL_HOME)}" style="display:inline-block;background:#F4C317;color:#0F2B46;font-weight:700;padding:10px 16px;border-radius:8px;text-decoration:none;">Get Conduit Bend Calc on Google Play</a></p>
  </main>
</div>
<!-- static-seo-home-end -->"""

HOME_STATIC_HTML_ES = f"""<!-- static-seo-home-start -->
<div class="static-seo-home" style="min-height:100vh;background:#F5F8FB;color:#0F2B46;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;line-height:1.5;">
  <header style="background:#0F2B46;color:#FFFFFF;padding:14px 24px;border-bottom:3px solid #F4C317;">
    <div style="max-width:1120px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
      <strong style="font-size:18px;letter-spacing:0.2px;">Conduit Bend Calc</strong>
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
        <span style="font-size:13px;color:#F4C317;font-weight:600;">Calculadora EMT · IMC · Rígido y NEC</span>
        <a href="/" style="color:#FFFFFF;font-size:13px;font-weight:600;text-decoration:underline;">English</a>
      </div>
    </div>
  </header>
  <main style="max-width:1120px;margin:0 auto;padding:24px;">
    <h1 style="margin:0 0 8px;font-size:24px;line-height:1.25;color:#0F2B46;">Conduit Bend Calc — Calculadora de Doblado de Tubo Conduit y NEC</h1>
    <p style="margin:0 0 20px;color:#475569;max-width:760px;">Calculadora gratuita de doblado de conducto EMT, IMC y rígido para electricistas: desplazamiento (offset), doblez de 90&deg;, silla de 3 y 4 puntos, desplazamiento compuesto, codo 90&deg; con kick, contracción, llenado de conducto NEC, calibre de cable y caída de tensión en pulgadas o milímetros.</p>
    <nav aria-label="Calculadoras interactivas de doblado" style="margin-bottom:24px;">
      <h2 style="font-size:16px;margin:0 0 12px;color:#0F2B46;">Calculadoras interactivas</h2>
      <ul style="list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/offset/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de desplazamiento (Offset)</a><span style="font-size:13px;color:#475569;">Distancia entre marcas y contracción a 10&deg;, 15&deg;, 22.5&deg;, 30&deg;, 45&deg; y 60&deg;.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/stub-up/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de doblez de 90&deg; (Stub-Up)</a><span style="font-size:13px;color:#475569;">Deducción (recogida) y marca exacta para conducto EMT, IMC y rígido.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/3-point-saddle/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de silla de 3 puntos</a><span style="font-size:13px;color:#475569;">Contracción central, distancia lateral (2.5&times;H) y diagrama a 45&deg;/22.5&deg; y 60&deg;/30&deg;.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/conduit-fill/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de llenado de conducto NEC</a><span style="font-size:13px;color:#475569;">Máximo de cables THHN y verificación 40%/31%/53% para EMT, IMC, rígido y PVC40.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/4-point-saddle/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de silla de 4 puntos</a><span style="font-size:13px;color:#475569;">Cuatro marcas y contracción total para librar ductos anchos y vigas.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/shrink/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de contracción de conducto</a><span style="font-size:13px;color:#475569;">Contracción por pulgada y compensación total antes de cortar el tubo conduit.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/rolling-offset/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de desplazamiento compuesto</a><span style="font-size:13px;color:#475569;">Desplazamiento real &radic;(subida&sup2; + avance&sup2;), rotación del doblador y contracción.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/kicked-90/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de codo 90&deg; con kick</a><span style="font-size:13px;color:#475569;">Marca de subida de 90&deg; con deducción, distancia del kick y ganancia total.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/wire-size/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de calibre de cable NEC</a><span style="font-size:13px;color:#475569;">Ampacidad NEC Tabla 310.16 para cobre y aluminio, 60/75/90&deg;C y carga continua 125%.</span></li>
        <li style="background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:14px;"><a href="/es/voltage-drop/" style="color:#0F2B46;font-weight:700;text-decoration:none;display:block;margin-bottom:4px;">Calculadora de caída de tensión NEC</a><span style="font-size:13px;color:#475569;">Verificación monofásica y trifásica NEC 3% / 5% con sugerencia automática de calibre AWG.</span></li>
      </ul>
    </nav>
    <nav aria-label="Guías prácticas de obra en español" style="margin-bottom:20px;">
      <h2 style="font-size:16px;margin:0 0 10px;color:#0F2B46;">Guías prácticas de obra</h2>
      <ul style="list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:8px;">
        <li><a href="/es/offset-6-pulgadas-emt-3-4-30-grados/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Offset de 6&quot; en EMT 3/4&quot; a 30&deg;: Marcas y Contracción</a></li>
        <li><a href="/es/doblez-90-emt-1-2-ajuste-deduccion/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Doblez de 90&deg; en EMT 1/2&quot;: Ajuste de Deducción</a></li>
        <li><a href="/es/silla-3-puntos-tubo-3-pulgadas-marcas/" style="display:inline-block;background:#FFFFFF;border:1px solid #D9E2EB;border-radius:8px;padding:8px 12px;color:#0F2B46;font-size:14px;text-decoration:none;">Silla de 3 Puntos Sobre Tubo de 3&quot;: Marcas 45&deg;/22.5&deg;</a></li>
      </ul>
    </nav>
    <p class="play-cta" style="margin:0;"><a href="{html.escape(PLAY_URL_HOME_ES)}" rel="noopener noreferrer" style="display:inline-block;background:#F4C317;color:#0F2B46;font-weight:700;padding:10px 16px;border-radius:8px;text-decoration:none;">Descargar Conduit Bend Calc en Google Play</a></p>
  </main>
</div>
<!-- static-seo-home-end -->"""

index_path = f"{EXPORT_DIR}/index.html"
with open(index_path) as f:
    raw_shell = f.read()

# 幂等：剥离旧的 SEO / App Links / 验证 / JSON-LD 标签，重复跑不再叠加。
def strip_seo_head(doc: str) -> str:
    cleaned = re.sub(r"<title>.*?</title>\s*", "", doc, flags=re.DOTALL)
    cleaned = re.sub(
        r'<meta\s+(?:name="(?:description|keywords|robots|google-site-verification|msvalidate\.01|twitter:[^"]*)"|property="(?:og:[^"]*|al:android:[^"]*)")[^>]*/?>\s*',
        "",
        cleaned,
    )
    cleaned = re.sub(
        r'<link\s+rel="(?:canonical|alternate)"[^>]*/?>\s*',
        "",
        cleaned,
    )
    cleaned = re.sub(
        r'<script\s+type="application/ld\+json">.*?</script>\s*',
        "",
        cleaned,
        flags=re.DOTALL,
    )
    cleaned = re.sub(
        r'<div id="root">\s*<!-- static-seo-home-start -->.*?<!-- static-seo-home-end -->\s*</div>',
        '<div id="root"></div>',
        cleaned,
        flags=re.DOTALL,
    )
    return cleaned


# 没有 iOS 版 App：首帧之前给 iPhone / iPad 打标记，静态外壳里的 Play 链接由 CSS 隐藏。
# 同一判断在 src/lib/webClient.ts isIosWeb 与 gen-seo-pages.py IOS_FLAG_SNIPPET。
IOS_FLAG_SNIPPET = (
    "<style>.os-ios .play-cta{display:none!important}</style>"
    "<script>if(/iphone|ipad|ipod/i.test(navigator.userAgent)||"
    "(/macintosh/i.test(navigator.userAgent)&&navigator.maxTouchPoints>1))"
    "document.documentElement.className+=' os-ios'</script>\n"
)


def build_home_html(template: str, html_lang: str, seo_block: str, home_static_html: str) -> str:
    doc = strip_seo_head(template)
    if re.search(r'<html\b[^>]*\blang="[^"]*"', doc, flags=re.IGNORECASE):
        doc = re.sub(
            r'(<html\b[^>]*\blang=")[^"]*(")',
            rf'\g<1>{html_lang}\g<2>',
            doc,
            count=1,
            flags=re.IGNORECASE,
        )
    else:
        doc = re.sub(r"<html\b", f'<html lang="{html_lang}"', doc, count=1, flags=re.IGNORECASE)
    doc = doc.replace("</head>", seo_block + "</head>", 1)
    if IOS_FLAG_SNIPPET not in doc:
        doc = doc.replace("</head>", IOS_FLAG_SNIPPET + "</head>", 1)
    if GA4_SNIPPET and "googletagmanager.com/gtag/js" not in doc:
        doc = doc.replace("</head>", GA4_SNIPPET + "</head>", 1)
    if CF_BEACON_SNIPPET and "cloudflareinsights.com/beacon" not in doc:
        doc = doc.replace("</head>", CF_BEACON_SNIPPET + "</head>", 1)
    if '<div id="root"></div>' in doc:
        doc = doc.replace(
            '<div id="root"></div>',
            f'<div id="root">\n{home_static_html}\n</div>',
            1,
        )
    return doc


content = build_home_html(raw_shell, "en", SEO_BLOCK, HOME_STATIC_HTML)
with open(index_path, "w") as f:
    f.write(content)

# 生成静态西班牙语首页 dist/es/index.html（与 EN 首页共用同一套 SPA bundle + 独立西语 SEO shell）。
es_home_dir = f"{EXPORT_DIR}/es"
os.makedirs(es_home_dir, exist_ok=True)
es_index_path = f"{es_home_dir}/index.html"
es_content = build_home_html(raw_shell, "es", SEO_BLOCK_ES, HOME_STATIC_HTML_ES)
with open(es_index_path, "w") as f:
    f.write(es_content)
print(f"es/index.html wrote (title {len(TITLE_ES)}, desc {len(DESC_ES)})")

# OG 分享图：expo export 不会拷贝未被代码引用的 assets，手动拷到 dist/（幂等，直接覆盖）。
og_src = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "og-image.png")
og_dst = f"{EXPORT_DIR}/og-image.png"
if os.path.exists(og_src):
    import shutil
    shutil.copyfile(og_src, og_dst)
    print("og-image.png copied to dist/")
else:
    print("warning: assets/og-image.png not found, skipping", file=sys.stderr)

# 生成隐私政策页 dist/privacy.html（修复全站页脚 /privacy.html 死链）。
privacy_path = f"{EXPORT_DIR}/privacy.html"
PRIVACY_HTML = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Privacy Policy — Conduit Bend Calc | WattFlow</title>
<meta name="description" content="Privacy Policy for Conduit Bend Calc by WattFlow: offline-first conduit bending calculator with no accounts, anonymous analytics and crash reporting, and optional Pro plans via Google Play Billing." />
<meta name="robots" content="index,follow" />
<link rel="canonical" href="{BASE_URL}/privacy" />
<style>
*, *::before, *::after {{ box-sizing: border-box; }}
body {{
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  margin: 0;
  padding: 0;
  background: #F5F8FB;
  color: #0F2B46;
  line-height: 1.65;
}}
.topbar {{
  background: #0F2B46;
  color: #FFFFFF;
  border-bottom: 3px solid #F4C317;
}}
.topbar-inner {{
  max-width: 800px;
  margin: 0 auto;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}}
.brand {{
  color: #FFFFFF;
  text-decoration: none;
  font-weight: 700;
  font-size: 1rem;
}}
.back-link {{
  color: #F4C317;
  text-decoration: none;
  font-weight: 600;
  font-size: .9rem;
}}
main {{
  max-width: 800px;
  margin: 24px auto 40px;
  padding: 24px;
  background: #FFFFFF;
  border: 1px solid #D9E2EB;
  border-radius: 8px;
}}
h1 {{ margin: 0 0 8px; font-size: 1.6rem; color: #0F2B46; }}
h2 {{ margin: 1.6rem 0 .5rem; font-size: 1.12rem; color: #0F2B46; }}
p, li {{ color: #1E3A56; }}
.muted {{ color: #52677B; font-size: .9rem; }}
a {{ color: #0F2B46; font-weight: 600; }}
footer {{
  max-width: 800px;
  margin: 0 auto 32px;
  padding: 0 16px;
  color: #52677B;
  font-size: .85rem;
}}
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="{BASE_URL}/">Conduit Bend Calc</a>
    <a class="back-link" href="{BASE_URL}/">All Calculators</a>
  </div>
</header>
<main>
  <h1>Privacy Policy</h1>
  <p class="muted">Conduit Bend Calc (also listed on Google Play as Conduit Bending &amp; Fill Calc, package <code>com.robin421.conduitbendcalc</code>) &middot; Published by WattFlow &middot; Effective date: December 31, 2026</p>
  <p>This Privacy Policy applies to the Conduit Bend Calc Android app and the website at <a href="{BASE_URL}/">{BASE_URL}</a>. Conduit Bend Calc is designed as an offline-first electrical conduit bending and NEC reference calculator for field electricians. It requires no account, displays no third-party ads, and we never sell your personal information.</p>

  <h2>1. No Accounts and On-Device Storage</h2>
  <p>You do not need to register, sign in, or provide your name, phone number, street address, or precise location to use the Android app or web calculators. Your calculation inputs (such as offset heights, conduit sizes, amperages, and distances), bend history, custom bender profiles, and calibration records are stored strictly on your own device using local storage (AsyncStorage on Android and browser local storage on the web) and are never uploaded to our servers.</p>
  <p>You can remove this local data at any time by clearing your history inside the app, clearing your browser storage, or uninstalling the app.</p>

  <h2>2. Analytics and Crash Reporting</h2>
  <p>To understand which calculators are used, improve reliability, and fix crashes, the app and website use the following limited analytics and diagnostics services:</p>
  <ul>
    <li><strong>Amplitude (Android &amp; Web):</strong> Records anonymous, low-cardinality product interaction events (such as opening the app or a calculator, completing a calculation, switching unit systems or language, paywall and purchase-funnel status, app version, build info, and installer source). Amplitude uses a randomly generated anonymous <code>device_id</code> and <code>session_id</code>, along with approximate location (city/region level) derived from IP address. Events are filtered through a strict allowlist and never include typed measurements, project notes, or personally identifiable information (PII).</li>
    <li><strong>Firebase Analytics (Android) &amp; Google Analytics 4 (Web):</strong> Records anonymous usage events (such as screens/pages viewed, calculation completed, unit system changed, and Pro screen viewed), a random app-instance identifier, basic device and app metadata (model, OS version, app version, language), and approximate location derived from IP address. These services are provided by Google under Google&rsquo;s Privacy Policy and are not used by us for third-party advertising or cross-app ad tracking.</li>
    <li><strong>Firebase Crashlytics (Android):</strong> In production builds, collects crash logs, stack traces, device and OS state at the time of a crash, and a Crashlytics Installation UUID / Firebase Installation ID solely to diagnose and fix stability issues. Crash data is automatically purged by Firebase on a rolling retention schedule (approximately 90 days).</li>
  </ul>
  <p>The app contains no advertising networks or third-party ads, and we do not sell your data.</p>

  <h2>3. Optional Pro Plans via Google Play Billing</h2>
  <p>All core bending and reference calculators work free of charge. On Android, we offer two optional, non-renewing Pro plans:</p>
  <ul>
    <li><strong>30-Day Pro Pass (<code>cbc_pro_30d</code>):</strong> A one-time, non-renewing pass that unlocks all Pro features for 30 days. It expires automatically after 30 days and does not auto-renew or charge you again.</li>
    <li><strong>Lifetime Pro (<code>cbc_pro_lifetime</code>):</strong> A one-time purchase that permanently unlocks all Pro features.</li>
  </ul>
  <p>All payments and billing details are processed entirely by Google Play Billing. WattFlow never sees, collects, or stores your credit card number or billing account information. The app queries Google Play only to verify your purchase entitlement and purchase timestamp (to calculate 30-day pass expiry and restore purchases after reinstalling), and caches a non-personal entitlement flag locally so Pro continues to work offline.</p>

  <h2>4. Voluntary Feedback (In-App &amp; Web)</h2>
  <p>Both the in-app Feedback screen on Android and the web feedback form at <a href="{BASE_URL}/feedback">{BASE_URL}/feedback</a> are processed by our Feedback Hub. Only when you voluntarily submit feedback do we receive:</p>
  <ul>
    <li>The feedback category and message you write</li>
    <li>An optional email address, only if you choose to provide one</li>
    <li>Basic technical diagnostics: product identifier (<code>conduit</code>), app version, operating system/API level (or <code>Web</code>), and app language</li>
  </ul>
  <p>Calculation history, custom bender profiles, and payment details are never attached to feedback submissions. Please avoid entering sensitive personal information in your feedback message.</p>

  <h2>5. Data Security, Retention, and Deletion</h2>
  <ul>
    <li><strong>Encryption in transit:</strong> All network requests sent to Amplitude, Firebase, Google Play, and our Feedback Hub are encrypted in transit over HTTPS/TLS.</li>
    <li><strong>Local data:</strong> Cleared anytime from inside the app, via browser storage settings, or by uninstalling the app.</li>
    <li><strong>Analytics and crash data:</strong> Uses random or installation-scoped identifiers not linked to your real-world identity. Crashlytics reports expire automatically after approximately 90 days.</li>
    <li><strong>Feedback deletion:</strong> To request deletion of a feedback submission or optional email address you provided, email <a href="mailto:admin@wattflow.net">admin@wattflow.net</a> with your ticket ID or the email address used.</li>
  </ul>

  <h2>6. Children&rsquo;s Privacy</h2>
  <p>Conduit Bend Calc is a professional trade tool built for electricians and electrical apprentices. It is not directed to children under 13 (or the applicable age of digital consent in your jurisdiction), and we do not knowingly collect personal information from children. If you believe a child has submitted personal information via our feedback form, contact <a href="mailto:admin@wattflow.net">admin@wattflow.net</a> and we will remove it.</p>

  <h2>7. Changes and Contact</h2>
  <p>If this Privacy Policy changes, we will post the updated version at <a href="{BASE_URL}/privacy">{BASE_URL}/privacy</a> with a new effective date.</p>
  <ul>
    <li><strong>Publisher / Developer:</strong> WattFlow</li>
    <li><strong>Email:</strong> <a href="mailto:admin@wattflow.net">admin@wattflow.net</a></li>
    <li><strong>Feedback Form:</strong> <a href="{BASE_URL}/feedback">{BASE_URL}/feedback</a></li>
  </ul>
</main>
<footer>&copy; 2026 Conduit Bend Calc &middot; Built by WattFlow &middot; <a href="{BASE_URL}/">Back to Calculators</a></footer>
</body>
</html>
"""
with open(privacy_path, "w") as f:
    f.write(PRIVACY_HTML)
print("privacy.html wrote")

# 隐私页注入 GA4 基础代码，保证整站口径一致。
if GA4_SNIPPET and os.path.exists(privacy_path):
    with open(privacy_path) as f:
        privacy = f.read()
    if "googletagmanager" not in privacy:
        privacy = privacy.replace("</head>", GA4_SNIPPET + "</head>", 1)
        with open(privacy_path, "w") as f:
            f.write(privacy)
        print("GA4 injected into privacy.html")

# 隐私页同样注入 Cloudflare Web Analytics beacon（与 GA4 同样的注入位置和幂等标记）。
if CF_BEACON_SNIPPET and os.path.exists(privacy_path):
    with open(privacy_path) as f:
        privacy = f.read()
    if "cloudflareinsights.com/beacon" not in privacy:
        privacy = privacy.replace("</head>", CF_BEACON_SNIPPET + "</head>", 1)
        with open(privacy_path, "w") as f:
            f.write(privacy)
        print("CF beacon injected into privacy.html")

# 10 个 SPA 工具页 shell（scripts/gen-seo-tool-shells.ts 生成 dist/<slug>/index.html）。
# 若 shell 在 GA4 注入之后生成（见 CHANGELOG 构建顺序），它们已经继承了 index.html
# 的 gtag；若在其之前生成，则此处补齐，保证新工具页无论构建顺序都能被 GA4 覆盖。
TOOL_SHELL_SLUGS = [
    "offset",
    "stub-up",
    "3-point-saddle",
    "conduit-fill",
    "4-point-saddle",
    "shrink",
    "rolling-offset",
    "kicked-90",
    "wire-size",
    "voltage-drop",
]
TOOL_SHELL_TARGETS = [
    *TOOL_SHELL_SLUGS,
    *[f"es/{slug}" for slug in TOOL_SHELL_SLUGS],
]
if GA4_SNIPPET:
    for slug in TOOL_SHELL_TARGETS:
        shell_path = f"{EXPORT_DIR}/{slug}/index.html"
        if not os.path.exists(shell_path):
            continue
        with open(shell_path) as f:
            shell = f.read()
        if "googletagmanager" in shell:
            continue
        shell = shell.replace("</head>", GA4_SNIPPET + "</head>", 1)
        with open(shell_path, "w") as f:
            f.write(shell)
        print(f"GA4 injected into {slug}/index.html")

# 全部 EN + ES SPA 工具页 shell 同样补齐 Cloudflare Web Analytics beacon。
if CF_BEACON_SNIPPET:
    for slug in TOOL_SHELL_TARGETS:
        shell_path = f"{EXPORT_DIR}/{slug}/index.html"
        if not os.path.exists(shell_path):
            continue
        with open(shell_path) as f:
            shell = f.read()
        if "cloudflareinsights.com/beacon" in shell:
            continue
        shell = shell.replace("</head>", CF_BEACON_SNIPPET + "</head>", 1)
        with open(shell_path, "w") as f:
            f.write(shell)
        print(f"CF beacon injected into {slug}/index.html")

with open(f"{EXPORT_DIR}/robots.txt", "w") as f:
    f.write(f"User-agent: *\nAllow: /\n\nSitemap: {BASE_URL}/sitemap.xml\n")

# Standalone SEO landing pages generated by scripts/gen-seo-pages.py +
# 10 interactive SPA tool shells generated by scripts/gen-seo-tool-shells.ts.
# Duplicate static calculator slugs (offset-calculator/, stub-up-calculator/,
# 3-point-saddle-calculator/, 4-point-saddle-calculator/, conduit-shrink-calculator/,
# rolling-offset-calculator/, kick-90-calculator/) are 301-redirected in
# dist/_redirects and excluded from sitemap.xml.
SEO_PATHS = [
    # 10 Interactive SEO Tools (Top-4 first). Keep in sync with src/seo/toolPages.ts.
    "offset/",
    "stub-up/",
    "3-point-saddle/",
    "conduit-fill/",
    "4-point-saddle/",
    "shrink/",
    "rolling-offset/",
    "kicked-90/",
    "wire-size/",
    "voltage-drop/",
    # 19 Static SEO guides & charts (scripts/gen-seo-pages.py).
    "conduit-bending-calculator/",
    "90-degree-bend-calculator/",
    "conduit-bending-chart/",
    "parallel-offset-calculator/",
    "how-to-bend-emt-conduit/",
    "conduit-bending-formula/",
    "hand-bender-markings/",
    "emt-sizes-chart/",
    "box-offset-bend/",
    "how-to-bend-3-4-emt/",
    "emt-vs-rigid-bending/",
    "offset-multiplier-guide/",
    "conduit-bending-gain/",
    "conduit-bending-deduct/",
    "conduit-bending-mistakes/",
    "conduit-bend-radius/",
    # Worked Electrician Field Guides (T35).
    "6-inch-offset-3-4-emt-30-degrees/",
    "1-2-emt-90-stub-up-take-up-fix/",
    "3-point-saddle-3-inch-pipe-marks/",
]

# Spanish static SEO routes (T46: 10 interactive ES tool shells + 3 ES worked guides; /es/ home added below).
SEO_PATHS_ES = [
    # 10 Spanish Interactive SEO Tools (scripts/gen-seo-tool-shells.ts).
    "es/offset/",
    "es/stub-up/",
    "es/3-point-saddle/",
    "es/conduit-fill/",
    "es/4-point-saddle/",
    "es/shrink/",
    "es/rolling-offset/",
    "es/kicked-90/",
    "es/wire-size/",
    "es/voltage-drop/",
    # 3 Spanish Worked Electrician Field Guides (scripts/gen-seo-pages.py).
    "es/offset-6-pulgadas-emt-3-4-30-grados/",
    "es/doblez-90-emt-1-2-ajuste-deduccion/",
    "es/silla-3-puntos-tubo-3-pulgadas-marcas/",
]

today_iso = datetime.date.today().isoformat()

sitemap_entries = [
    (f"{BASE_URL}/", "weekly", "1.0"),
    *[(f"{BASE_URL}/{path}", "monthly", "0.8") for path in SEO_PATHS],
    (f"{BASE_URL}/es/", "weekly", "0.9"),
    *[(f"{BASE_URL}/{path}", "monthly", "0.8") for path in SEO_PATHS_ES],
]
sitemap_locs = [loc for loc, _, _ in sitemap_entries]
assert len(sitemap_locs) == len(set(sitemap_locs)), "Duplicate URLs in sitemap.xml"
assert len(sitemap_locs) == 44, f"Expected 44 sitemap URLs, got {len(sitemap_locs)}"

with open(f"{EXPORT_DIR}/sitemap.xml", "w") as f:
    f.write('<?xml version="1.0" encoding="UTF-8"?>\n')
    f.write('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
    for loc, changefreq, priority in sitemap_entries:
        f.write(
            "  <url>\n"
            f"    <loc>{loc}</loc>\n"
            f"    <lastmod>{today_iso}</lastmod>\n"
            f"    <changefreq>{changefreq}</changefreq>\n"
            f"    <priority>{priority}</priority>\n"
            "  </url>\n"
        )
    f.write("</urlset>\n")
print(f"sitemap.xml wrote ({len(sitemap_locs)} unique canonical URLs)")

# Google Play App Links: dist/.well-known/assetlinks.json
raw_fingerprints = (os.environ.get("ANDROID_SHA256_FINGERPRINTS") or "").strip()
fingerprints = [fp.strip() for fp in raw_fingerprints.split(",") if fp.strip()]
well_known_dir = f"{EXPORT_DIR}/.well-known"
os.makedirs(well_known_dir, exist_ok=True)
assetlinks = [
    {
        "relation": ["delegate_permission/common.handle_all_urls"],
        "target": {
            "namespace": "android_app",
            "package_name": ANDROID_PACKAGE,
            "sha256_cert_fingerprints": fingerprints,
        },
    }
]
with open(f"{well_known_dir}/assetlinks.json", "w") as f:
    json.dump(assetlinks, f, indent=2)
    f.write("\n")

if fingerprints:
    print(f"assetlinks.json wrote ({len(fingerprints)} SHA-256 fingerprint(s))")
else:
    print(
        "warning: ANDROID_SHA256_FINGERPRINTS not set; assetlinks.json has empty "
        "sha256_cert_fingerprints. Set ANDROID_SHA256_FINGERPRINTS=\"AA:BB:...\" "
        "from Google Play Console > App integrity > App signing key certificate before deploy.",
        file=sys.stderr,
    )

# Cloudflare Pages static headers: dist/_headers
headers_content = """/.well-known/assetlinks.json
  Content-Type: application/json
  Access-Control-Allow-Origin: *

/sitemap.xml
  Content-Type: application/xml; charset=utf-8

/robots.txt
  Content-Type: text/plain; charset=utf-8

/sw.js
  Cache-Control: no-cache
"""
with open(f"{EXPORT_DIR}/_headers", "w") as f:
    f.write(headers_content)
print("Cloudflare Pages _headers wrote")

# Cloudflare Pages 301 permanent redirects: deduplicate legacy static calculator slugs
redirects_content = """/offset-calculator /offset/ 301
/offset-calculator/ /offset/ 301
/stub-up-calculator /stub-up/ 301
/stub-up-calculator/ /stub-up/ 301
/3-point-saddle-calculator /3-point-saddle/ 301
/3-point-saddle-calculator/ /3-point-saddle/ 301
/4-point-saddle-calculator /4-point-saddle/ 301
/4-point-saddle-calculator/ /4-point-saddle/ 301
/conduit-shrink-calculator /shrink/ 301
/conduit-shrink-calculator/ /shrink/ 301
/rolling-offset-calculator /rolling-offset/ 301
/rolling-offset-calculator/ /rolling-offset/ 301
/kick-90-calculator /kicked-90/ 301
/kick-90-calculator/ /kicked-90/ 301
"""
with open(f"{EXPORT_DIR}/_redirects", "w") as f:
    f.write(redirects_content)
print("Cloudflare Pages _redirects wrote (14 301 rules)")

# Bing IndexNow verification key file: dist/<INDEXNOW_KEY>.txt
indexnow_key = (os.environ.get("INDEXNOW_KEY") or "").strip()
if indexnow_key:
    if re.fullmatch(r"[A-Za-z0-9\-]{8,128}", indexnow_key):
        with open(f"{EXPORT_DIR}/{indexnow_key}.txt", "w") as f:
            f.write(indexnow_key + "\n")
        print(f"IndexNow key file wrote: {indexnow_key}.txt")
    else:
        print(f"warning: ignoring malformed INDEXNOW_KEY {indexnow_key!r}", file=sys.stderr)

print(f"SEO injected: title={TITLE[:40]}... base={BASE_URL}")
print(f"GA4: {'on (' + GA4_ID + ')' if GA4_ID else 'off'}")
print(
    f"CF beacon: {'on (' + CF_BEACON_TOKEN + ')' if CF_BEACON_TOKEN else 'off'}"
)


# ---------------------------------------------------------------------------
# Service worker: 预缓存只放首屏关键资源（HTML shell + index.html 直接引用的
# entry bundle）；按路由拆分的 async chunk（工具页 / 内部 App）不预缓存，
# 但首次在线加载时按需写入 runtime cache，之后离线也能用。
# 不缓存任何第三方（gtag 等）或图片，避免无谓占用。
# ---------------------------------------------------------------------------
html_path = f"{EXPORT_DIR}/index.html"
with open(html_path) as f:
    index_html = f.read()
entry_match = re.search(r'src="(/_expo/static/js/web/[^"]+\.js)"', index_html)
precache = ["/", "/index.html"]
if entry_match:
    precache.append(entry_match.group(1))
version = (
    os.path.basename(entry_match.group(1)).split(".")[0]
    if entry_match
    else "v1"
)
sw = f"""/* Generated by scripts/inject-web-seo.py. Do not edit in dist. */
const CACHE = 'bendcalc-shell-{version}';
const PRECACHE = {precache!r};

self.addEventListener('install', (event) => {{
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
}});

self.addEventListener('activate', (event) => {{
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
}});

/** 只对同源 JS chunk 做 cache-first（命中就返回，未命中回源并回填）。 */
async function cachedScript(request) {{
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {{
    cache.put(request, response.clone());
  }}
  return response;
}}

self.addEventListener('fetch', (event) => {{
  const {{ request }} = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 导航：优先网络，离线回退缓存的 SPA shell（SPA 路由自己解析 path）。
  if (request.mode === 'navigate') {{
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')));
    return;
  }}

  // 首屏关键资源 + 按路由拆分的 JS chunk：cache-first。
  if (
    PRECACHE.includes(url.pathname) ||
    url.pathname.startsWith('/_expo/static/js/web/')
  ) {{
    event.respondWith(cachedScript(request));
  }}
}});
"""
with open(f"{EXPORT_DIR}/sw.js", "w") as f:
    f.write(sw)
print(
    f"Service worker wrote: cache={version}, precache={precache}"
)
