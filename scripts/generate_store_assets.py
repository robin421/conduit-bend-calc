#!/usr/bin/env python3
"""
Generate high-converting Google Play ASO Assets for Conduit Bend Calc v2.0.0:
- 4-locale metadata: en-US, en-CA, es-US, es-419 (title, short_description, full_description)
- 6 x 1080x1920 24-bit RGB Store Screenshots per locale (24 total) using:
  * 6 ChatGPT-generated commercial photography / industrial lighting backgrounds (assets/store-bg/)
  * 4 varied editorial layouts (hero person + directional gaze, bright blueprint + zoomed callout,
    dark blueprint + wide CAD zoom, warm workbench + left-anchored keypad) to avoid monotony
  * 100% lossless real v2.0.0 Android device screenshots (assets/store-raw/)
- 4 x 1024x500 24-bit RGB Feature Graphics (split dark navy + electrician bending EMT conduit)
- 4 x 512x512 24-bit RGB Store Icons
- Full validation against Google Play character limits, forbidden Spanish terms, dimensions,
  color mode, text collision, and zero duplicates.
"""
from __future__ import annotations

import hashlib
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

SCREENSHOT_WIDTH = 1080
SCREENSHOT_HEIGHT = 1920
FEATURE_WIDTH = 1024
FEATURE_HEIGHT = 500

# Brand tokens aligned with src/brandPalette.ts & src/theme.ts
NAVY_BG = "#0F2B46"
NAVY_DEEP = "#091D30"
NAVY_FRAME = "#0B1929"
NAVY_BORDER = "#335575"
SAFETY_YELLOW = "#F4C317"
GREEN_COMPLIANT = "#16A34A"
TEXT_WHITE = "#FFFFFF"
TEXT_MUTED_DARK = "#D0E0EE"
TEXT_NAVY = "#0F2B46"
TEXT_MUTED_LIGHT = "#334E68"

BASE_DIR = Path(__file__).resolve().parent.parent
METADATA_DIR = BASE_DIR / "fastlane" / "metadata" / "android"
RAW_ASSETS_DIR = BASE_DIR / "assets" / "store-raw"
BG_ASSETS_DIR = BASE_DIR / "assets" / "store-bg"

