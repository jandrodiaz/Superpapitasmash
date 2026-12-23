extends Control
## Joystick virtual único de 360°, como el de Superpapita Mansion: base
## circular grande abajo a la izquierda y palanca que sigue al dedo en
## cualquier dirección, con zona muerta pequeña y retorno al centro al
## soltar. Sigue su dedo por índice, así el otro pulgar puede pulsar
## SALTO/GOLPE/ESPECIAL a la vez (multitáctil real). También va con ratón.

signal changed(value: Vector2)

const DEADZONE := 0.12

var value := Vector2.ZERO # -1..1 en cada eje, magnitud <= 1
var _touch_index := -999 # dedo que lo controla; -1 = ratón
var _knob_offset := Vector2.ZERO # desplazamiento visual de la palanca (px)
var _forced := Vector2.ZERO # solo para la captura de verificación
var _has_forced := false


func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP


func set_forced(v: Vector2) -> void:
	_forced = v
	_has_forced = true
	_apply(v)
	queue_redraw()


func _radius() -> float:
	return minf(size.x, size.y) * 0.5


func _apply(v: Vector2) -> void:
	if v.length() > 1.0:
		v = v.normalized()
	if v.length() < DEADZONE:
		v = Vector2.ZERO
	else:
		# Reescala tras la zona muerta para que el recorrido sea completo.
		v = v.normalized() * ((v.length() - DEADZONE) / (1.0 - DEADZONE))
	if v != value:
		value = v
		changed.emit(value)


func _update_from_point(local_pos: Vector2) -> void:
	var center := size * 0.5
	var offset := local_pos - center
	var max_r := _radius() * 0.72
	if offset.length() > max_r:
		offset = offset.normalized() * max_r
	_knob_offset = offset
	_apply(offset / max_r)
	queue_redraw()


func _release() -> void:
	_touch_index = -999
	_knob_offset = Vector2.ZERO
	if not _has_forced:
		_apply(Vector2.ZERO)
	queue_redraw()


func _gui_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.pressed and _touch_index == -999:
			_touch_index = t.index
			_update_from_point(t.position)
		elif not t.pressed and t.index == _touch_index:
			_release()
		accept_event()
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if d.index == _touch_index:
			_update_from_point(d.position)
		accept_event()
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed and _touch_index == -999:
				_touch_index = -1
				_update_from_point(mb.position)
			elif not mb.pressed and _touch_index == -1:
				_release()
			accept_event()
	elif event is InputEventMouseMotion and _touch_index == -1:
		_update_from_point((event as InputEventMouseMotion).position)
		accept_event()


func _draw() -> void:
	var center := size * 0.5
	var r := _radius() - 4.0
	var active := _touch_index != -999 or _has_forced
	# Base: sombra, disco translúcido, anillo y marcas de dirección.
	draw_circle(center + Vector2(0, 6), r, Color(0, 0, 0, 0.35))
	draw_circle(center, r, Color(0.05, 0.18, 0.45, 0.68))
	draw_arc(center, r - 3.0, 0.0, TAU, 64,
			Color(1, 1, 1, 0.9 if active else 0.6), 6.0, true)
	draw_arc(center, r * 0.72, 0.0, TAU, 48, Color(1, 1, 1, 0.22), 3.0, true)
	for i in 4:
		var a := float(i) * PI * 0.5
		var dir := Vector2(cos(a), sin(a))
		draw_circle(center + dir * r * 0.86, r * 0.045, Color(1, 1, 1, 0.55))
	# Palanca que sigue al dedo.
	var knob_r := r * 0.42
	var knob := center + (_knob_offset if not _has_forced else _forced * r * 0.72)
	draw_circle(knob + Vector2(0, 5), knob_r, Color(0, 0, 0, 0.4))
	draw_circle(knob, knob_r, Color(0.15, 0.45, 0.95, 0.92) if active else Color(0.2, 0.4, 0.8, 0.8))
	draw_arc(knob, knob_r - 3.0, 0.0, TAU, 48, Color(1, 1, 1, 0.95), 5.0, true)
	draw_circle(knob - Vector2(knob_r * 0.3, knob_r * 0.35), knob_r * 0.28,
			Color(1, 1, 1, 0.45))
