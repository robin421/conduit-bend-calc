#!/usr/bin/env python3
"""
生成 Conduit Bend Calc v2.1 精修品牌应用图标（方案 1：CAD 精密双壁导管 + 30° 量角弧）：
- 严格延续 brandPalette (#0F2B46 深海蓝 + #F4C317 安全黄)；
- 完整版（assets/icon.png, favicon.png, ic_launcher*.webp）带深海蓝径向微光与工程网格；
- 自适应前景版（assets/adaptive-icon.png, splash-icon.png, ic_launcher_foreground.webp）
  为纯透明底且主体严格收束在中心 60% 安全圆内，适配 Android 圆形/方圆形蒙版不裁切。

依赖本机 rsvg-convert (librsvg) 与 magick (ImageMagick + libwebp)。
"""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets"
RES_DIR = ROOT / "android" / "app" / "src" / "main" / "res"

# 核心主体图形（坐标系 0..1024，视觉主体居中在 x=[216, 808], y=[292, 740]）
# 使用 stroke-linecap="butt" + 精确匹配 124px 管径的圆柱端面，彻底消除圆头假感；
# 30° 蓝图基准线与量角圆弧清晰舒展在斜管右下方开阔三角区，绝不被管体遮挡。
CONDUIT_ARTWORK = """
    <defs>
      <linearGradient id="pipeGrad" x1="16%" y1="18%" x2="84%" y2="82%">
        <stop offset="0%" stop-color="#FFE67D"/>
        <stop offset="46%" stop-color="#F4C317"/>
        <stop offset="100%" stop-color="#C99200"/>
      </linearGradient>
      <linearGradient id="pipeRidge" x1="18%" y1="20%" x2="82%" y2="78%">
        <stop offset="0%" stop-color="#FFFBE0" stop-opacity="0.95"/>
        <stop offset="65%" stop-color="#FFE990" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="#F4C317" stop-opacity="0.06"/>
      </linearGradient>
      <linearGradient id="pipeRim" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#FFF2B2"/>
        <stop offset="50%" stop-color="#F4C317"/>
        <stop offset="100%" stop-color="#9A6D00"/>
      </linearGradient>
      <linearGradient id="boreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#061422"/>
        <stop offset="100%" stop-color="#173D63"/>
      </linearGradient>
      <filter id="pipeShadow" x="-18%" y="-18%" width="136%" height="142%">
        <feDropShadow dx="0" dy="22" stdDeviation="18" flood-color="#030B14" flood-opacity="0.52"/>
      </filter>
    </defs>

    <!-- 蓝图 30° 量角参考线与清晰无遮挡角度弧（位于斜管右下开阔三角区） -->
    <g>
      <line x1="468" y1="676" x2="778" y2="676"
        stroke="#8AC4FA" stroke-opacity="0.62" stroke-width="10"
        stroke-dasharray="22 18" stroke-linecap="round"/>
      <!-- 角度圆弧：以弯折交点(408, 676)为圆心，半径 256，从水平线向上扫至斜管下缘 -->
      <path d="M 664 676 A 256 256 0 0 0 582 486"
        fill="none" stroke="#9FD2FF" stroke-opacity="0.92" stroke-width="13" stroke-linecap="round"/>
      <!-- 圆弧两端工程短刻线 -->
      <circle cx="664" cy="676" r="10" fill="#9FD2FF"/>
      <circle cx="582" cy="486" r="10" fill="#9FD2FF"/>
      <!-- 顶部弯点高度参考虚线（左上角轻平衡呼应） -->
      <line x1="252" y1="356" x2="544" y2="356"
        stroke="#8AC4FA" stroke-opacity="0.34" stroke-width="8"
        stroke-dasharray="18 16" stroke-linecap="round"/>
    </g>

    <!-- 金属双壁立体弯管主体 -->
    <g filter="url(#pipeShadow)">
      <!-- 底部暗金立体厚度（与端面底影严格同偏移 +9px，零错位尖角） -->
      <path d="M 232 676 L 368 676 Q 422 676 452 632 L 574 404 Q 604 356 658 356 L 792 356"
        fill="none" stroke="#966A00" stroke-width="124"
        stroke-linecap="butt" stroke-linejoin="round" transform="translate(0, 9)"/>
      <!-- 主安全黄金属导管 -->
      <path d="M 232 676 L 368 676 Q 422 676 452 632 L 574 404 Q 604 356 658 356 L 792 356"
        fill="none" stroke="url(#pipeGrad)" stroke-width="124"
        stroke-linecap="butt" stroke-linejoin="round"/>
      <!-- 顶部镜面高光棱线 -->
      <path d="M 244 646 L 362 646 Q 408 646 436 606 L 556 382 Q 590 326 652 326 L 784 326"
        fill="none" stroke="url(#pipeRidge)" stroke-width="18"
        stroke-linecap="round" stroke-linejoin="round"/>

      <!-- 左端真实圆柱切面管口（严格贴合 124px 管壁外径：ry=62，底影同偏 +9） -->
      <ellipse cx="232" cy="685" rx="30" ry="62" fill="#966A00"/>
      <ellipse cx="232" cy="676" rx="30" ry="62" fill="url(#pipeRim)"/>
      <ellipse cx="232" cy="676" rx="18" ry="43" fill="url(#boreGrad)"/>

      <!-- 右端真实圆柱切面管口（严格贴合 124px 管壁外径：ry=62，底影同偏 +9） -->
      <ellipse cx="792" cy="365" rx="30" ry="62" fill="#966A00"/>
      <ellipse cx="792" cy="356" rx="30" ry="62" fill="url(#pipeRim)"/>
      <ellipse cx="792" cy="356" rx="18" ry="43" fill="url(#boreGrad)"/>
    </g>

    <!-- 弯管双记号刻环（模拟电工笔在 M1 / M2 画的精准环线标记，不显生硬） -->
    <g stroke="#0F2B46" stroke-opacity="0.78" stroke-width="10" stroke-linecap="round">
      <line x1="398" y1="628" x2="424" y2="720"/>
      <line x1="600" y1="312" x2="626" y2="404"/>
    </g>
    <g stroke="#FFFFFF" stroke-opacity="0.9" stroke-width="4" stroke-linecap="round">
      <line x1="398" y1="628" x2="424" y2="720"/>
      <line x1="600" y1="312" x2="626" y2="404"/>
    </g>
"""