LISTINGS = {
    "en-US": {
        "title": "Conduit Bender & EMT Pipe Calc",
        "shortDescription": 'Fast conduit offsets, 90° stubs, saddles & NEC fill. 1/16" marks, 100% offline.',
        "fullDescription": """Stop wasting pipe on trial-and-error bends. Conduit Bender & EMT Pipe Calc is the fast, 100% offline conduit bending and NEC electrical calculator built for commercial electricians, industrial electricians, and apprentices.

Calculate exact mark-to-mark spacing, shrink allowances, and stub-up marks in seconds. Read every measurement in real tape-measure fractions down to 1/16"—no mental decimal conversions while standing on a ladder.

----------------------------------------
CORE CONDUIT BENDING CALCULATORS
----------------------------------------
• Offset Bends: Enter obstacle height and angle (10°, 15°, 22.5°, 30°, 45°, 60°). Calculates exact mark spacing and pipe shrink instantly with a live bend diagram.
• 90° Stub-Up: Enter target stub height and let the app apply take-up deduction for your exact first mark. Single-thumb presets for 1/2", 3/4", and 1" EMT.
• 3-Point Saddle: Clear round pipes and narrow obstacles with exact center mark, side mark spacing, and center shrink.
• 4-Point Saddle: Clear rectangular ducts and wide obstructions with dual-offset flat-top calculations.
• Rolling Offset: Solve compound offsets across both rise and roll dimensions.
• Kicked 90° Bends: Combine a 90° stub with an offset kick in one stick of conduit.

----------------------------------------
NEC 2023 CONDUIT FILL & ELECTRICAL TOOLS
----------------------------------------
• NEC Conduit Fill: Instant maximum conductor capacity and % fill check for EMT, IMC, Rigid (RMC), and PVC Schedule 40 from 1/2" to 4" trade sizes (14 AWG to 500 kcmil THHN/THWN-2).
• 40% Fill Rule Compliance: Verify NEC 2023 Chapter 9 Tables 1, 4, and 5 (53% / 31% / 40% fill limits) right on the jobsite.
• Wire Sizing & Ampacity: Copper and aluminum conductor sizing based on NEC 2023 ratings.
• Voltage Drop Calculator: Fast single-phase and three-phase circuit calculations.

----------------------------------------
CALIBRATED FOR YOUR BENDER
----------------------------------------
Bender shoes vary by brand and model. Built-in shoe profiles include:
• Ideal® hand benders (74-026 1/2" EMT, 74-027 3/4" EMT)
• Klein Tools® hand benders (51603, 51604, 51605 EMT)
• Greenlee® benders (1800 Rigid 1/2"–1", 555 EMT 1/2"–2")
• Custom Bender Profiles & Guided Calibration (Pro): Dial in exact centerline radius, take-up, and gain for worn shoes or any other bender.

----------------------------------------
ALL-NEW v2.0 UI & JOBSITE UX
----------------------------------------
• Launch-Direct Workbench: Opens straight into your last bend with always-visible dual-view CAD diagrams—no menu hunting.
• Built-In 1/16" Tape Keypad: Fast one-handed entry in Fraction (1/16"), Decimal inches, or Metric (mm) plus a top quick bender switcher.
• Custom Bend Tab Order: Reorder or pin your most-used bends manually, with gentle usage suggestions and smoother bottom navigation.
• Saved History & Trade Tables: Reopen recent bends in one tap, check multipliers/shrink/take-up, and switch English / Spanish (EN / ES) or Light / Dark field themes.

----------------------------------------
100% OFFLINE & PRIVACY-FIRST
----------------------------------------
• Works 100% offline in electrical rooms, basements, and high-rise sites with zero signal.
• No account, no sign-in, and zero ads—built for fast one-handed use with work gloves.

Enjoying the v2.0 redesign or want a bender profile added? Leave a rating on Google Play or send feedback right from Settings—every field note helps us improve.

----------------------------------------
TRADEMARK DISCLAIMER
----------------------------------------
Independent calculator tool; not affiliated with or endorsed by Ideal Industries, Klein Tools, or Greenlee. All brand names and trademarks belong to their respective owners."""
    },
    "en-CA": {
        "title": "Conduit Bender & EMT Pipe Calc",
        "shortDescription": 'EMT, IMC & Rigid offsets, 90° stubs & fill. Metric mm/cm & 1/16" marks, offline.',
        "fullDescription": """Stop wasting pipe on trial-and-error bends. Conduit Bender & EMT Pipe Calc is the fast, 100% offline conduit bending and electrical calculator built for Canadian commercial electricians, industrial electricians, and apprentices.

Switch seamlessly between Metric (mm/cm), real 1/16" tape-measure fractions, and decimal inches in one tap. Calculate exact mark-to-mark spacing, shrink allowances, and 90° stub-up marks for EMT, IMC, and Rigid conduit in seconds—no mental conversions while working off a ladder.

----------------------------------------
CORE CONDUIT BENDING CALCULATORS
----------------------------------------
• Offset Bends: Enter obstacle height and bend angle (10°, 15°, 22.5°, 30°, 45°, 60°). Get exact mark-to-mark spacing and shrink instantly with a live bend diagram.
• 90° Stub-Up: Enter target stub height and apply take-up deduction automatically for your exact first mark. Quick presets for 1/2", 3/4", and 1" EMT plus Rigid / IMC support.
• 3-Point Saddle: Clear round pipes and narrow obstacles with exact centre mark, side spacing, and centre shrink.
• 4-Point Saddle: Clear rectangular ducts and wide obstructions with dual-offset flat-top mark layouts.
• Rolling Offset: Solve compound offsets across both rise and roll dimensions.
• Kicked 90° Bends: Combine a 90° stub-up with an offset kick in one stick of conduit.

----------------------------------------
METRIC (mm/cm) & 1/16" TAPE FRACTIONS
----------------------------------------
• Instant Unit Switching: Work in Metric (mm/cm), Fraction (1/16" tape-measure marks), or Decimal inches on every calculator.
• EMT, IMC, Rigid & PVC Support: Built for everyday Canadian commercial and industrial conduit runs.
• Live SVG Bend Diagrams: Visual guides showing mark locations (M1, M2, M3), angles, and shrink at a glance.

----------------------------------------
CONDUIT FILL & ELECTRICAL CALCULATORS
----------------------------------------
• NEC 2023 Conduit Fill: Instant maximum conductor capacity and % fill check for EMT, IMC, Rigid (RMC), and PVC Schedule 40 from 1/2" to 4" trade sizes (14 AWG to 500 kcmil THHN/THWN-2, Chapter 9 Tables 1, 4 & 5 — 53% / 31% / 40% fill limits).
• Wire Sizing & Ampacity: Copper and aluminum conductor sizing reference based on NEC 2023 ratings.
• Voltage Drop Calculator: Fast single-phase and three-phase circuit voltage drop calculations.

----------------------------------------
CALIBRATED FOR YOUR BENDER
----------------------------------------
Bender shoes vary by brand and wear. Built-in shoe profiles include:
• Ideal® hand benders (74-026 1/2" EMT, 74-027 3/4" EMT)
• Klein Tools® hand benders (51603, 51604, 51605 EMT)
• Greenlee® benders (1800 Rigid 1/2"–1", 555 EMT 1/2"–2")
• Custom Bender Profiles & Guided Calibration (Pro): Measure and dial in exact centreline radius, take-up, and gain for worn shoes or any other bender.

----------------------------------------
ALL-NEW v2.0 UI & JOBSITE UX
----------------------------------------
• Launch-Direct Workbench: Opens straight into your last bend with always-visible dual-view CAD diagrams and custom bend tab ordering.
• Built-In 1/16" & Metric Entry: Fast one-handed keypad, top quick bender switcher, and high-contrast Light / Dark field modes.
• Works 100% offline in electrical rooms, shafts, and basements with zero ads and no sign-in.
• Saved Calculation History & Trade Reference Tables (multipliers, shrink, take-up).

Enjoying the v2.0 redesign or want a bender profile added? Leave a rating on Google Play or send feedback right from Settings—every field note helps us improve.

----------------------------------------
TRADEMARK DISCLAIMER
----------------------------------------
Independent calculator tool; not affiliated with or endorsed by Ideal Industries, Klein Tools, or Greenlee. All brand names and trademarks belong to their respective owners."""
    },
    "es-US": {
        "title": "Doblador de Tubos EMT Conduit",
        "shortDescription": 'Offsets, curvas 90°, sillas y llenado NEC para tubo conduit. 1/16" y offline.',
        "fullDescription": """Deja de desperdiciar tubo conduit con dobleces a prueba y error. Doblador de Tubos EMT Conduit es la calculadora rápida y 100% offline diseñada para electricistas comerciales, industriales y aprendices.

Calcula separación exacta entre marcas, contracción (shrink) y marcas de subida en segundos. Lee cada medida en fracciones reales de cinta métrica de hasta 1/16"—sin conversiones decimales mentales arriba de la escalera.

----------------------------------------
CALCULADORAS DE DOBLADO DE CONDUCTO
----------------------------------------
• Desplazamiento (Offset): Ingresa la altura del obstáculo y el ángulo (10°, 15°, 22.5°, 30°, 45°, 60°). Calcula distancia entre marcas y contracción al instante con diagrama de doblez.
• Subida de 90° (Stub-Up): Ingresa la altura objetivo; aplica la deducción de take-up para darte la primera marca exacta. Preajustes rápidos para 1/2", 3/4" y 1" EMT.
• Silla de 3 Puntos (3-Point Saddle): Libra conductos redondos y obstáculos angostos con marca central, marcas laterales y contracción.
• Silla de 4 Puntos (4-Point Saddle): Libra ductos rectangulares y obstáculos anchos con parte superior plana.
• Desplazamiento Compuesto (Rolling Offset): Calcula offsets combinados en altura y desplazamiento lateral.
• Curva de 90° con Kick (Kicked 90°): Combina una subida de 90° con un desplazamiento en el mismo tubo conduit.

----------------------------------------
LLENADO NEC 2023 Y CALCULADORAS ELÉCTRICAS
----------------------------------------
• Llenado de Conducto NEC: Capacidad máxima de cables y porcentaje de llenado para EMT, IMC, Rigid (RMC) y PVC Cédula 40 de 1/2" a 4" (calibres 14 AWG a 500 kcmil THHN/THWN-2).
• Regla del 40% NEC: Verifica las Tablas 1, 4 y 5 del Capítulo 9 del NEC 2023 (límites de 53%, 31% y 40%) directo en la obra.
• Calibre de Cable y Ampacidad: Selección de conductores de cobre y aluminio según NEC 2023.
• Caída de Tensión: Cálculos rápidos para circuitos monofásicos y trifásicos.

----------------------------------------
CALIBRADO PARA TU DOBLADOR
----------------------------------------
Las zapatas cambian según marca y modelo. Incluye ajustes preconfigurados para:
• Dobladores manuales Ideal® (74-026 1/2" EMT, 74-027 3/4" EMT)
• Dobladores manuales Klein Tools® (51603, 51604, 51605 EMT)
• Dobladores Greenlee® (1800 Rigid 1/2"–1", 555 EMT 1/2"–2")
• Perfiles Personalizados y Calibración Guiada (Pro): Ajusta radio, take-up y ganancia exactos para zapatas desgastadas o cualquier otro doblador.

----------------------------------------
NUEVA INTERFAZ v2.0 Y UX EN OBRA
----------------------------------------
• Mesa de Trabajo Directa: Abre en tu último doblez con diagramas CAD dobles siempre visibles.
• Teclado Integrado de 1/16": Entrada rápida con una mano en Fracción (1/16"), Decimales o Métrico (mm) y selector superior de doblador.
• Pestañas Personalizables: Ordena tus dobleces favoritos a tu gusto, revisa historial y tablas, y cambia entre tema claro/oscuro o ES / EN.

----------------------------------------
100% OFFLINE Y SIN ANUNCIOS
----------------------------------------
• Funciona 100% sin internet en cuartos eléctricos, sótanos y obras sin señal.
• Sin cuentas y cero anuncios, pensado para usarse con una mano y guantes.

¿Te gusta la nueva v2.0 o falta un doblador? Déjanos una calificación o envía tu opinión desde Ajustes: cada nota de obra nos ayuda a mejorar.

----------------------------------------
AVISO DE MARCAS REGISTRADAS
----------------------------------------
Herramienta independiente; no afiliada ni respaldada por Ideal Industries, Klein Tools o Greenlee. Todas las marcas registradas pertenecen a sus respectivos propietarios."""
    },
    "es-419": {
        "title": "Doblador de Tubos EMT Conduit",
        "shortDescription": 'Offsets, curvas 90° y llenado NEC en EMT/IMC/Rigid. 1/16" y mm/cm, offline.',
        "fullDescription": """Deja de desperdiciar tubo conduit con dobleces a prueba y error. Doblador de Tubos EMT Conduit es la calculadora rápida y 100% offline creada para electricistas comerciales, industriales y aprendices en México y Latinoamérica.

Calcula separación exacta entre marcas, contracción (shrink) y marcas de subida de 90° en segundos. Cambia con un toque entre fracciones reales de cinta métrica (1/16"), pulgadas decimales y milímetros (mm/cm)—sin hacer conversiones mentales arriba de la escalera.

----------------------------------------
CALCULADORAS DE DOBLADO DE CONDUIT
----------------------------------------
• Desplazamiento (Offset): Ingresa la altura del obstáculo y el ángulo (10°, 15°, 22.5°, 30°, 45°, 60°). Obtén la distancia entre marcas y la contracción al instante con diagrama visual de doblez.
• Subida de 90° (Stub-Up): Ingresa la altura final y aplica automáticamente la recogida (take-up) para darte la primera marca exacta. Preajustes rápidos para 1/2", 3/4" y 1" EMT, además de soporte para IMC y Rigid.
• Silla de 3 Puntos (3-Point Saddle): Libra obstáculos angostos y conductos redondos con marca central, marcas laterales y contracción exacta.
• Silla de 4 Puntos (4-Point Saddle): Libra ductos rectangulares y obstáculos anchos con doble desplazamiento y parte superior plana.
• Desplazamiento Compuesto (Rolling Offset): Resuelve desplazamientos combinados en altura y recorrido lateral.
• Curva de 90° con Patada (Kicked 90°): Combina una subida de 90° con un desplazamiento en el mismo tramo de tubo conduit.

----------------------------------------
LLENADO NEC 2023 Y HERRAMIENTAS ELÉCTRICAS
----------------------------------------
• Llenado de Conducto NEC: Capacidad máxima de cables y porcentaje de llenado para tubo EMT, IMC, Rigid (RMC) y PVC Cédula 40 desde 1/2" hasta 4" (calibres 14 AWG a 500 kcmil THHN/THWN-2).
• Regla del 40% NEC: Verifica las Tablas 1, 4 y 5 del Capítulo 9 del NEC 2023 (límites de 53%, 31% y 40%) directo en la obra.
• Calibre de Cable y Ampacidad: Selección de conductores de cobre y aluminio con referencia NEC 2023.
• Caída de Voltaje: Cálculo rápido para circuitos monofásicos y trifásicos.

----------------------------------------
CALIBRADO PARA TU DOBLADOR
----------------------------------------
Cada zapata varía según marca y desgaste. Incluye perfiles preconfigurados para:
• Dobladores manuales Ideal® (74-026 1/2" EMT, 74-027 3/4" EMT)
• Dobladores manuales Klein Tools® (51603, 51604, 51605 EMT)
• Dobladores Greenlee® (1800 Rigid 1/2"–1", 555 EMT 1/2"–2")
• Perfiles Propios y Calibración Guiada (Pro): Mide tu doblador gratis y guarda radio, recogida (take-up) y ganancia exactos para zapatas desgastadas o cualquier otro doblador.

----------------------------------------
NUEVA INTERFAZ v2.0 Y UX EN OBRA
----------------------------------------
• Acceso Directo y Diagramas CAD: Abre directo en tu último doblez con guías CAD siempre visibles.
• Entrada Rápida con Una Mano: Teclado integrado de 1/16" o mm/cm, selector superior de doblador y pestañas reordenables a tu ritmo.
• Historial, Tablas y Tema Claro/Oscuro: Consulta multiplicadores y cambia entre ES / EN al instante.

----------------------------------------
100% OFFLINE Y SIN ANUNCIOS
----------------------------------------
• Funciona 100% sin internet en sótanos, plantas industriales y obras sin señal.
• Sin cuentas y cero anuncios, ideal para usarse con una mano y guantes.

¿Te gusta la nueva v2.0 o quieres sugerir un perfil? Déjanos una calificación o escribe desde Ajustes: cada comentario nos ayuda a mejorar.

----------------------------------------
AVISO DE MARCAS REGISTRADAS
----------------------------------------
Herramienta independiente; no afiliada ni respaldada por Ideal Industries, Klein Tools o Greenlee. Todas las marcas registradas pertenecen a sus respectivos propietarios."""
    },
}

