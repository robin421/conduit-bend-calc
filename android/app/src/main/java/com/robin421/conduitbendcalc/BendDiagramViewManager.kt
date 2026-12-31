package com.robin421.conduitbendcalc

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.view.View
import androidx.core.graphics.PathParser
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import org.json.JSONArray
import org.json.JSONObject

/** A single React view draws a whole diagram in logical (dp) coordinates. */
class BendDiagramViewManager : SimpleViewManager<BendDiagramCanvas>() {
  override fun getName() = "BendDiagramCanvas"

  override fun createViewInstance(context: ThemedReactContext) = BendDiagramCanvas(context)

  @ReactProp(name = "scene")
  fun setScene(view: BendDiagramCanvas, scene: String?) {
    view.setScene(scene)
  }
}

class BendDiagramCanvas(context: Context) : View(context) {
  private val density = resources.displayMetrics.density
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
  private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val regular = if (Build.VERSION.SDK_INT >= 28) {
    Typeface.create(Typeface.DEFAULT, 600, false)
  } else {
    Typeface.create("sans-serif-medium", Typeface.NORMAL)
  }
  private val bold = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
  private var previousScene: String? = null
  private var shapes: List<Shape> = emptyList()

  private class Shape(
    val kind: String,
    val bounds: RectF = RectF(),
    val path: Path? = null,
    val radius: Float = 0f,
    val fill: Int? = null,
    val stroke: Int? = null,
    val strokeWidth: Float = 1f,
    val dash: DashPathEffect? = null,
    val round: Boolean = false,
    val text: String = "",
    val textSize: Float = 0f,
    val bold: Boolean = false,
    val letterSpacing: Float = 0f,
  )

  fun setScene(scene: String?) {
    if (scene == previousScene) return
    previousScene = scene
    shapes = if (scene.isNullOrEmpty()) emptyList() else parseScene(scene)
    invalidate()
  }

  private fun color(item: JSONObject, key: String, opacity: String): Int? {
    val value = item.optString(key, "")
    if (value.isEmpty()) return null
    val color = Color.parseColor(value)
    val alpha = (Color.alpha(color) * item.optDouble(opacity, 1.0).coerceIn(0.0, 1.0)).toInt()
    return (color and 0x00ffffff) or (alpha shl 24)
  }

  private fun parseScene(scene: String): List<Shape> {
    val array = JSONArray(scene)
    val result = ArrayList<Shape>(array.length())
    for (index in 0 until array.length()) {
      val item = array.optJSONObject(index) ?: continue
      val kind = item.optString("kind")
      val fill = color(item, "fill", "fillOpacity")
      val stroke = color(item, "stroke", "strokeOpacity")
      val strokeWidth = item.optDouble("strokeWidth", 1.0).toFloat()
      val dash = item.optJSONArray("dash")?.let {
        DashPathEffect(floatArrayOf(it.getDouble(0).toFloat(), it.getDouble(1).toFloat()), 0f)
      }
      val round = item.optBoolean("round", false)
      fun number(key: String) = item.optDouble(key, 0.0).toFloat()
      when (kind) {
        "path" -> {
          val path = try { PathParser.createPathFromPathData(item.optString("d")) } catch (_: RuntimeException) { null }
          if (path != null) result.add(Shape(kind, path = path, fill = fill, stroke = stroke,
            strokeWidth = strokeWidth, dash = dash, round = round))
        }
        "rect" -> {
          val x = number("x")
          val y = number("y")
          result.add(Shape(kind, RectF(x, y, x + number("width"), y + number("height")),
            radius = number("rx"), fill = fill, stroke = stroke, strokeWidth = strokeWidth, dash = dash, round = round))
        }
        "circle" -> {
          result.add(Shape(kind, RectF(number("cx"), number("cy"), 0f, 0f), radius = number("r"),
            fill = fill, stroke = stroke, strokeWidth = strokeWidth, dash = dash, round = round))
        }
        "text" -> {
          val text = item.optString("text")
          val size = number("size")
          val isBold = item.optBoolean("bold", false)
          val spacing = number("letterSpacing")
          result.add(Shape(kind, RectF(number("x"), number("y"), 0f, 0f), fill = fill,
            text = text, textSize = size, bold = isBold, letterSpacing = spacing))
        }
      }
    }
    return result
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val save = canvas.save()
    canvas.scale(density, density)
    for (shape in shapes) {
      if (shape.kind == "text") {
        if (shape.fill == null) continue
        fillPaint.color = shape.fill
        fillPaint.typeface = if (shape.bold) bold else regular
        fillPaint.textSize = shape.textSize
        fillPaint.textAlign = Paint.Align.CENTER
        fillPaint.letterSpacing = shape.letterSpacing / shape.textSize
        canvas.drawText(shape.text, shape.bounds.left, shape.bounds.top, fillPaint)
        continue
      }
      if (shape.fill != null) {
        fillPaint.color = shape.fill
        drawShape(canvas, shape, fillPaint)
      }
      if (shape.stroke != null && shape.strokeWidth > 0f) {
        strokePaint.color = shape.stroke
        strokePaint.strokeWidth = shape.strokeWidth
        strokePaint.strokeCap = if (shape.round) Paint.Cap.ROUND else Paint.Cap.BUTT
        strokePaint.strokeJoin = if (shape.round) Paint.Join.ROUND else Paint.Join.MITER
        strokePaint.pathEffect = shape.dash
        drawShape(canvas, shape, strokePaint)
      }
    }
    canvas.restoreToCount(save)
  }

  private fun drawShape(canvas: Canvas, shape: Shape, paint: Paint) {
    when (shape.kind) {
      "path" -> shape.path?.let { canvas.drawPath(it, paint) }
      "rect" -> if (shape.radius > 0f) {
        canvas.drawRoundRect(shape.bounds, shape.radius, shape.radius, paint)
      } else {
        canvas.drawRect(shape.bounds, paint)
      }
      "circle" -> canvas.drawCircle(shape.bounds.left, shape.bounds.top, shape.radius, paint)
    }
  }
}