def build_full_svg(include_grid: bool = True, scale: float = 1.08) -> str:
    grid_block = ""
    if include_grid:
        lines = []
        for pos in (160, 288, 416, 512, 608, 736, 864):
            opacity = "0.11" if pos == 512 else "0.065"
            lines.append(
                f'<line x1="{pos}" y1="0" x2="{pos}" y2="1024" stroke="#80B8ED" stroke-opacity="{opacity}" stroke-width="3"/>'
            )
            lines.append(
                f'<line x1="0" y1="{pos}" x2="1024" y2="{pos}" stroke="#80B8ED" stroke-opacity="{opacity}" stroke-width="3"/>'
            )
        grid_block = f"""
    <!-- 微妙 CAD 工程蓝图底格 -->
    <g>{''.join(lines)}</g>
    <!-- 四角精密定位微框 -->
    <g stroke="#8BC3F7" stroke-opacity="0.22" stroke-width="5" stroke-linecap="round" fill="none">
      <polyline points="86,136 86,86 136,86"/>
      <polyline points="888,86 938,86 938,136"/>
      <polyline points="86,888 86,938 136,938"/>
      <polyline points="888,938 938,938 938,888"/>
    </g>"""

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <radialGradient id="navyBg" cx="42%" cy="32%" r="76%">
      <stop offset="0%" stop-color="#1A456F"/>
      <stop offset="58%" stop-color="#0F2B46"/>
      <stop offset="100%" stop-color="#081A2C"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#navyBg)"/>
  {grid_block}
  <g transform="translate(512 512) scale({scale}) translate(-512 -512)">
    {CONDUIT_ARTWORK}
  </g>
</svg>
"""


def build_adaptive_foreground_svg(scale: float = 0.86) -> str:
    """纯透明背景前景层，主体严格落在中心 60% 安全圆内。"""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <g transform="translate(512 512) scale({scale}) translate(-512 -512)">
    {CONDUIT_ARTWORK}
  </g>
</svg>
"""


def run(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True)