# 6 varied editorial ASO layouts (dark person -> bright blueprint -> dark CAD zoom -> warm workbench -> bright NEC -> dark person offline)
STORYBOARD = [
    {
        "filename": "01_offset.png",
        "raw_name": "01_offset.png",
        "bg_name": "bg_01_electrician_hero.png",
        "layout": "hero_person_left",
        "en-US": {
            "pill": "ALL-NEW v2.0 UI",
            "headline": "Bend Right.\nFirst Try.",
            "subtitle": 'Live CAD diagrams & 1/16" tape marks',
            "chips": ['1/16" Tape Marks', "Dual CAD View", "Zero Ads"],
        },
        "en-CA": {
            "pill": "ALL-NEW v2.0 UI",
            "headline": "Bend Right.\nFirst Try.",
            "subtitle": 'Live CAD • 1/16" & Metric mm marks',
            "chips": ['1/16" & mm', "Dual CAD View", "Zero Ads"],
        },
        "es-US": {
            "pill": "NUEVA INTERFAZ v2.0",
            "headline": "Dobla Exacto.\nA la Primera.",
            "subtitle": 'Diagramas CAD en vivo y marcas 1/16"',
            "chips": ['Marcas 1/16"', "Vista CAD Doble", "Sin Anuncios"],
        },
        "es-419": {
            "pill": "NUEVA INTERFAZ v2.0",
            "headline": "Dobla Exacto.\nA la Primera.",
            "subtitle": 'Diagramas CAD • 1/16" y milímetros',
            "chips": ['1/16" y mm', "Vista CAD Doble", "Sin Anuncios"],
        },
    },
    {
        "filename": "02_stub.png",
        "raw_name": "02_stub.png",
        "bg_name": "bg_02_stub_blueprint.png",
        "layout": "light_metric_rail",
        "accent": SAFETY_YELLOW,
        "en": {
            "pill": "90° STUB-UP CALCULATOR",
            "headline": "Zero Scrap Pipe\non 90° Stubs",
            "subtitle": 'Auto take-up & presets for 1/2", 3/4" & 1" EMT',
            "metrics": [
                ('7"', "Exact First Mark", '5" take-up auto-applied'),
                ("1-Tap", "EMT Size Presets", '1/2" • 3/4" • 1" ready'),
                ('1/16"', "Tape Precision", "Live 90° CAD guide"),
            ],
        },
        "es": {
            "pill": "SUBIDA DE 90° (STUB-UP)",
            "headline": "Cero Desperdicio\nen Curvas 90°",
            "subtitle": 'Recogida automática en 1/2", 3/4" y 1" EMT',
            "metrics": [
                ('7"', "Primera Marca", 'Recogida 5" automática'),
                ("1 Toque", "Preajustes EMT", '1/2" • 3/4" • 1" listos'),
                ('1/16"', "Precisión Cinta", "Guía CAD 90° en vivo"),
            ],
        },
    },
    {
        "filename": "03_saddle.png",
        "raw_name": "03_saddle.png",
        "bg_name": "bg_03_saddle_cad.png",
        "layout": "dark_cad_zoom",
        "callout_crop": (24, 588, 1056, 1136),  # Dual-view 3-Point Saddle CAD card
        "en": {
            "pill": "3-POINT & 4-POINT SADDLES",
            "headline": "See Every Mark\nBefore You Bend",
            "subtitle": "Dual-view CAD for center, sides & shrink",
            "callout_tag": "LIVE DUAL-VIEW CAD DIAGRAM",
        },
        "es": {
            "pill": "SILLAS DE 3 Y 4 PUNTOS",
            "headline": "Ve Cada Marca\nAntes de Doblar",
            "subtitle": "CAD doble con centro, lados y contracción",
            "callout_tag": "DIAGRAMA CAD DOBLE EN VIVO",
        },
    },
    {
        "filename": "04_conduit_fill.png",
        "raw_name": "04_conduit_fill.png",
        "bg_name": "bg_05_nec_panel.png",
        "layout": "light_metric_rail",
        "accent": GREEN_COMPLIANT,
        "en": {
            "pill": "NEC 2023 CHAPTER 9",
            "headline": "Instant NEC 2023\nConduit Fill",
            "subtitle": "EMT, IMC, Rigid & PVC • 40% fill rule check",
            "metrics": [
                ("16", "Max THHN Wires", '12 AWG in 3/4" EMT'),
                ("40%", "NEC Fill Limit", "Ch. 9 Tables 1, 4 & 5"),
                ("14–500", "Full Wire Range", "EMT • IMC • Rigid • PVC"),
            ],
        },
        "es": {
            "pill": "NEC 2023 CAPÍTULO 9",
            "headline": "Llenado NEC 2023\nal Instante",
            "subtitle": "EMT, IMC, Rigid y PVC • regla del 40%",
            "metrics": [
                ("16", "Máx. Cables THHN", '12 AWG en 3/4" EMT'),
                ("40%", "Límite NEC 2023", "Cap. 9 Tablas 1, 4 y 5"),
                ("14–500", "Calibres AWG", "EMT • IMC • Rigid • PVC"),
            ],
        },
    },
    {
        "filename": "05_history_calibration.png",
        "raw_name": "05_bender_expanded.png",
        "bg_name": "bg_04_keypad_workbench.png",
        "layout": "warm_workbench_left",
        "en": {
            "pill": "ONE-HANDED FIELD UX",
            "headline": 'One-Handed\n1/16" Keypad',
            "subtitle": "No decimal math • switch bender in 1 tap",
            "chips": ['1/16" Fractions', "Ideal • Klein", "Greenlee Shoes"],
        },
        "es": {
            "pill": "UX ÁGIL EN OBRA",
            "headline": 'Teclado 1/16"\nCon Una Mano',
            "subtitle": "Sin decimales • cambia doblador al toque",
            "chips": ['Fracciones 1/16"', "Ideal • Klein", "Zapatas Greenlee"],
        },
    },
    {
        "filename": "06_offline_field.png",
        "raw_name": "06_offline_field.png",
        "bg_name": "bg_06_electrician_basement.png",
        "layout": "hero_person_left",
        "en-US": {
            "pill": "100% OFFLINE • ZERO ADS",
            "headline": "Works in Basements.\n100% Offline.",
            "subtitle": "High-contrast dark mode & custom bend tabs",
            "chips": ["Dark & Light UI", "Custom Tab Order", "No Sign-In"],
        },
        "en-CA": {
            "pill": "100% OFFLINE • ZERO ADS",
            "headline": "Works in Basements.\n100% Offline.",
            "subtitle": 'Dark mode • Custom tabs • mm & 1/16"',
            "chips": ["Dark & Light UI", "Custom Tab Order", "No Sign-In"],
        },
        "es": {
            "pill": "100% OFFLINE • SIN ANUNCIOS",
            "headline": "Listo Sin Señal.\n100% Offline.",
            "subtitle": "Modo oscuro de alto contraste y pestañas a tu gusto",
            "chips": ["Claro y Oscuro", "Ordena Pestañas", "Sin Cuentas"],
        },
    },
]

