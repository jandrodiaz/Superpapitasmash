extends Control
## Botón táctil grande y multitáctil de verdad: cada dedo se sigue por su
## índice, así puedes mantener el joystick con un pulgar y saltar/golpear
## con el otro. El icono se DIBUJA con formas (flecha, puño/estrella,
## destello): nada de glifos Unicode, que en el navegador del iPhone se
## veían como un número raro en medio del botón. También responde al ratón.

signal pressed_changed(key: String, pressed: bool)

var key := ""
var caption := ""
var base_color := Color(0.1, 0.2, 0.45, 0.55)
var _touches: Dictionary = {} # índice de dedo -> true
var _mouse_down := false
var _forced := false # solo para la captura de verificación
var _label: Label


func setup(p_key: String, p_caption: String, color: Color) -> void:
	key = p_key
	caption = p_caption
	base_color = color
	mouse_filter = Control.MOUSE_FILTER_STOP
	_label = Label.new()
	_label.text = caption
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_label.add_theme_color_override("font_color", Color.WHITE)
	_label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.85))
	_label.add_theme_constant_override("shadow_offset_x", 2)
	_label.add_theme_constant_override("shadow_offset_y", 2)
	_label.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.55))
	_label.add_theme_constant_override("outline_size", 6)
	_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_label)
	resized.connect(_layout_label)
	_layout_label()


func _layout_label() -> void:
	# Texto proporcional al botón: legible a cualquier tamaño de pantalla.
	if _label == null:
		return
	_label.add_theme_font_size_override("font_size", int(clampf(size.x * 0.155, 18.0, 40.0)))
	_label.position = Vector2(-size.x * 0.25, size.y * 0.60)
	_label.size = Vector2(size.x * 1.5, size.y * 0.34)
	queue_redraw()


func is_pressed_now() -> bool:
	return _forced or _mouse_down or not _touches.is_empty()


func set_forced(v: bool) -> void:
	_forced = v
	queue_redraw()


func _set_state() -> void:
	pressed_changed.emit(key, is_pressed_now())
	queue_redraw()


func _gui_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.pressed:
			_touches[t.index] = true
		else:
			_touches.erase(t.index)
		accept_event()
		_set_state()
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if not Rect2(Vector2(-40, -40), size + Vector2(80, 80)).has_point(d.position):
			if _touches.erase(d.index):
				_set_state()
		accept_event()
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_mouse_down = mb.pressed
			accept_event()
			_set_state()


func _draw_icon(center: Vector2, r: float) -> void:
	var white := Color(1, 1, 1, 0.97)
	match key:
		"jump":
			# Flecha hacia arriba.
			var w := r * 0.52
			var pts := PackedVector2Array([
				center + Vector2(0, -r * 0.62),
				center + Vector2(w, -r * 0.05),
				center + Vector2(w * 0.42, -r * 0.05),
				center + Vector2(w * 0.42, r * 0.55),
				center + Vector2(-w * 0.42, r * 0.55),
				center + Vector2(-w * 0.42, -r * 0.05),
				center + Vector2(-w, -r * 0.05),
			])
			draw_colored_polygon(pts, white)
		"attack":
			# Estrella de impacto de 8 puntas.
			var pts := PackedVector2Array()
			for i in 16:
				var a := float(i) * TAU / 16.0 - PI * 0.5
				var rad := r * 0.66 if i % 2 == 0 else r * 0.34
				pts.append(center + Vector2(cos(a), sin(a)) * rad)
			draw_colored_polygon(pts, white)
			draw_circle(center, r * 0.2, Color(0.85, 0.3, 0.12, 0.95))
		"special":
			# Destello de 4 puntas con núcleo.
			var pts := PackedVector2Array()
			for i in 8:
				var a := float(i) * TAU / 8.0 - PI * 0.5
				var rad := r * 0.68 if i % 2 == 0 else r * 0.2
				pts.append(center + Vector2(cos(a), sin(a)) * rad)
			draw_colored_polygon(pts, Color(1.0, 0.9, 0.35, 0.98))
			draw_circle(center, r * 0.16, white)
		"shield":
			# Escudo dibujado con formas: contorno y cruz interior.
			var pts := PackedVector2Array([
				center + Vector2(0, -r * 0.68),
				center + Vector2(r * 0.55, -r * 0.45),
				center + Vector2(r * 0.55, r * 0.05),
				center + Vector2(0, r * 0.68),
				center + Vector2(-r * 0.55, r * 0.05),
				center + Vector2(-r * 0.55, -r * 0.45),
			])
			draw_colored_polygon(pts, Color(0.65, 0.88, 1.0, 0.98))
			var inner := PackedVector2Array([
				center + Vector2(0, -r * 0.48),
				center + Vector2(r * 0.38, -r * 0.31),
				center + Vector2(r * 0.38, r * 0.02),
				center + Vector2(0, r * 0.48),
				center + Vector2(-r * 0.38, r * 0.02),
				center + Vector2(-r * 0.38, -r * 0.31),
			])
			draw_colored_polygon(inner, Color(0.12, 0.38, 0.85, 0.98))
			draw_circle(center, r * 0.16, white)
		_:
			draw_circle(center, r * 0.4, white)


func _draw() -> void:
	var center := size * 0.5
	var radius := minf(size.x, size.y) * 0.5 - 4.0
	var pressed := is_pressed_now()
	if pressed:
		radius *= 1.07
	var fill := base_color
	if pressed:
		fill = Color(minf(fill.r + 0.35, 1.0), minf(fill.g + 0.3, 1.0),
				minf(fill.b + 0.2, 1.0), 0.9)
	draw_circle(center + Vector2(0, 6), radius, Color(0, 0, 0, 0.35))
	draw_circle(center, radius, fill)
	draw_arc(center, radius - 3.0, 0.0, TAU, 56,
			Color(1, 1, 1, 0.95 if pressed else 0.7), 6.0, true)
	draw_arc(center, radius - 13.0, PI * 1.05, PI * 1.65, 24,
			Color(1, 1, 1, 0.35), 8.0, true)
	_draw_icon(center - Vector2(0, radius * 0.22), radius * 0.72)