def render_svg_to_png(svg_content: str, out_png: Path, size: int, tmp_dir: Path, name: str) -> None:
    svg_path = tmp_dir / f"{name}.svg"
    svg_path.write_text(svg_content, encoding="utf-8")
    run(["rsvg-convert", "-w", str(size), "-h", str(size), str(svg_path), "-o", str(out_png)])


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)

        full_1024 = tmp_dir / "full_1024.png"
        fg_1024 = tmp_dir / "fg_1024.png"
        favicon_128 = tmp_dir / "favicon_128.png"

        # 1. 高清矢量渲染
        render_svg_to_png(build_full_svg(include_grid=True, scale=1.08), full_1024, 1024, tmp_dir, "full")
        render_svg_to_png(build_adaptive_foreground_svg(scale=0.86), fg_1024, 1024, tmp_dir, "fg")
        render_svg_to_png(build_full_svg(include_grid=False, scale=1.18), favicon_128, 128, tmp_dir, "fav")

        # 2. 写入 Expo assets/
        # icon.png: 1024x1024 不透明 RGB PNG
        run(["magick", str(full_1024), "-background", "#0F2B46", "-alpha", "remove", "-alpha", "off", "PNG24:" + str(ASSETS_DIR / "icon.png")])
        # adaptive-icon.png & splash-icon.png: 1024x1024 透明底 RGBA PNG
        run(["magick", str(fg_1024), "PNG32:" + str(ASSETS_DIR / "adaptive-icon.png")])
        run(["magick", str(fg_1024), "PNG32:" + str(ASSETS_DIR / "splash-icon.png")])
        # favicon.png: 64x64 锐利 RGB PNG
        run(["magick", str(favicon_128), "-resize", "64x64", "-background", "#0F2B46", "-alpha", "remove", "-alpha", "off", "PNG24:" + str(ASSETS_DIR / "favicon.png")])

        # 3. 生成全套 Android 5 密度 mipmap（无损高画质 WebP）与冷启动 splashscreen_logo.png
        densities = {
            "mdpi": (48, 108, 288),
            "hdpi": (72, 162, 432),
            "xhdpi": (96, 216, 576),
            "xxhdpi": (144, 324, 864),
            "xxxhdpi": (192, 432, 1152),
        }

        for density, (launcher_px, fg_px, splash_px) in densities.items():
            out_dir = RES_DIR / f"mipmap-{density}"
            out_dir.mkdir(parents=True, exist_ok=True)

            # ic_launcher_foreground.webp（透明前景）
            fg_resized = tmp_dir / f"fg_{density}.png"
            render_svg_to_png(build_adaptive_foreground_svg(scale=0.86), fg_resized, fg_px, tmp_dir, f"fg_{density}")
            run(["magick", str(fg_resized), "-define", "webp:lossless=true", str(out_dir / "ic_launcher_foreground.webp")])

            # drawable-<density>/splashscreen_logo.png（Android 12+ 闪屏前景图，与安全圆居中规范对齐）
            splash_dir = RES_DIR / f"drawable-{density}"
            splash_dir.mkdir(parents=True, exist_ok=True)
            splash_png = tmp_dir / f"splash_{density}.png"
            render_svg_to_png(build_adaptive_foreground_svg(scale=0.86), splash_png, splash_px, tmp_dir, f"splash_{density}")
            run(["magick", str(splash_png), "PNG32:" + str(splash_dir / "splashscreen_logo.png")])

            # ic_launcher.webp（传统圆角矩形启动图标）
            sq_src = tmp_dir / f"sq_{density}.png"
            render_svg_to_png(build_full_svg(include_grid=launcher_px >= 96, scale=1.08), sq_src, launcher_px, tmp_dir, f"sq_{density}")
            radius = max(8, round(launcher_px * 0.2))
            run([
                "magick", str(sq_src),
                "(", "+clone", "-alpha", "extract",
                "-draw", f"fill black polygon 0,0 0,{radius} {radius},0 fill white circle {radius},{radius} {radius},0",
                "(", "+clone", "-flip", ")", "-compose", "Multiply", "-composite",
                "(", "+clone", "-flop", ")", "-compose", "Multiply", "-composite",
                ")", "-alpha", "off", "-compose", "CopyOpacity", "-composite",
                "-define", "webp:lossless=true",
                str(out_dir / "ic_launcher.webp"),
            ])

            # ic_launcher_round.webp（圆形蒙版传统启动图标）
            half = launcher_px / 2.0
            run([
                "magick", str(sq_src),
                "(", "+clone", "-alpha", "extract", "-threshold", "100%",
                "-fill", "white", "-draw", f"circle {half},{half} {half},0",
                ")", "-alpha", "off", "-compose", "CopyOpacity", "-composite",
                "-define", "webp:lossless=true",
                str(out_dir / "ic_launcher_round.webp"),
            ])

        print("Generated all v2.1 icons (assets + android mipmaps) successfully.")


if __name__ == "__main__":
    main()