LOCALES = ["en-US", "en-CA", "es-US", "es-419"]

FEATURE_GRAPHICS = {
    "en-US": (
        "ALL-NEW v2.0 UI",
        "BEND RIGHT.\nFIRST TRY.",
        'Live CAD • 1/16" Keypad • 100% Offline',
    ),
    "en-CA": (
        "ALL-NEW v2.0 UI",
        "BEND RIGHT.\nFIRST TRY.",
        'Live CAD • mm & 1/16" • 100% Offline',
    ),
    "es-US": (
        "NUEVA UI v2.0",
        "DOBLA EXACTO.\nA LA PRIMERA.",
        'CAD en Vivo • Teclado 1/16" • Offline',
    ),
    "es-419": (
        "NUEVA UI v2.0",
        "DOBLA EXACTO.\nA LA PRIMERA.",
        'CAD en Vivo • 1/16" y mm • Offline',
    ),
}


def get_font(size: int, weight: str = "bold") -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Load crisp Helvetica Neue / Avenir Next / Arial system fonts with full Spanish glyph support."""
    candidates: list[tuple[str, int]] = []
    if weight == "heavy":
        candidates = [
            ("/System/Library/Fonts/HelveticaNeue.ttc", 1),
            ("/System/Library/Fonts/Avenir Next.ttc", 7),
            ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
        ]
    elif weight == "bold":
        candidates = [
            ("/System/Library/Fonts/HelveticaNeue.ttc", 1),
            ("/System/Library/Fonts/Avenir Next.ttc", 0),
            ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
        ]
    elif weight == "medium":
        candidates = [
            ("/System/Library/Fonts/HelveticaNeue.ttc", 10),
            ("/System/Library/Fonts/Avenir Next.ttc", 5),
            ("/System/Library/Fonts/Supplemental/Arial.ttf", 0),
        ]
    else:
        candidates = [
            ("/System/Library/Fonts/HelveticaNeue.ttc", 0),
            ("/System/Library/Fonts/Supplemental/Arial.ttf", 0),
        ]
    for path_str, index in candidates:
        if Path(path_str).is_file():
            try:
                return ImageFont.truetype(path_str, size, index=index)
            except Exception:
                continue
    return ImageFont.load_default()


def add_rounded_corners(img: Image.Image, radius: int) -> tuple[Image.Image, Image.Image]:
    mask = Image.new("L", img.size, 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle([(0, 0), (img.size[0] - 1, img.size[1] - 1)], radius=radius, fill=255)
    rounded = Image.new("RGBA", img.size)
    rounded.paste(img.convert("RGBA"), (0, 0), mask=mask)
    return rounded, mask


def apply_top_scrim(canvas: Image.Image, height: int, rgb: tuple[int, int, int], max_alpha: int) -> None:
    """Apply a smooth vertical gradient scrim at top so headlines always maintain high contrast."""
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for y in range(height):
        t = y / max(1, height - 1)
        alpha = int(round(max_alpha * ((1.0 - t) ** 1.65)))
        if alpha > 0:
            od.line([(0, y), (canvas.width, y)], fill=(rgb[0], rgb[1], rgb[2], alpha))
    composited = Image.alpha_composite(canvas.convert("RGBA"), overlay)
    canvas.paste(composited.convert("RGB"))


def draw_pill(
    canvas: Image.Image,
    text: str,
    x: int,
    y: int,
    bg_hex: str,
    fg_hex: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    center_in_width: int | None = None,
    pad_x: int = 24,
    pad_y: int = 10,
) -> tuple[int, int]:
    draw = ImageDraw.Draw(canvas)
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    pw, ph = tw + pad_x * 2, th + pad_y * 2
    px = (center_in_width - pw) // 2 if center_in_width is not None else x
    draw.rounded_rectangle([(px, y), (px + pw, y + ph)], radius=ph // 2, fill=bg_hex)
    draw.text((px + pad_x - bbox[0], y + pad_y - bbox[1]), text, font=font, fill=fg_hex)
    return px + pw, y + ph


def draw_text_block(
    canvas: Image.Image,
    text: str,
    x: int,
    y: int,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    fill: str,
    align: str = "left",
    canvas_width: int = SCREENSHOT_WIDTH,
    line_gap: int = 12,
    shadow: bool = False,
    max_width: int | None = None,
) -> int:
    draw = ImageDraw.Draw(canvas)
    cursor = y
    for line in text.splitlines():
        bbox = draw.textbbox((0, 0), line, font=font)
        w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
        if max_width is not None:
            assert w <= max_width, f"Text line overflows max_width ({w} > {max_width}): {line}"
        tx = (canvas_width - w) // 2 - bbox[0] if align == "center" else x - bbox[0]
        ty = cursor - bbox[1]
        if shadow:
            draw.text((tx + 2, ty + 4), line, font=font, fill="#040D17")
        draw.text((tx, ty), line, font=font, fill=fill)
        cursor += h + line_gap
    return cursor


def paste_phone_frame(
    canvas: Image.Image,
    raw_path: Path,
    screen_w: int,
    frame_x: int,
    frame_y: int,
    light_backdrop: bool = False,
) -> tuple[int, int, int, int]:
    """Composite crisp 100% lossless real app screenshot inside an industrial Android bezel with soft shadow."""
    if not raw_path.is_file():
        raise FileNotFoundError(f"Missing raw screenshot: {raw_path}")
    with Image.open(raw_path) as ss_img:
        aspect = ss_img.height / ss_img.width
        screen_h = int(round(screen_w * aspect))
        ss_resized = ss_img.convert("RGB").resize((screen_w, screen_h), Image.Resampling.LANCZOS)

    bezel = 12
    frame_w = screen_w + bezel * 2
    frame_h = screen_h + bezel * 2
    radius_outer = 44
    radius_inner = 34

    # Soft multi-layer drop shadow
    pad = 54
    shadow_layer = Image.new("RGBA", (frame_w + pad * 2, frame_h + pad * 2), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    shadow_alpha = 88 if light_backdrop else 155
    sd.rounded_rectangle(
        [(pad, pad + 18), (pad + frame_w, pad + frame_h + 18)],
        radius=radius_outer,
        fill=(6, 18, 32, shadow_alpha),
    )
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(26))

    # Crisp device bezel body
    bd = ImageDraw.Draw(shadow_layer)
    outline_col = "#CBD5E1" if light_backdrop else "#3B5E80"
    bd.rounded_rectangle(
        [(pad, pad), (pad + frame_w, pad + frame_h)],
        radius=radius_outer,
        fill=NAVY_FRAME,
        outline=outline_col,
        width=3,
    )

    rounded_ss, ss_mask = add_rounded_corners(ss_resized, radius=radius_inner)
    shadow_layer.paste(rounded_ss, (pad + bezel, pad + bezel), mask=ss_mask)

    base = canvas.convert("RGBA")
    base.alpha_composite(shadow_layer, (frame_x - pad, frame_y - pad))
    canvas.paste(base.convert("RGB"))
    return (frame_x, frame_y, frame_x + frame_w, frame_y + frame_h)


def paste_zoom_callout(
    canvas: Image.Image,
    raw_path: Path,
    crop_box: tuple[int, int, int, int],
    target_w: int,
    dest_x: int,
    dest_y: int,
    accent_hex: str = SAFETY_YELLOW,
    tag_text: str | None = None,
) -> None:
    """Slice a sharp real UI card directly from the 1080px screenshot and float it with accent rim & drop shadow."""
    with Image.open(raw_path) as ss_img:
        crop = ss_img.crop(crop_box).convert("RGB")
    target_h = int(round(target_w * crop.height / crop.width))
    resized = crop.resize((target_w, target_h), Image.Resampling.LANCZOS)
    rounded, mask = add_rounded_corners(resized, radius=26)

    border = 4
    pad = 44
    box_w = target_w + border * 2
    box_h = target_h + border * 2
    layer = Image.new("RGBA", (box_w + pad * 2, box_h + pad * 2), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.rounded_rectangle(
        [(pad, pad + 14), (pad + box_w, pad + box_h + 14)],
        radius=30,
        fill=(4, 14, 26, 145),
    )
    layer = layer.filter(ImageFilter.GaussianBlur(20))
    ld2 = ImageDraw.Draw(layer)
    ld2.rounded_rectangle(
        [(pad, pad), (pad + box_w, pad + box_h)],
        radius=30,
        fill=accent_hex,
    )
    layer.paste(rounded, (pad + border, pad + border), mask=mask)

    base = canvas.convert("RGBA")
    base.alpha_composite(layer, (dest_x - pad, dest_y - pad))
    canvas.paste(base.convert("RGB"))

    if tag_text:
        tag_font = get_font(19, weight="bold")
        fg = NAVY_BG if accent_hex == SAFETY_YELLOW else TEXT_WHITE
        draw_pill(canvas, tag_text, dest_x + 14, dest_y - 24, accent_hex, fg, tag_font, pad_x=18, pad_y=7)


def paste_glass_chips(
    canvas: Image.Image,
    chips: list[str],
    x: int,
    start_y: int,
    chip_w: int,
    gap: int = 22,
) -> None:
    """Render sleek semi-transparent dark navy benefit cards with safety-yellow accent bars."""
    font = get_font(25, weight="bold")
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    y = start_y
    chip_h = 84
    for label in chips:
        od.rounded_rectangle(
            [(x, y), (x + chip_w, y + chip_h)],
            radius=18,
            fill=(10, 28, 48, 224),
            outline=(70, 114, 156, 210),
            width=2,
        )
        od.rounded_rectangle(
            [(x + 14, y + 18), (x + 22, y + chip_h - 18)],
            radius=4,
            fill=(244, 195, 23, 255),
        )
        bbox = od.textbbox((0, 0), label, font=font)
        th = bbox[3] - bbox[1]
        tx = x + 38 - bbox[0]
        ty = y + (chip_h - th) // 2 - bbox[1]
        od.text((tx, ty), label, font=font, fill=(255, 255, 255, 255))
        y += chip_h + gap
    composited = Image.alpha_composite(canvas.convert("RGBA"), overlay)
    canvas.paste(composited.convert("RGB"))


def paste_metric_cards_rail(
    canvas: Image.Image,
    metrics: list[tuple[str, str, str]],
    x: int,
    start_y: int,
    card_w: int,
    accent_hex: str,
    gap: int = 28,
) -> None:
    """Render bold editorial metric callout cards beside the phone with zero UI overlap."""
    big_font = get_font(56, weight="heavy")
    title_font = get_font(26, weight="bold")
    sub_font = get_font(20, weight="medium")
    card_h = 204
    accent_rgb = (244, 195, 23) if accent_hex == SAFETY_YELLOW else (22, 163, 74)

    base = canvas.convert("RGBA")
    y = start_y
    for idx, (value, title, sub) in enumerate(metrics):
        pad = 28
        layer = Image.new("RGBA", (card_w + pad * 2, card_h + pad * 2), (0, 0, 0, 0))
        sd = ImageDraw.Draw(layer)
        sd.rounded_rectangle(
            [(pad, pad + 10), (pad + card_w, pad + card_h + 10)],
            radius=24,
            fill=(15, 43, 70, 56),
        )
        layer = layer.filter(ImageFilter.GaussianBlur(14))
        cd = ImageDraw.Draw(layer)

        # Card 0 is high-contrast deep navy Hero card; Cards 1-2 are crisp white editorial cards
        if idx == 0:
            cd.rounded_rectangle(
                [(pad, pad), (pad + card_w, pad + card_h)],
                radius=24,
                fill=(15, 43, 70, 248),
                outline=(*accent_rgb, 255),
                width=3,
            )
            val_col = accent_hex if accent_hex == SAFETY_YELLOW else "#4ADE80"
            title_col = TEXT_WHITE
            sub_col = "#BED0DF"
        else:
            cd.rounded_rectangle(
                [(pad, pad), (pad + card_w, pad + card_h)],
                radius=24,
                fill=(255, 255, 255, 246),
                outline=(203, 213, 225, 255),
                width=2,
            )
            cd.rounded_rectangle(
                [(pad + 18, pad + 26), (pad + 26, pad + card_h - 26)],
                radius=4,
                fill=(*accent_rgb, 255),
            )
            val_col = TEXT_NAVY
            title_col = TEXT_NAVY
            sub_col = TEXT_MUTED_LIGHT

        tx_left = pad + (24 if idx == 0 else 42)
        vb = cd.textbbox((0, 0), value, font=big_font)
        cd.text((tx_left - vb[0], pad + 24 - vb[1]), value, font=big_font, fill=val_col)

        tb = cd.textbbox((0, 0), title, font=title_font)
        cd.text((tx_left - tb[0], pad + 104 - tb[1]), title, font=title_font, fill=title_col)

        sb = cd.textbbox((0, 0), sub, font=sub_font)
        cd.text((tx_left - sb[0], pad + 146 - sb[1]), sub, font=sub_font, fill=sub_col)

        base.alpha_composite(layer, (x - pad, y - pad))
        y += card_h + gap

    canvas.paste(base.convert("RGB"))


def load_bg(bg_name: str, size: tuple[int, int]) -> Image.Image:
    bg_path = BG_ASSETS_DIR / bg_name
    if not bg_path.is_file():
        raise FileNotFoundError(f"Missing ChatGPT background: {bg_path}")
    with Image.open(bg_path) as img:
        return ImageOps.fit(img.convert("RGB"), size, method=Image.Resampling.LANCZOS)


def compose_screenshot(item: dict, copy: dict, raw_path: Path, output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    canvas = load_bg(item["bg_name"], (SCREENSHOT_WIDTH, SCREENSHOT_HEIGHT))
    layout = item["layout"]

    pill_font = get_font(21, weight="bold")
    sub_font = get_font(28, weight="medium")

    if layout == "hero_person_left":
        # Dark top scrim only — never dim the electrician's face in right-middle area
        apply_top_scrim(canvas, height=450, rgb=(9, 24, 42), max_alpha=210)
        draw = ImageDraw.Draw(canvas)
        draw.rectangle([(0, 0), (SCREENSHOT_WIDTH, 10)], fill=SAFETY_YELLOW)

        _, pill_bottom = draw_pill(canvas, copy["pill"], 56, 52, SAFETY_YELLOW, NAVY_BG, pill_font)
        head_font = get_font(74, weight="heavy")
        y_after = draw_text_block(
            canvas,
            copy["headline"],
            56,
            pill_bottom + 24,
            head_font,
            TEXT_WHITE,
            align="left",
            line_gap=10,
            shadow=True,
            max_width=968,
        )
        draw_text_block(
            canvas,
            copy["subtitle"],
            56,
            y_after + 6,
            sub_font,
            TEXT_MUTED_DARK,
            align="left",
            shadow=True,
            max_width=940,
        )
        # Phone anchored lower-left so the electrician's face & directional gaze on upper-right stay 100% unobstructed
        paste_phone_frame(canvas, raw_path, screen_w=566, frame_x=44, frame_y=684, light_backdrop=False)
        paste_glass_chips(canvas, copy["chips"], x=666, start_y=1285, chip_w=370, gap=24)

    elif layout == "light_metric_rail":
        # Bright architectural light-theme slide with zero-overlap editorial metric rail on left
        apply_top_scrim(canvas, height=460, rgb=(246, 250, 253), max_alpha=220)
        draw = ImageDraw.Draw(canvas)
        draw.rectangle([(0, 0), (SCREENSHOT_WIDTH, 10)], fill=NAVY_BG)

        accent = item["accent"]
        pill_bg = GREEN_COMPLIANT if accent == GREEN_COMPLIANT else NAVY_BG
        _, pill_bottom = draw_pill(
            canvas, copy["pill"], 0, 52, pill_bg, TEXT_WHITE, pill_font, center_in_width=SCREENSHOT_WIDTH
        )
        head_font = get_font(66, weight="heavy")
        y_after = draw_text_block(
            canvas,
            copy["headline"],
            0,
            pill_bottom + 22,
            head_font,
            TEXT_NAVY,
            align="center",
            line_gap=10,
            max_width=980,
        )
        draw_text_block(
            canvas,
            copy["subtitle"],
            0,
            y_after + 6,
            sub_font,
            TEXT_MUTED_LIGHT,
            align="center",
            max_width=960,
        )
        # Phone offset cleanly right (x=408..1040); left rail (x=38..374) holds 3 crisp metric cards with ZERO overlap
        paste_phone_frame(canvas, raw_path, screen_w=608, frame_x=408, frame_y=456, light_backdrop=True)
        paste_metric_cards_rail(
            canvas,
            metrics=copy["metrics"],
            x=38,
            start_y=520,
            card_w=336,
            accent_hex=accent,
            gap=28,
        )

    elif layout == "dark_cad_zoom":
        apply_top_scrim(canvas, height=440, rgb=(8, 22, 38), max_alpha=185)
        draw = ImageDraw.Draw(canvas)
        draw.rectangle([(0, 0), (SCREENSHOT_WIDTH, 10)], fill=SAFETY_YELLOW)

        _, pill_bottom = draw_pill(
            canvas, copy["pill"], 0, 52, SAFETY_YELLOW, NAVY_BG, pill_font, center_in_width=SCREENSHOT_WIDTH
        )
        head_font = get_font(66, weight="heavy")
        y_after = draw_text_block(
            canvas,
            copy["headline"],
            0,
            pill_bottom + 22,
            head_font,
            TEXT_WHITE,
            align="center",
            line_gap=10,
            shadow=True,
            max_width=980,
        )
        draw_text_block(
            canvas,
            copy["subtitle"],
            0,
            y_after + 6,
            sub_font,
            TEXT_MUTED_DARK,
            align="center",
            shadow=True,
            max_width=960,
        )
        # Centered phone with wide zoomed dual-view CAD diagram cleanly clearing the top dark result card
        paste_phone_frame(canvas, raw_path, screen_w=646, frame_x=205, frame_y=444, light_backdrop=False)
        paste_zoom_callout(
            canvas,
            raw_path,
            crop_box=item["callout_crop"],
            target_w=940,
            dest_x=70,
            dest_y=830,
            accent_hex=SAFETY_YELLOW,
            tag_text=copy.get("callout_tag"),
        )

    elif layout == "warm_workbench_left":
        apply_top_scrim(canvas, height=430, rgb=(10, 24, 38), max_alpha=200)
        draw = ImageDraw.Draw(canvas)
        draw.rectangle([(0, 0), (SCREENSHOT_WIDTH, 10)], fill=SAFETY_YELLOW)

        _, pill_bottom = draw_pill(canvas, copy["pill"], 56, 52, SAFETY_YELLOW, NAVY_BG, pill_font)
        head_font = get_font(68, weight="heavy")
        y_after = draw_text_block(
            canvas,
            copy["headline"],
            56,
            pill_bottom + 22,
            head_font,
            TEXT_WHITE,
            align="left",
            line_gap=10,
            shadow=True,
            max_width=968,
        )
        draw_text_block(
            canvas,
            copy["subtitle"],
            56,
            y_after + 6,
            sub_font,
            TEXT_MUTED_DARK,
            align="left",
            shadow=True,
            max_width=940,
        )
        # Phone anchored left so the warm blurred bender shoe + yellow tape measure shine on the right
        paste_phone_frame(canvas, raw_path, screen_w=594, frame_x=44, frame_y=462, light_backdrop=False)
        paste_glass_chips(canvas, copy["chips"], x=686, start_y=486, chip_w=352, gap=22)

    else:
        raise ValueError(f"Unknown layout: {layout}")

    final_img = canvas.convert("RGB")
    assert final_img.size == (SCREENSHOT_WIDTH, SCREENSHOT_HEIGHT)
    assert final_img.mode == "RGB"
    final_img.save(output_path, "PNG", optimize=True)
    print(f"[OK] Generated ({layout}): {output_path.relative_to(BASE_DIR)} ({final_img.size}, {final_img.mode})")


def compose_feature_graphic(
    output_path: Path,
    pill_text: str,
    headline: str,
    subtitle: str,
    icon_path: Path,
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    canvas = load_bg("bg_feature_graphic.png", (FEATURE_WIDTH, FEATURE_HEIGHT))

    # Subtle left-side scrim to guarantee ultra-sharp typography while leaving right-half electrician untouched
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for x in range(590):
        t = x / 589.0
        alpha = int(round(130 * ((1.0 - t) ** 1.4)))
        if alpha > 0:
            od.line([(x, 0), (x, FEATURE_HEIGHT)], fill=(8, 22, 38, alpha))
    canvas.paste(Image.alpha_composite(canvas.convert("RGBA"), overlay).convert("RGB"))

    draw = ImageDraw.Draw(canvas)
    draw.rectangle([(0, 0), (FEATURE_WIDTH, 8)], fill=SAFETY_YELLOW)

    # Compact rounded app icon + brand tag on upper-left
    if not icon_path.is_file():
        raise FileNotFoundError(f"Missing app icon: {icon_path}")
    icon_size = 76
    with Image.open(icon_path) as icon_img:
        icon_resized = icon_img.convert("RGB").resize((icon_size, icon_size), Image.Resampling.LANCZOS)
        rounded_icon, icon_mask = add_rounded_corners(icon_resized, radius=18)
    x_left = 46
    y_top = 56
    draw.rounded_rectangle(
        [(x_left - 2, y_top - 2), (x_left + icon_size + 2, y_top + icon_size + 2)],
        radius=20,
        outline=NAVY_BORDER,
        width=2,
    )
    canvas.paste(rounded_icon, (x_left, y_top), mask=icon_mask)

    pill_font = get_font(17, weight="bold")
    brand_font = get_font(22, weight="bold")
    draw_pill(canvas, pill_text, x_left + icon_size + 18, y_top + 4, SAFETY_YELLOW, NAVY_BG, pill_font, pad_x=14, pad_y=6)
    draw_text_block(
        canvas,
        "Conduit Bend Calc",
        x_left + icon_size + 18,
        y_top + 46,
        brand_font,
        TEXT_MUTED_DARK,
        align="left",
        max_width=400,
    )

    head_font = get_font(56, weight="heavy")
    sub_font = get_font(22, weight="medium")
    max_left_w = 498  # Hard fence keeping text cleanly left of x=544 (electrician stays 100% untouched)

    y_after = draw_text_block(
        canvas,
        headline,
        x_left,
        172,
        head_font,
        TEXT_WHITE,
        align="left",
        line_gap=10,
        shadow=True,
        max_width=max_left_w,
    )
    draw_text_block(
        canvas,
        subtitle,
        x_left,
        y_after + 14,
        sub_font,
        TEXT_MUTED_DARK,
        align="left",
        shadow=True,
        max_width=max_left_w,
    )

    final_img = canvas.convert("RGB")
    assert final_img.size == (FEATURE_WIDTH, FEATURE_HEIGHT)
    assert final_img.mode == "RGB"
    final_img.save(output_path, "PNG", optimize=True)
    print(f"[OK] Generated Feature Graphic: {output_path.relative_to(BASE_DIR)} ({final_img.size}, {final_img.mode})")


def compose_store_icon(icon_path: Path, output_path: Path) -> None:
    if not icon_path.is_file():
        raise FileNotFoundError(f"Missing app icon: {icon_path}")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(icon_path) as img:
        resized = img.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)
        assert resized.size == (512, 512)
        assert resized.mode == "RGB"
        resized.save(output_path, "PNG", optimize=True)
    size_bytes = output_path.stat().st_size
    assert size_bytes <= 1024 * 1024, f"Store icon exceeds 1 MB: {size_bytes}"
    print(f"[OK] Generated Store Icon: {output_path.relative_to(BASE_DIR)} (512x512, RGB, {size_bytes}B)")


def write_metadata_text() -> None:
    for locale, data in LISTINGS.items():
        loc_dir = METADATA_DIR / locale
        loc_dir.mkdir(parents=True, exist_ok=True)

        title = data["title"]
        short_desc = data["shortDescription"]
        full_desc = data["fullDescription"]

        assert len(title) <= 30, f"{locale} title exceeds 30 chars: {len(title)}"
        assert len(short_desc) <= 80, f"{locale} short desc exceeds 80 chars: {len(short_desc)}"
        assert len(full_desc) <= 4000, f"{locale} full desc exceeds 4000 chars: {len(full_desc)}"

        if locale.startswith("es-"):
            combined = f"{title}\n{short_desc}\n{full_desc}".lower()
            assert "tubería" not in combined and "tuberia" not in combined, (
                f"{locale} metadata contains forbidden term 'tubería'/'tuberia'"
            )

        (loc_dir / "title.txt").write_text(title, encoding="utf-8")
        (loc_dir / "short_description.txt").write_text(short_desc, encoding="utf-8")
        (loc_dir / "full_description.txt").write_text(full_desc, encoding="utf-8")

        print(
            f"[OK] Metadata text written for {locale} "
            f"(Title: {len(title)}/30, Short: {len(short_desc)}/80, Full: {len(full_desc)}/4000)"
        )


def check_no_unexpected_screenshots(screenshots_dir: Path, expected_names: set[str]) -> None:
    if not screenshots_dir.is_dir():
        return
    unexpected = [
        p.name for p in screenshots_dir.glob("*.png")
        if not p.name.startswith("._") and p.name not in expected_names
    ]
    assert not unexpected, f"Unexpected screenshots in {screenshots_dir}: {unexpected}"


def main() -> None:
    print("=== Step 1: Writing Fastlane Metadata Texts ===")
    write_metadata_text()

    icon_path = BASE_DIR / "assets" / "icon.png"
    expected_filenames = {item["filename"] for item in STORYBOARD}

    for locale in LOCALES:
        print(f"\n=== Step 2: Generating Editorial ASO Screenshots for {locale} ===")
        lang_key = "en" if locale.startswith("en-") else "es"
        raw_locale = "en-US" if locale.startswith("en-") else "es-US"
        screenshots_dir = METADATA_DIR / locale / "images" / "phoneScreenshots"
        check_no_unexpected_screenshots(screenshots_dir, expected_filenames)

        hashes: dict[str, str] = {}
        for item in STORYBOARD:
            out_file = screenshots_dir / item["filename"]
            raw_img = RAW_ASSETS_DIR / raw_locale / item["raw_name"]
            copy = item.get(locale) or item[lang_key]
            compose_screenshot(item=item, copy=copy, raw_path=raw_img, output_path=out_file)
            digest = hashlib.sha256(out_file.read_bytes()).hexdigest()
            assert digest not in hashes, f"Duplicate screenshot detected in {locale}: {item['filename']} == {hashes[digest]}"
            hashes[digest] = item["filename"]

        actual_files = sorted(
            p.name for p in screenshots_dir.glob("*.png") if not p.name.startswith("._")
        )
        assert len(actual_files) == 6, f"Expected 6 screenshots in {locale}, found {len(actual_files)}: {actual_files}"

        print(f"\n=== Step 3: Generating Feature Graphic & 512px Store Icon for {locale} ===")
        feature_out = METADATA_DIR / locale / "images" / "featureGraphic.png"
        f_pill, f_head, f_sub = FEATURE_GRAPHICS[locale]
        compose_feature_graphic(feature_out, f_pill, f_head, f_sub, icon_path)

        store_icon_out = METADATA_DIR / locale / "images" / "icon.png"
        compose_store_icon(icon_path, store_icon_out)

    print("\n[SUCCESS] All Google Play Editorial ASO Assets Generated & Validated!")


if __name__ == "__main__":
    main()
