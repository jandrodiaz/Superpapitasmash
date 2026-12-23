extends Control
## Botón táctil grande y multitáctil de verdad: cada dedo se sigue por su
## índice, así puedes mantener ◀ pulsado con un pulgar y saltar/golpear
## con el otro sin que se pierda la dirección. También responde al ratón
## para poder probarlo en escritorio.

signal pressed_changed(key: String, pressed: bool)

var key := ""
var icon := ""
var caption := ""
var base_color := Color(0.1, 0.2, 0.45, 0.55)
var _touches: Dictionary = {} # índice de dedo -> true
var _mouse_down := false
var _forced := false # solo para la captura de verificación
var _label: Label
var _icon_label: Label


func setup(p_key: String, p_icon: String, p_caption: String, color: Color) -> void:
	key = p_key
	icon = p_icon
	caption = p_caption
	base_color = color
	mouse_filter = Control.MOUSE_FILTER_STOP
	_icon_label = Label.new()
	_icon_label.text = icon
	_icon_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_icon_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_icon_label.add_theme_font_size_override("font_size", 52)
	_icon_label.add_theme_color_override("font_color", Color.WHITE)
	_icon_label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.7))
	_icon_label.add_theme_constant_override("shadow_offset_x", 2)
	_icon_label.add_theme_constant_override("shadow_offset_y", 3)
	_icon_label.set_anchors_preset(Control.PRESET_FULL_RECT)
	_icon_label.offset_bottom = -34
	_icon_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_icon_label)
	_label = Label.new()
	_label.text = caption
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_label.add_theme_font_size_override("font_size", 22)
	_label.add_theme_color_override("font_color", Color.WHITE)
	_label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.8))
	_label.add_theme_constant_override("shadow_offset_x", 2)
	_label.add_theme_constant_override("shadow_offset_y", 2)
	_label.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	_label.offset_left = -24
	_label.offset_right = 24
	_label.offset_top = -42
	_label.offset_bottom = -8
	_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_label)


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
		# Si el dedo se sale mucho del botón, se suelta; si sigue dentro, se queda.
		var d := event as InputEventScreenDrag
		if not Rect2(Vector2(-30, -30), size + Vector2(60, 60)).has_point(d.position):
			if _touches.erase(d.index):
				_set_state()
		accept_event()
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_mouse_down = mb.pressed
			accept_event()
			_set_state()


func _draw() -> void:
	var center := size * 0.5
	var radius := minf(size.x, size.y) * 0.5 - 4.0
	var pressed := is_pressed_now()
	if pressed:
		radius *= 1.07
	var fill := base_color
	if pressed:
		fill = Color(minf(fill.r + 0.35, 1.0), minf(fill.g + 0.3, 1.0),
				minf(fill.b + 0.2, 1.0), 0.88)
	# Sombra suave, disco translúcido y anillo claro: se lee sobre cualquier fondo.
	draw_circle(center + Vector2(0, 5), radius, Color(0, 0, 0, 0.35))
	draw_circle(center, radius, fill)
	draw_arc(center, radius - 3.0, 0.0, TAU, 48,
			Color(1, 1, 1, 0.95 if pressed else 0.65), 5.0, true)
	draw_arc(center, radius - 12.0, PI * 1.05, PI * 1.65, 24,
			Color(1, 1, 1, 0.35), 7.0, true)
