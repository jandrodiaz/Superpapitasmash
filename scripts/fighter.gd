extends Node3D
## Un luchador de la Patrulla Cítrica, modelado solo con primitivas 3D.
## El origen del nodo está en los pies. El movimiento es manual (plataformas
## de un solo sentido) para que el control estilo Smash sea predecible.

const GRAVITY := 32.0
const MOVE_SPEED := 8.4 # carrera tipo Smash 64
const JUMP_VEL := 13.5
const DOUBLE_JUMP_VEL := 12.0
const MAX_FALL := 22.0

var char_id := "banana" # "banana", "faba" o "papita"
var display_name := "Superbanana"
var accent := Color(1.0, 0.85, 0.15)
var percent := 0.0
var lives := 3
var velocity := Vector3.ZERO
var facing := 1 # compatibilidad: signo X de facing_dir
var facing_dir := Vector3.RIGHT # dirección 3D a la que mira (horizontal)
var on_ground := false
var jumps_left := 2
var hitstun := 0.0
var attack_cooldown := 0.0
var special_cooldown := 0.0
var invuln := 0.0
var respawn_timer := 0.0
var dead := false

var platforms: Array = [] # diccionarios {center: Vector2(x,z), radius, top}
var game: Node = null # referencia a main.gd, para proyectiles y efectos

var model: Node3D
var arm_r: Node3D
var arm_l: Node3D
var body_root: Node3D
var _attack_anim := 0.0
var _attack_kind := "punch" # punch, kick o aerial
var _attack_dur := 0.34
var arena_radius := 13.5 # lo fija main al crear el luchador
var _special_anim := 0.0
var _walk_time := 0.0
var _flash := 0.0
var _squash := 0.0
var _was_ground := false
var _dust_timer := 0.0
var _shadow_blob: MeshInstance3D
var _cape: MeshInstance3D
var _partner: Node3D # nacho de Mexican Bros, sigue al taco con retraso
var _partner_arm_r: Node3D
var _partner_arm_l: Node3D
var _partner_leg_r: Node3D
var _partner_leg_l: Node3D
var leg_r: Node3D
var leg_l: Node3D
var _roll_timer := 0.0
var _roll_dir := Vector3.RIGHT
var _roll_hit_done := false
# --- Paquete de impacto: hitstop, buffer, anticipación y peso ---
var hitstop := 0.0
var _buf_jump := 0.0
var _buf_attack := 0.0
var _buf_special := 0.0
var _windup := 0.0
var _pending := "" # "", "attack", "special", "roll"
var _pending_opp: Node3D = null
var _pending_damage := 7.0
var _pending_knock := 1.0
var _pending_reach := 2.0
var _recoil := 0.0
var _recoil_dir := Vector3.ZERO
var _prev_hvel := Vector3.ZERO
var _lean := Vector2.ZERO # x lateral, y frontal (suavizado)
var _jump_stretch := 0.0
var _land_squash := 0.0
var _spin_angle := 0.0
var _bounce_done := false
var _trail_timer := 0.0
var _bruise_timer := 0.0
# --- Mecánicas Smash adaptadas a la arena 3D ---
var shield_health := 100.0
var shielding := false
var shield_stun := 0.0
var shield_broken_timer := 0.0
var dodge_timer := 0.0
var dodge_cooldown := 0.0
var _dodge_dir := Vector3.RIGHT
var _air_dodge_used := false
var charge_amount := 0.0 # 0..1, ataque smash cargado
var _charging := false
var _charge_time := 0.0
var _attack_held_prev := false
var recovery_used := false
var recovery_timer := 0.0
var final_ready := false
var grabbing: Node3D = null
var grabbed_by: Node3D = null
var grab_timer := 0.0
var _grab_cooldown := 0.0
var _drop_timer := 0.0
var _drop_top := -999.0
var ledge_timer := 0.0
# --- Smash 64: objetos llevables, estrella, tech, reaparición ---
var held_item := "" # "", "bat" (porra de pan) o "bomb"
var held_uses := 0
var star_timer := 0.0
var respawn_platform_timer := 0.0
var _tech_buffer := 0.0
var _grab_age := 0.0
var _pummel_cd := 0.0
var is_boss := false
var _jab_stage := 0
var _jab_window := 0.0
var _land_lag := 0.0
var _jump_held_prev := false
var _can_jump_cut := false
var _fast_falling := false
var _name_label: Label3D
var _ledge_used := false
var _ledge_point := Vector3.ZERO
var _ledge_center := Vector3.ZERO
var _shield_bubble: MeshInstance3D
var _charge_glow: MeshInstance3D
var _final_aura: MeshInstance3D
var _aura_timer := 0.0
var _mats: Array = [] # ShaderMaterial con rim + magullado
var _last_bruise := -1.0
var _last_flash := -1.0
var _stars: Node3D = null
const RIM_SHADER := """
shader_type spatial;
render_mode diffuse_lambert, specular_schlick_ggx;
uniform vec4 albedo : source_color = vec4(1.0);
uniform vec4 rim_color : source_color = vec4(0.75, 0.88, 1.0, 1.0);
uniform float rim_strength = 0.55;
uniform float bruise = 0.0;
uniform float flash = 0.0;
void fragment() {
	float fres = pow(1.0 - clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0), 3.0);
	vec3 col = mix(albedo.rgb, vec3(0.52, 0.13, 0.11), bruise * 0.38);
	ALBEDO = col;
	ROUGHNESS = 0.62;
	SPECULAR = 0.35;
	EMISSION = rim_color.rgb * fres * rim_strength + vec3(1.0, 0.25, 0.18) * flash * 0.55;
}
"""


func setup(p_char_id: String, p_platforms: Array, p_game: Node) -> void:
	char_id = p_char_id
	platforms = p_platforms
	game = p_game
	if platforms.size() > 0:
		arena_radius = float(platforms[0].radius)
	if char_id == "banana":
		display_name = "Superbanana"
		accent = Color(1.0, 0.82, 0.1)
	elif char_id == "mexican":
		display_name = "Mexican Bros"
		accent = Color(0.95, 0.55, 0.12)
	elif char_id == "sidra":
		display_name = "Sidra Man"
		accent = Color(0.2, 0.62, 0.3)
	elif char_id == "papita":
		display_name = "Super Papita"
		accent = Color(0.14, 0.15, 0.62) # azul tinta del dibujo original
	else:
		display_name = "Fabio la Faba"
		accent = Color(0.55, 0.85, 0.35)
	_build_model()
	# Proporción Smash 64: luchadores grandes frente a la plataforma.
	model.scale = Vector3.ONE * 1.28
	_build_name_label()


func reset_for_match(spawn: Vector3, p_facing: int) -> void:
	position = spawn
	facing = p_facing
	facing_dir = Vector3(float(p_facing), 0, 0)
	percent = 0.0
	lives = 3
	velocity = Vector3.ZERO
	hitstun = 0.0
	attack_cooldown = 0.0
	special_cooldown = 0.0
	invuln = 0.0
	respawn_timer = 0.0
	dead = false
	_roll_timer = 0.0
	hitstop = 0.0
	_buf_jump = 0.0
	_buf_attack = 0.0
	_buf_special = 0.0
	_windup = 0.0
	_pending = ""
	_recoil = 0.0
	_spin_angle = 0.0
	visible = true
	jumps_left = 2
	on_ground = false
	held_item = ""
	held_uses = 0
	star_timer = 0.0
	respawn_platform_timer = 0.0
	_reset_smash_state(true)


func _reset_smash_state(full: bool) -> void:
	shield_health = 100.0
	shielding = false
	shield_stun = 0.0
	shield_broken_timer = 0.0
	dodge_timer = 0.0
	dodge_cooldown = 0.0
	_air_dodge_used = false
	charge_amount = 0.0
	_charging = false
	_charge_time = 0.0
	recovery_used = false
	recovery_timer = 0.0
	if full:
		final_ready = false
	if grabbing != null and is_instance_valid(grabbing):
		grabbing.grabbed_by = null
	grabbing = null
	grabbed_by = null
	grab_timer = 0.0
	_grab_cooldown = 0.0
	_drop_timer = 0.0
	ledge_timer = 0.0
	_ledge_used = false


func respawn(spawn: Vector3) -> void:
	position = spawn
	percent = 0.0
	velocity = Vector3.ZERO
	hitstun = 0.0
	invuln = 2.6
	held_item = ""
	held_uses = 0
	star_timer = 0.0
	# Plataforma flotante descendente estilo Smash: baja despacio y
	# puedes saltar/moverte para bajar cuando quieras.
	respawn_platform_timer = 2.4
	respawn_timer = 0.0
	jumps_left = 2
	on_ground = false
	_roll_timer = 0.0
	hitstop = 0.0
	_windup = 0.0
	_pending = ""
	_spin_angle = 0.0
	visible = true
	_reset_smash_state(false)


## Avanza un paso de física. move_dir: dirección 3D deseada en XZ
## (magnitud 0..1, ya relativa a la cámara). Lucha 3D, no en línea.
## extra: shield_held/pressed, attack_held, grab_pressed, special_up,
## drop_through (joystick abajo + salto sobre plataforma elevada).
func step(delta: float, move_dir: Vector3, jump_pressed: bool,
		attack_pressed: bool, special_pressed: bool, opponent: Node3D,
		extra: Dictionary = {}) -> void:
	var shield_held: bool = extra.get("shield_held", false)
	var shield_pressed: bool = extra.get("shield_pressed", false)
	var attack_held: bool = extra.get("attack_held", attack_pressed)
	var grab_pressed: bool = extra.get("grab_pressed", false)
	var special_up: bool = extra.get("special_up", false)
	var drop_through: bool = extra.get("drop_through", false)
	var jump_held: bool = extra.get("jump_held", jump_pressed)
	var fast_fall: bool = extra.get("fast_fall", false)
	_buf_jump = maxf(0.0, _buf_jump - delta)
	_buf_attack = maxf(0.0, _buf_attack - delta)
	_buf_special = maxf(0.0, _buf_special - delta)
	if jump_pressed:
		_buf_jump = 0.15
	if attack_pressed:
		_buf_attack = 0.15
	if special_pressed:
		_buf_special = 0.15
	if hitstop > 0.0:
		hitstop = maxf(0.0, hitstop - delta)
		return
	attack_cooldown = maxf(0.0, attack_cooldown - delta)
	special_cooldown = maxf(0.0, special_cooldown - delta)
	invuln = maxf(0.0, invuln - delta)
	_attack_anim = maxf(0.0, _attack_anim - delta)
	_special_anim = maxf(0.0, _special_anim - delta)
	_flash = maxf(0.0, _flash - delta)
	_recoil = maxf(0.0, _recoil - delta)
	_jump_stretch = maxf(0.0, _jump_stretch - delta)
	_land_squash = maxf(0.0, _land_squash - delta)
	shield_stun = maxf(0.0, shield_stun - delta)
	dodge_cooldown = maxf(0.0, dodge_cooldown - delta)
	_grab_cooldown = maxf(0.0, _grab_cooldown - delta)
	_drop_timer = maxf(0.0, _drop_timer - delta)
	recovery_timer = maxf(0.0, recovery_timer - delta)
	_tech_buffer = maxf(0.0, _tech_buffer - delta)
	_pummel_cd = maxf(0.0, _pummel_cd - delta)
	_jab_window = maxf(0.0, _jab_window - delta)
	if _jab_window <= 0.0:
		_jab_stage = 0
	_land_lag = maxf(0.0, _land_lag - delta)
	# Salto corto: soltar SALTO pronto recorta la subida (Smash 64).
	if _can_jump_cut and _jump_held_prev and not jump_held and velocity.y > 6.0:
		velocity.y *= 0.45
		_can_jump_cut = false
	_jump_held_prev = jump_held
	_fast_falling = fast_fall and not on_ground and velocity.y < 1.0 and hitstun <= 0.0
	if star_timer > 0.0:
		star_timer = maxf(0.0, star_timer - delta)
		invuln = maxf(invuln, 0.12)
		if game != null and game.has_method("spawn_charge_spark") and randf() < 0.5:
			game.spawn_charge_spark(position + Vector3(0, 1.2, 0),
					Color(1.0, 0.9, 0.3), 0.8)
	if shield_broken_timer > 0.0:
		shield_broken_timer = maxf(0.0, shield_broken_timer - delta)
		if shield_broken_timer <= 0.0:
			shield_health = 100.0
	if respawn_timer > 0.0:
		respawn_timer -= delta
		visible = false
		return
	visible = true
	# 2.5D: plano lateral fijo, solo X (izquierda-derecha) y salto.
	move_dir.y = 0.0
	move_dir.z = 0.0
	position.z = 0.0
	velocity.z = 0.0
	if absf(move_dir.x) > 1.0:
		move_dir.x = signf(move_dir.x)

	# Tech: escudo justo antes de tocar suelo golpeado = levantarse rápido.
	if shield_pressed and hitstun > 0.0 and not on_ground:
		_tech_buffer = 0.28
	# Plataforma de reaparición: desciende; cualquier acción te baja.
	if respawn_platform_timer > 0.0:
		respawn_platform_timer -= delta
		invuln = maxf(invuln, 0.15)
		if jump_pressed or attack_pressed or special_pressed \
				or absf(move_dir.x) > 0.45 or respawn_platform_timer <= 0.0:
			respawn_platform_timer = 0.0
			velocity.y = 2.0 if jump_pressed else 0.0
			jumps_left = 1 if jump_pressed else 2
		else:
			position.y = maxf(position.y - delta * 1.15, 5.4)
			velocity = Vector3.ZERO
			_animate(delta, Vector3.ZERO)
			return

	# Agarrado: forcejea con cualquier botón; a % bajo se suelta antes.
	if grabbed_by != null and is_instance_valid(grabbed_by):
		grab_timer -= delta
		if jump_pressed or attack_pressed or special_pressed:
			grab_timer -= 0.22
		position = grabbed_by.position + grabbed_by.facing_dir * 1.25
		position.y = grabbed_by.position.y
		velocity = Vector3.ZERO
		if grab_timer <= 0.0:
			grabbed_by.grabbing = null
			grabbed_by = null
			invuln = maxf(invuln, 0.25)
		_animate(delta, Vector3.ZERO)
		return
	grabbed_by = null

	# Borde de la arena (ledge): cuelga un instante y sube solo.
	if ledge_timer > 0.0:
		ledge_timer -= delta
		position = _ledge_point + Vector3(0, -1.15, 0)
		velocity = Vector3.ZERO
		if ledge_timer <= 0.0:
			var inward := (_ledge_center - _ledge_point)
			inward.y = 0.0
			inward = inward.normalized()
			position = _ledge_point + inward * 1.1 + Vector3(0, 0.15, 0)
			velocity = inward * 3.5 + Vector3(0, 5.0, 0)
			facing_dir = inward
			jumps_left = 2
			recovery_used = false
			_air_dodge_used = false
			invuln = maxf(invuln, 0.35)
		_animate(delta, Vector3.ZERO)
		return

	if _windup > 0.0:
		_windup -= delta
		if _windup <= 0.0:
			_resolve_pending()

	# Rodada-patata de Super Papita.
	if _roll_timer > 0.0:
		_roll_timer -= delta
		velocity.x = _roll_dir.x * 13.5
		velocity.z = _roll_dir.z * 13.5
		_trail_timer -= delta
		if game != null and _trail_timer <= 0.0:
			_trail_timer = 0.03
			if game.has_method("spawn_trail"):
				game.spawn_trail(position + Vector3(0, 0.75, 0), accent, 0.55)
			if game.has_method("spawn_dust"):
				game.spawn_dust(position, 0.8)
		if opponent != null and not _roll_hit_done:
			var to_o: Vector3 = opponent.position - position
			to_o.y = 0.0
			if to_o.length() < 1.7 and absf(opponent.position.y - position.y) < 1.9:
				if opponent.take_hit(10.0, _roll_dir, 1.2, self):
					_roll_hit_done = true

	# Agarre en curso: el rival queda delante; golpe/especial o fin del
	# tiempo lo lanza en la dirección del joystick.
	if grabbing != null and is_instance_valid(grabbing):
		grab_timer -= delta
		_grab_age += delta
		grabbing.position = position + facing_dir * 1.25
		grabbing.position.y = position.y
		velocity.x = move_toward(velocity.x, 0.0, 60.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 60.0 * delta)
		# Pummel: GOLPE agarrando pega flojito sin soltar (Smash 64).
		if attack_pressed and _pummel_cd <= 0.0:
			_pummel_cd = 0.3
			_attack_anim = 0.24
			grabbing.percent += 3.0
			grab_timer = minf(grab_timer + 0.12, 2.0)
			if game != null and game.has_method("spawn_hit_spark"):
				game.spawn_hit_spark(grabbing.position + Vector3(0, 1.2, 0), accent)
		# Lanzamiento: dirección fuerte tras un instante (adelante o
		# hacia atrás, el de atrás pega más), ESPECIAL o fin del tiempo.
		elif special_pressed or grab_timer <= 0.0 \
				or (_grab_age > 0.38 and absf(move_dir.x) > 0.55):
			_throw_grabbed(move_dir)
	elif grabbing != null:
		grabbing = null

	var stunned := hitstun > 0.0 or shield_broken_timer > 0.0
	var controlled := not stunned and _roll_timer <= 0.0 and grabbing == null and _land_lag <= 0.0

	# Escudo / esquiva-rodada (escudo + dirección) y air dodge.
	# El agarre sale desde el escudo (escudo+golpe), como en Smash.
	if controlled and grab_pressed and _grab_cooldown <= 0.0 and on_ground:
		_try_grab(opponent)
	shielding = false
	if controlled and shield_pressed and move_dir.length() > 0.42 \
			and dodge_cooldown <= 0.0 and (on_ground or not _air_dodge_used):
		_start_dodge(move_dir)
	elif controlled and shield_held and on_ground and shield_stun <= 0.0 \
			and shield_broken_timer <= 0.0 and dodge_timer <= 0.0:
		shielding = true
		shield_health -= 20.0 * delta
		if shield_health <= 0.0:
			_break_shield()
	elif not shield_held:
		shield_health = minf(100.0, shield_health + 15.0 * delta)

	# Carga smash: mantener GOLPE en el suelo carga; soltar pega según carga.
	# Un toque corto sigue siendo el golpe normal de siempre.
	if _charging:
		if attack_held and controlled and on_ground and not shielding:
			_charge_time += delta
			charge_amount = clampf((_charge_time - 0.16) / 0.85, 0.0, 1.0)
			if charge_amount > 0.0 and game != null and game.has_method("spawn_charge_spark"):
				if randf() < 0.55:
					game.spawn_charge_spark(position + Vector3(0, 1.1, 0), accent, charge_amount)
		else:
			var amt := charge_amount
			_charging = false
			charge_amount = 0.0
			_charge_time = 0.0
			if controlled:
				_release_attack(opponent, amt)
	_attack_held_prev = attack_held

	hitstun = maxf(0.0, hitstun - delta)
	if dodge_timer > 0.0:
		dodge_timer -= delta
		velocity.x = _dodge_dir.x * 11.5
		velocity.z = _dodge_dir.z * 11.5
		if not on_ground:
			velocity.y = maxf(velocity.y, 1.5)
	elif controlled and not shielding and not _charging:
		if absf(move_dir.x) > 0.08:
			facing_dir = Vector3(signf(move_dir.x), 0, 0)
			facing = int(signf(move_dir.x))
		var target_v := move_dir * MOVE_SPEED
		var accel := 60.0 if on_ground else 26.0
		if not on_ground and absf(velocity.x) > MOVE_SPEED \
				and signf(target_v.x) != signf(velocity.x):
			accel = 7.0 # el impulso de un lanzamiento no se frena en el aire
		if recovery_timer > 0.0:
			accel = 12.0 # tras el Up-B se cae con poco control, como en Smash
		velocity.x = move_toward(velocity.x, target_v.x, accel * delta)
		velocity.z = move_toward(velocity.z, target_v.z, accel * delta)
		if grab_pressed and _grab_cooldown <= 0.0 and on_ground:
			_try_grab(opponent)
		elif _buf_jump > 0.0 and drop_through and on_ground and position.y > 0.4:
			# Bajar atravesando la plataforma elevada.
			_buf_jump = 0.0
			_drop_top = position.y
			_drop_timer = 0.32
			on_ground = false
			velocity.y = -2.5
			jumps_left = 1
		elif _buf_jump > 0.0 and jumps_left > 0:
			_buf_jump = 0.0
			_can_jump_cut = on_ground
			velocity.y = JUMP_VEL if on_ground else DOUBLE_JUMP_VEL
			jumps_left -= 1
			on_ground = false
			_jump_stretch = 0.18
			if game != null and game.has_method("play_sfx"):
				game.play_sfx("jump")
			_squash = 0.0
		if _buf_attack > 0.0 and attack_cooldown <= 0.0 and _pending == "" \
				and grabbing == null:
			_buf_attack = 0.0
			if on_ground:
				_charging = true
				_charge_time = 0.0
				charge_amount = 0.0
				_attack_anim = 0.2
			else:
				_try_aerial(opponent)
		if _buf_special > 0.0 and special_cooldown <= 0.0 and _pending == "" \
				and grabbing == null:
			_buf_special = 0.0
			if final_ready:
				_try_final(opponent)
			elif not on_ground and (special_up or jumps_left <= 0) and not recovery_used:
				_try_recovery(move_dir)
			else:
				_try_special(opponent)
	elif shielding or _charging:
		velocity.x = move_toward(velocity.x, 0.0, 70.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 70.0 * delta)
	elif stunned and hitstun > 0.0:
		var hs := Vector2(velocity.x, velocity.z).length()
		var drag := (2.6 if on_ground else 0.7) + hs * 0.02
		var f := exp(-drag * delta)
		velocity.x *= f
		velocity.z *= f
		if on_ground and hs < 0.6:
			velocity.x = 0.0
			velocity.z = 0.0

	var fall_speed := velocity.y
	var prev_radial := Vector2(position.x, position.z).length()
	velocity.y = maxf(velocity.y - GRAVITY * (2.1 if _fast_falling else 1.0) * delta,
			-31.0 if _fast_falling else -MAX_FALL)
	var prev_y := position.y
	position += velocity * delta
	position.z = 0.0
	velocity.z = 0.0
	# Ayuda en el borde: andando sin joystick a fondo no te caes; con el
	# joystick a fondo (o empujado) sí sales, como en Smash. Escudando te
	# plantas: un golpe bloqueado nunca te saca de tu plataforma.
	if (on_ground and hitstun <= 0.0 and dodge_timer <= 0.0 and _roll_timer <= 0.0 \
			and move_dir.length() < 0.92) or shielding:
		var best: Dictionary = {}
		var best_d := 1e9
		for p in platforms:
			if absf(prev_y - p.top) < 0.1:
				var dd := Vector2(position.x, position.z).distance_to(p.center)
				if dd < best_d:
					best_d = dd
					best = p
		if not best.is_empty():
			var c1: Vector2 = best.center
			var d1 := Vector2(position.x, position.z) - c1
			if d1.length() > best.radius - 0.35:
				var cl: Vector2 = c1 + d1.normalized() * (best.radius - 0.35)
				position.x = cl.x
				position.z = 0.0
			if shielding:
				position.y = best.top
				velocity.y = 0.0

	# Agarre de borde generoso: al llegar cayendo junto a cualquier
	# orilla/plataforma principal, cuelga un instante y sube solo.
	if not on_ground and not _ledge_used and hitstun <= 0.0 and velocity.y < 3.5:
		for p in platforms.slice(0, 3):
			var c2: Vector2 = p.center
			var d2 := Vector2(position.x, position.z) - c2
			if position.y > p.top - 3.2 and position.y < p.top + 0.7 \
					and d2.length() > p.radius - 0.9 and d2.length() < p.radius + 3.0:
				_ledge_used = true
				ledge_timer = 0.48
				var edge_dir := Vector3(d2.x, 0, d2.y).normalized()
				_ledge_center = Vector3(c2.x, p.top, c2.y)
				_ledge_point = _ledge_center + edge_dir * (p.radius - 0.25)
				position = _ledge_point + Vector3(0, -1.15, 0)
				velocity = Vector3.ZERO
				facing_dir = -edge_dir
				invuln = maxf(invuln, 0.6)
				if game != null and game.has_method("spawn_dust"):
					game.spawn_dust(_ledge_point, 0.8)
				_animate(delta, Vector3.ZERO)
				return

	var landed := false
	if velocity.y <= 0.0:
		for p in platforms:
			if _drop_timer > 0.0 and absf(p.top - _drop_top) < 0.05:
				continue
			var c: Vector2 = p.center
			if Vector2(position.x, position.z).distance_to(c) <= p.radius + 0.25:
				if prev_y >= p.top - 0.02 and position.y <= p.top:
					position.y = p.top
					velocity.y = 0.0
					landed = true
					break
	if landed:
		if hitstun > 0.0 and _tech_buffer > 0.0:
			# Tech logrado: sin rebote, te levantas al instante.
			_tech_buffer = 0.0
			hitstun = 0.0
			invuln = maxf(invuln, 0.3)
			on_ground = true
			jumps_left = 2
			recovery_used = false
			velocity.x *= 0.25
			if game != null and game.has_method("spawn_dust"):
				game.spawn_dust(position, 1.2)
				if game.has_method("show_banner_text"):
					game.show_banner_text("¡TECH!", 0.55)
		elif hitstun > 0.0 and percent >= 70.0 and fall_speed < -9.0 and not _bounce_done:
			_bounce_done = true
			velocity.y = clampf(-fall_speed * 0.42, 4.0, 9.0)
			velocity.x *= 0.72
			velocity.z *= 0.72
			_land_squash = 0.22
			hitstun = maxf(hitstun, 0.28)
			if game != null and game.has_method("spawn_dust"):
				game.spawn_dust(position, 1.6)
		else:
			# Pausa de aterrizaje leve; más si caes atacando en el aire.
			if not _was_ground and fall_speed < -4.0:
				_land_lag = 0.17 if (_attack_anim > 0.0 and _attack_kind == "aerial") else 0.09
			on_ground = true
			jumps_left = 2
			recovery_used = false
			recovery_timer = 0.0
			_air_dodge_used = false
			_ledge_used = false
			_land_squash = clampf(-fall_speed * 0.014, 0.06, 0.24)
	elif on_ground:
		var supported := false
		for p in platforms:
			var c2: Vector2 = p.center
			if absf(position.y - p.top) < 0.05 and \
					Vector2(position.x, position.z).distance_to(c2) <= p.radius + 0.25:
				supported = true
				break
		on_ground = supported
		if not supported and jumps_left == 2:
			jumps_left = 1

	if on_ground and not _was_ground and velocity.y <= 0.0:
		_squash = maxf(_squash, _land_squash)
		if game != null and game.has_method("spawn_dust"):
			game.spawn_dust(position, 1.0)
	_was_ground = on_ground
	var hspeed := Vector2(velocity.x, velocity.z).length()
	if on_ground and hspeed > 4.5:
		_dust_timer -= delta
		if _dust_timer <= 0.0:
			_dust_timer = 0.16
			if game != null and game.has_method("spawn_dust"):
				game.spawn_dust(position - Vector3(velocity.x, 0, velocity.z).normalized() * 0.35, 0.55)
	if percent >= 105.0:
		_bruise_timer -= delta
		if _bruise_timer <= 0.0:
			_bruise_timer = 0.22
			if game != null and game.has_method("spawn_sweat"):
				game.spawn_sweat(position + Vector3(0, 1.9, 0))
	if final_ready:
		_aura_timer -= delta
		if _aura_timer <= 0.0:
			_aura_timer = 0.09
			if game != null and game.has_method("spawn_charge_spark"):
				game.spawn_charge_spark(position + Vector3(0, 1.2, 0),
						Color(1.0, 0.85, 0.25), 0.9)
	_animate(delta, move_dir if controlled and not shielding else Vector3.ZERO)


func _try_attack(opponent: Node3D, damage := -1.0, knock := -1.0, reach := -1.0,
		kind := "punch") -> void:
	if attack_cooldown > 0.0:
		return
	_attack_kind = kind
	_attack_dur = 0.42 if kind == "kick" else 0.34
	attack_cooldown = 0.46 if kind == "kick" else 0.32
	_attack_anim = _attack_dur
	_windup = 0.08
	_pending = "attack"
	_pending_opp = opponent
	_pending_damage = (8.0 if char_id == "papita" else 7.0) if damage < 0.0 else damage
	_pending_knock = (1.08 if char_id == "papita" else 1.0) if knock < 0.0 else knock
	_pending_reach = (2.25 if char_id == "papita" else 2.0) if reach < 0.0 else reach


func _release_attack(opponent: Node3D, amt: float) -> void:
	# Toque corto = jab en combo de 3 puñetazos; mantener = smash cargado.
	if amt <= 0.02:
		_jab_stage = _jab_stage + 1 if _jab_window > 0.0 else 1
		if _jab_stage > 3:
			_jab_stage = 1
		_jab_window = 0.55
		var dmg: float = [4.0, 5.0, 7.5][_jab_stage - 1]
		var knk: float = [0.72, 0.82, 1.18][_jab_stage - 1]
		_try_attack(opponent, dmg, knk, 2.15,
				"punch" if _jab_stage % 2 == 1 else "punch2")
		attack_cooldown = 0.24 if _jab_stage < 3 else 0.4
	else:
		var base_dmg := 8.0 if char_id == "papita" else 7.0
		# Smash cargado = patada fuerte con la pierna extendida.
		_try_attack(opponent, base_dmg + 15.0 * amt, 1.05 + 0.95 * amt,
				2.15 + 0.55 * amt, "kick")
		if game != null and game.has_method("spawn_charge_spark"):
			game.spawn_charge_spark(position + facing_dir * 1.2 + Vector3(0, 1.1, 0),
					Color(1.0, 0.9, 0.35), 1.0)


func _try_aerial(opponent: Node3D) -> void:
	# Aéreo diferenciado: patada voladora con la pierna extendida.
	_try_attack(opponent, 9.0, 1.12, 2.15, "aerial")
	velocity.y = maxf(velocity.y, 1.0)


func _start_dodge(move_dir: Vector3) -> void:
	dodge_timer = 0.38
	dodge_cooldown = 0.62
	_dodge_dir = move_dir.normalized()
	facing_dir = _dodge_dir
	invuln = maxf(invuln, 0.32)
	if not on_ground:
		_air_dodge_used = true
		velocity.y = maxf(velocity.y, 2.0)
	if game != null and game.has_method("spawn_dust"):
		game.spawn_dust(position, 0.9)


func _break_shield() -> void:
	shielding = false
	shield_health = 0.0
	shield_broken_timer = 2.2
	_charging = false
	charge_amount = 0.0
	velocity = Vector3.ZERO
	if game != null and game.has_method("spawn_hit_spark"):
		game.spawn_hit_spark(position + Vector3(0, 1.3, 0), Color(0.6, 0.85, 1.0))
	if game != null and game.has_method("show_banner_text"):
		game.show_banner_text("¡ESCUDO ROTO!", 0.9)
	if game != null and game.has_method("play_sfx"):
		game.play_sfx("shield_break")


func _try_grab(opponent: Node3D) -> void:
	_grab_cooldown = 0.75
	_attack_anim = 0.3
	if opponent == null or not is_instance_valid(opponent):
		return
	if opponent.invuln > 0.0 or opponent.respawn_timer > 0.0 or opponent.dead \
			or opponent.dodge_timer > 0.0 or opponent.ledge_timer > 0.0:
		return
	var to_opp: Vector3 = opponent.position - position
	var dy := to_opp.y
	to_opp.y = 0.0
	if to_opp.length() > 2.0 or absf(dy) > 1.6:
		return
	var dir3 := to_opp.normalized() if to_opp.length() > 0.05 else facing_dir
	if to_opp.length() > 0.85 and dir3.dot(facing_dir) < 0.1:
		return
	facing_dir = dir3
	grabbing = opponent
	_grab_age = 0.0
	opponent.grabbed_by = self
	grab_timer = clampf(0.75 + opponent.percent * 0.011, 0.75, 2.0)
	opponent.grab_timer = grab_timer
	opponent.shielding = false
	opponent._charging = false
	opponent.velocity = Vector3.ZERO
	if game != null and game.has_method("spawn_dust"):
		game.spawn_dust(opponent.position, 0.7)


func _throw_grabbed(move_dir: Vector3) -> void:
	if grabbing == null or not is_instance_valid(grabbing):
		grabbing = null
		return
	var victim := grabbing
	grabbing = null
	victim.grabbed_by = null
	var back := absf(move_dir.x) > 0.35 and signf(move_dir.x) != signf(facing_dir.x)
	var dir3 := Vector3(signf(move_dir.x), 0, 0) if absf(move_dir.x) > 0.35 else facing_dir
	facing_dir = dir3
	facing = 1 if dir3.x >= 0.0 else -1
	_attack_anim = 0.36
	attack_cooldown = maxf(attack_cooldown, 0.35)
	# El lanzamiento hacia atrás es el fuerte, como en Smash 64.
	victim.take_hit(10.0 if back else 8.0, dir3, 1.38 if back else 1.18, self)


func _try_recovery(move_dir: Vector3) -> void:
	# Up-B: tercer salto con impulso, una vez hasta tocar suelo/borde.
	recovery_used = true
	recovery_timer = 0.85
	special_cooldown = 0.7
	_special_anim = 0.5
	var dir3 := move_dir.normalized() if move_dir.length() > 0.25 else facing_dir
	facing_dir = dir3
	velocity.x = dir3.x * 6.5
	velocity.z = dir3.z * 6.5
	velocity.y = 16.5
	jumps_left = 0
	invuln = maxf(invuln, 0.18)
	if game != null and game.has_method("spawn_trail"):
		game.spawn_trail(position + Vector3(0, 0.8, 0), accent, 0.7)


func _try_final(opponent: Node3D) -> void:
	final_ready = false
	special_cooldown = 1.2
	_special_anim = 0.7
	if game != null and game.has_method("activate_final"):
		game.activate_final(self, opponent)


func _try_special(opponent: Node3D) -> void:
	if special_cooldown > 0.0 or game == null:
		return
	_special_anim = 0.42
	_windup = 0.12
	_pending_opp = opponent
	if char_id == "papita":
		special_cooldown = 1.5
		_pending = "roll" # se encoge (anticipación) y luego rueda
	elif char_id == "mexican":
		special_cooldown = 1.0 # jalapeño picante
		_pending = "special"
	elif char_id == "sidra":
		special_cooldown = 1.25 # chorro de sidra escanciado
		_pending = "special"
	else:
		special_cooldown = 1.15
		_pending = "special"


func _resolve_pending() -> void:
	var kind := _pending
	var opponent := _pending_opp
	_pending = ""
	_pending_opp = null
	if kind == "attack":
		if opponent == null or not is_instance_valid(opponent):
			return
		var to_opp: Vector3 = opponent.position - position
		var dy := to_opp.y
		to_opp.y = 0.0
		var dist := to_opp.length()
		var reach := _pending_reach
		if game != null and game.has_method("on_attack_swing"):
			game.on_attack_swing(self, _pending_damage, reach)
		if dist < reach and absf(dy) < 1.8:
			var dir3 := to_opp.normalized() if dist > 0.05 else facing_dir
			if dist < 0.85 or dir3.dot(facing_dir) > 0.25:
				facing_dir = dir3
				facing = 1 if dir3.x >= 0.0 else -1
				opponent.take_hit(_pending_damage, dir3, _pending_knock, self)
	elif kind == "special":
		if game != null:
			game.spawn_projectile(self, opponent)
	elif kind == "roll":
		_special_anim = 0.62
		_roll_timer = 0.62
		_roll_hit_done = false
		_roll_dir = facing_dir
		if opponent != null and is_instance_valid(opponent):
			var to_o: Vector3 = opponent.position - position
			to_o.y = 0.0
			if to_o.length() > 0.05 and to_o.length() < 7.0:
				_roll_dir = to_o.normalized()
				facing_dir = _roll_dir
				facing = 1 if _roll_dir.x >= 0.0 else -1
		velocity.y = maxf(velocity.y, 2.2)


## Recibe un golpe: sube el porcentaje y sale despedido tanto más lejos
## cuanto mayor sea el porcentaje acumulado. Devuelve true si impactó.
func take_hit(damage: float, dir: Vector3, knock_scale: float,
		attacker: Node3D = null) -> bool:
	if invuln > 0.0 or respawn_timer > 0.0 or dead or dodge_timer > 0.0 \
			or ledge_timer > 0.0:
		return false
	if shielding:
		# El escudo bloquea: sin % y casi sin empuje. Escudando te plantas
		# y nunca sales de la plataforma por un golpe bloqueado (el agarre
		# sigue siendo el castigo que atraviesa el escudo).
		shield_health -= damage * 2.4 + knock_scale * 7.0
		shield_stun = 0.20
		var bd := dir
		bd.y = 0.0
		bd = bd.normalized() if bd.length() > 0.05 else Vector3.RIGHT
		velocity.x = bd.x * 0.55
		velocity.z = bd.z * 0.55
		velocity.y = 0.0
		_flash = 0.10
		if game != null and game.has_method("spawn_block_spark"):
			game.spawn_block_spark(position + Vector3(0, 1.2, 0))
		if game != null and game.has_method("on_block"):
			game.on_block(attacker, self, damage, knock_scale)
		if shield_health <= 0.0:
			_break_shield()
		return true
	percent = minf(999.0, percent + damage)
	# Knockback: suave a % bajo/medio (enlaza combos, no te manda
	# volando), pero escala fuerte pasado el 80%: a 150% un golpe
	# normal ya lanza fuera y a 200% cualquier golpe es KO, como en
	# Smash. Antes crecía tan despacio que el rival aguantaba al 300%.
	var over := maxf(0.0, percent - 80.0)
	var kb := (3.1 + percent * 0.06 + over * 0.14) * knock_scale
	var d := dir
	d.y = 0.0
	d.z = 0.0
	d = d.normalized() if d.length() > 0.05 else Vector3.RIGHT
	velocity.x = d.x * kb
	velocity.z = d.z * kb
	velocity.y = (2.5 + percent * 0.035 + over * 0.045) * knock_scale
	hitstun = minf(0.34 + percent * 0.0045, 1.25) # a % bajo enlaza combos
	_roll_timer = 0.0
	_windup = 0.0
	_charging = false
	charge_amount = 0.0
	shielding = false
	recovery_used = false # recibir un golpe devuelve el Up-B, como en Smash
	recovery_timer = 0.0
	if grabbing != null and is_instance_valid(grabbing):
		grabbing.grabbed_by = null
	grabbing = null
	_pending = "" # te cortan la anticipación
	_bounce_done = false
	_recoil = 0.28
	_recoil_dir = d
	on_ground = false
	jumps_left = mini(jumps_left, 1)
	_flash = 0.18
	if game != null:
		game.spawn_hit_spark(position + Vector3(0.0, 1.1, 0.0), accent)
		if game.has_method("on_hit"):
			game.on_hit(attacker, self, damage, knock_scale)
	return true


func _animate(delta: float, move_dir: Vector3) -> void:
	if model == null:
		return
	# Orientación 3D: el modelo mira hacia +Z, así que giramos a facing_dir.
	var target_rot := atan2(facing_dir.x, facing_dir.z)
	model.rotation.y = lerp_angle(model.rotation.y, target_rot, minf(1.0, delta * 14.0))

	var hspeed := Vector2(velocity.x, velocity.z).length()
	var moving := on_ground and hspeed > 0.6
	if moving:
		_walk_time += delta * 11.0
	var bob := absf(sin(_walk_time)) * 0.1 if moving else sin(Time.get_ticks_msec() * 0.003) * 0.035
	body_root.position.y = bob
	body_root.position.z = 0.0
	_squash = maxf(0.0, _squash - delta)
	var squash_k := sin(clampf(_squash / 0.2, 0.0, 1.0) * PI) * 0.26
	var stretch := clampf(absf(velocity.y) * 0.009, 0.0, 0.16) if not on_ground else 0.0
	if _jump_stretch > 0.0:
		stretch += sin(clampf(_jump_stretch / 0.18, 0.0, 1.0) * PI) * 0.2
	# Anticipación: se encoge/echa atrás antes de golpear o lanzar.
	var wind := 0.0
	if _windup > 0.0:
		wind = 1.0 - clampf(_windup / 0.12, 0.0, 1.0)
		squash_k += wind * 0.14
	body_root.scale = Vector3(1.0 + squash_k - stretch * 0.5, 1.0 - squash_k + stretch, 1.0 + squash_k * 0.6)
	# Inclinación por aceleración/frenado, relativa a donde mira.
	var hvel := Vector3(velocity.x, 0, velocity.z)
	var accel := (hvel - _prev_hvel) / maxf(delta, 0.001)
	_prev_hvel = hvel
	var side := Vector3(-facing_dir.z, 0, facing_dir.x)
	var lean_target := Vector2(
			clampf(accel.dot(side) * 0.006, -0.3, 0.3),
			clampf(hspeed * 0.018 + accel.dot(facing_dir) * 0.005, -0.22, 0.34))
	_lean = _lean.lerp(lean_target, minf(1.0, delta * 8.0))
	body_root.rotation.x = _lean.y - wind * 0.28
	body_root.rotation.z = _lean.x
	# Nada de cabezazos: todos golpean con puñetazos y patadas (abajo).
	if _attack_anim > 0.0 and _windup <= 0.0 and _attack_kind == "kick":
		var kt := clampf(1.0 - _attack_anim / _attack_dur, 0.0, 1.0)
		body_root.rotation.x -= sin(kt * PI) * 0.22 # se echa atrás al patear
	# Recoil: torso/cabeza se echan hacia atrás al recibir el golpe.
	if _recoil > 0.0:
		var rk := sin(clampf(_recoil / 0.28, 0.0, 1.0) * PI)
		var back := -_recoil_dir
		body_root.rotation.x += rk * 0.42 * back.dot(facing_dir)
		body_root.rotation.z += rk * 0.42 * back.dot(side)
		body_root.position.z -= rk * 0.14
	# Giro al salir despedido, proporcional al % (tumble en el aire).
	if hitstun > 0.0 and not on_ground and percent >= 45.0 and _roll_timer <= 0.0:
		_spin_angle += delta * clampf(percent * 0.045, 2.0, 9.0)
		body_root.rotation.x += sin(_spin_angle) * 0.85
		body_root.rotation.z += cos(_spin_angle) * 0.45
	elif on_ground:
		_spin_angle = 0.0
	if _roll_timer > 0.0:
		# Rodando como una patata: giro completo y cuerpo encogido.
		var rt := 1.0 - _roll_timer / 0.62
		body_root.rotation.x = -rt * TAU * 1.6
		body_root.position.y = -0.25 + absf(sin(rt * PI * 3.0)) * 0.12
		body_root.scale = Vector3(0.92, 0.92, 0.92)
	elif char_id == "papita":
		body_root.rotation.z = sin(_walk_time) * 0.06 if moving else 0.0
	if leg_r != null and leg_l != null:
		var leg_swing := sin(_walk_time) * 0.85 if moving else 0.0
		if not on_ground and hitstun <= 0.0:
			leg_swing = 0.45
		if _roll_timer > 0.0:
			leg_swing = 1.2
		leg_r.rotation.x = leg_swing
		leg_l.rotation.x = -leg_swing
		leg_r.position.z = 0.02
		if _charging:
			leg_r.rotation.x = 0.85 # pierna atrás cargando la patada smash
		elif _attack_anim > 0.0 and _attack_kind in ["kick", "aerial"]:
			if _windup > 0.0:
				leg_r.rotation.x = 0.9
			else:
				var kt2 := clampf(1.0 - _attack_anim / _attack_dur, 0.0, 1.0)
				var ext := sin(kt2 * PI)
				leg_r.rotation.x = -1.55 * ext # patada con la pierna extendida
				leg_r.position.z = 0.02 + ext * 0.35
				leg_l.rotation.x = 0.35 * ext
	if _cape != null:
		if char_id == "papita":
			# La capa roja del dibujo ondea al correr, saltar y rodar.
			var flutter := sin(Time.get_ticks_msec() * 0.009 + _walk_time * 0.7)
			_cape.rotation.x = 0.10 + flutter * 0.07 + clampf(hspeed * 0.035, 0.0, 0.38)
			_cape.rotation.z = sin(Time.get_ticks_msec() * 0.007) * 0.045
			_cape.position.y = 0.60 + flutter * 0.025
			if _roll_timer > 0.0:
				_cape.rotation.x += sin(Time.get_ticks_msec() * 0.025) * 0.18
		else:
			_cape.rotation.x = 0.16 + sin(Time.get_ticks_msec() * 0.006) * 0.12 + clampf(hspeed * 0.03, 0.0, 0.35)
	if _partner != null:
		# El nacho sigue al taco con un pequeño retraso (dúo tipo Ice
		# Climbers simplificado: un solo %, vidas y escudo para los dos).
		var back := -float(facing)
		var target := Vector3(back * 1.02, absf(sin(_walk_time - 0.9)) * 0.12 if moving else 0.0, 0.38)
		_partner.position = _partner.position.lerp(target, minf(1.0, delta * 7.0))
		_partner.rotation.y = lerp_angle(_partner.rotation.y, atan2(facing_dir.x, facing_dir.z), minf(1.0, delta * 10.0))
		_partner.visible = model.visible and respawn_timer <= 0.0
		var pswing := sin(_walk_time - 0.9) * 0.8 if moving else 0.1
		if _partner_arm_r != null:
			_partner_arm_r.rotation.x = pswing
			_partner_arm_l.rotation.x = -pswing
			_partner_leg_r.rotation.x = -pswing
			_partner_leg_l.rotation.x = pswing
	if _shadow_blob != null:
		var ground_y := -50.0
		for p in platforms:
			var c: Vector2 = p.center
			if Vector2(position.x, position.z).distance_to(c) <= p.radius + 0.25 and p.top <= position.y + 0.05:
				ground_y = maxf(ground_y, p.top)
		if ground_y > -49.0:
			_shadow_blob.visible = true
			_shadow_blob.position = Vector3(0, ground_y - position.y + 0.03, 0)
			var h := clampf(position.y - ground_y, 0.0, 6.0)
			var sc := clampf(1.0 - h * 0.09, 0.45, 1.0)
			_shadow_blob.scale = Vector3(sc, 0.12, sc)
		else:
			_shadow_blob.visible = false

	# Brazos: balanceo al andar, puñetazo al atacar, lanzamiento en el especial.
	var swing := sin(_walk_time) * 0.7 if moving else 0.12
	var arm_r_rot := swing
	var arm_l_rot := -swing
	arm_r.position.z = 0.02
	if _attack_anim > 0.0 and _attack_kind in ["punch", "punch2"]:
		if _windup > 0.0:
			arm_r_rot = 0.95 # anticipación: brazo atrás
		else:
			var t := clampf(1.0 - _attack_anim / _attack_dur, 0.0, 1.0)
			var ext2 := sin(t * PI)
			if _attack_kind == "punch2":
				arm_l_rot = -1.62 * ext2 # segundo puñetazo, con el otro brazo
				arm_r_rot = 0.55 * ext2
			else:
				arm_r_rot = -1.62 * ext2 # puñetazo: brazo extendido hacia el rival
				arm_r.position.z = 0.02 + ext2 * 0.42
				arm_l_rot = 0.55 * ext2
	if _special_anim > 0.0 and _roll_timer <= 0.0:
		if _windup > 0.0:
			arm_r_rot = 1.1
			arm_l_rot = -0.5
		else:
			var t2 := clampf(1.0 - _special_anim / 0.3, 0.0, 1.0)
			arm_r_rot = -sin(t2 * PI) * 2.6 # lanzamiento por encima de la cabeza
			arm_l_rot = sin(t2 * PI) * 0.8
	if not on_ground and hitstun <= 0.0:
		arm_r_rot = -0.7
		arm_l_rot = 0.7
	if hitstun > 0.0:
		arm_r_rot = -2.4
		arm_l_rot = 2.4
	arm_r.rotation.x = arm_r_rot
	arm_l.rotation.x = arm_l_rot

	# Parpadeo de invulnerabilidad y "pop" al recibir un golpe.
	if invuln > 0.0:
		model.visible = int(Time.get_ticks_msec() / 110) % 2 == 0
	else:
		model.visible = true
	var pop := 1.3 + _flash * 0.9
	model.scale = Vector3.ONE * pop
	# Magullado según %: tinte rojizo progresivo + destello al impactar.
	var bruise := clampf((percent - 35.0) / 110.0, 0.0, 1.0)
	var flash_v := clampf(_flash * 3.0, 0.0, 1.0)
	if absf(bruise - _last_bruise) > 0.01 or absf(flash_v - _last_flash) > 0.02:
		_last_bruise = bruise
		_last_flash = flash_v
		for m in _mats:
			(m as ShaderMaterial).set_shader_parameter("bruise", bruise)
			(m as ShaderMaterial).set_shader_parameter("flash", flash_v)
	# Burbuja de escudo: encoge según se desgasta y parpadea al límite.
	if _shield_bubble != null:
		_shield_bubble.visible = shielding
		if shielding:
			var bs := lerpf(0.72, 1.12, clampf(shield_health / 100.0, 0.0, 1.0))
			if shield_health < 28.0:
				bs *= 0.94 + 0.06 * sin(Time.get_ticks_msec() * 0.03)
			_shield_bubble.scale = Vector3.ONE * bs
			_shield_bubble.position.y = 1.25
	# Brillo de carga smash / aura dorada de Final Smash listo.
	if _charge_glow != null:
		_charge_glow.visible = _charging and charge_amount > 0.02
		if _charge_glow.visible:
			var cs := 0.8 + charge_amount * 0.9 + sin(Time.get_ticks_msec() * 0.04) * 0.06
			_charge_glow.scale = Vector3.ONE * cs
			body_root.position.x = randf_range(-1.0, 1.0) * 0.035 * charge_amount
		else:
			body_root.position.x = 0.0
	if _final_aura != null:
		_final_aura.visible = final_ready
		if final_ready:
			_final_aura.rotation.y += delta * 2.6
			var fs2 := 1.0 + sin(Time.get_ticks_msec() * 0.012) * 0.08
			_final_aura.scale = Vector3(fs2, 1.0, fs2)
	if _stars != null:
		_stars.visible = (percent >= 80.0 or shield_broken_timer > 0.0) and respawn_timer <= 0.0
		if _stars.visible:
			_stars.rotation.y += delta * 4.5
			var stars_y := 3.78 if char_id == "papita" else 2.35
			_stars.position.y = stars_y + sin(Time.get_ticks_msec() * 0.008) * 0.07


# ---------------------------------------------------------------- modelos --

var _mat_cache := {}
static var _rim_shader: Shader

func _mat(color: Color) -> ShaderMaterial:
	# Rim light barato (fresnel) + tinte de magullado, sin efectos caros.
	# Shader y materiales compartidos por color dentro del luchador.
	if _mat_cache.has(color):
		return _mat_cache[color]
	if _rim_shader == null:
		_rim_shader = Shader.new()
		_rim_shader.code = RIM_SHADER
	var m := ShaderMaterial.new()
	m.shader = _rim_shader
	m.set_shader_parameter("albedo", color)
	var rim := accent.lerp(Color(0.75, 0.88, 1.0), 0.55)
	m.set_shader_parameter("rim_color", rim)
	m.set_shader_parameter("rim_strength", 0.5)
	_mats.append(m)
	_mat_cache[color] = m
	return m


func _add(parent: Node3D, mesh: Mesh, pos: Vector3, color: Color,
		rot := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	mi.material_override = _mat(color)
	parent.add_child(mi)
	return mi


func _sphere(r: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 14
	s.rings = 10
	return s


func _box(size: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = size
	return b


func _capsule(r: float, h: float) -> CapsuleMesh:
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = h
	c.radial_segments = 10
	return c


func _cylinder(r_top: float, r_bottom: float, h: float) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = r_top
	c.bottom_radius = r_bottom
	c.height = h
	c.radial_segments = 12
	return c


func _torus(inner: float, outer: float) -> TorusMesh:
	var t := TorusMesh.new()
	t.inner_radius = inner
	t.outer_radius = outer
	t.rings = 16
	t.ring_segments = 8
	return t


func _build_name_label() -> void:
	var label := Label3D.new()
	_name_label = label
	label.text = display_name
	label.font_size = 72
	label.pixel_size = 0.0085
	label.position = Vector3(0.0, 5.0 if char_id == "papita" else 3.35, 0.0)
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.modulate = Color.WHITE
	label.outline_size = 14
	label.outline_modulate = Color(0.08, 0.08, 0.2, 0.9)
	add_child(label)


func set_golden_boss() -> void:
	# Jefe final original: versión gigante y dorada (sin assets externos).
	is_boss = true
	display_name = "Super Papita Dorado"
	if _name_label != null:
		_name_label.text = display_name
		_name_label.modulate = Color(1.0, 0.85, 0.3)
	accent = Color(1.0, 0.78, 0.2)
	if model != null:
		model.scale = Vector3.ONE * 1.82
	for color in _mat_cache.keys():
		var m: ShaderMaterial = _mat_cache[color]
		m.set_shader_parameter("albedo", (color as Color).lerp(Color(0.98, 0.76, 0.22), 0.62))
		m.set_shader_parameter("rim_color", Color(1.0, 0.85, 0.3))
		m.set_shader_parameter("rim_strength", 0.85)


func _build_model() -> void:
	_shadow_blob = MeshInstance3D.new()
	var blob_mesh := SphereMesh.new()
	blob_mesh.radius = 0.62
	blob_mesh.height = 1.24
	blob_mesh.radial_segments = 20
	blob_mesh.rings = 10
	_shadow_blob.mesh = blob_mesh
	var blob_mat := StandardMaterial3D.new()
	blob_mat.albedo_color = Color(0.05, 0.12, 0.05, 0.42)
	blob_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	blob_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_shadow_blob.material_override = blob_mat
	_shadow_blob.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_shadow_blob)
	model = Node3D.new()
	add_child(model)
	body_root = Node3D.new()
	model.add_child(body_root)
	if char_id == "banana":
		_build_banana(body_root)
	elif char_id == "papita":
		_build_papita(body_root)
	elif char_id == "mexican":
		_build_mexican(body_root)
	elif char_id == "sidra":
		_build_sidra(body_root)
	else:
		_build_faba(body_root)
	# Estrellas de magullado sobre la cabeza (visibles a % alto).
	_stars = Node3D.new()
	_stars.position = Vector3(0, 3.78 if char_id == "papita" else 2.35, 0)
	_stars.visible = false
	add_child(_stars)
	for i in 3:
		var st := MeshInstance3D.new()
		var sm := SphereMesh.new()
		sm.radius = 0.15
		sm.height = 0.3
		sm.radial_segments = 6
		sm.rings = 4
		st.mesh = sm
		var a := float(i) / 3.0 * TAU
		st.position = Vector3(cos(a) * 0.52, sin(a * 2.0) * 0.08, sin(a) * 0.52)
		st.scale = Vector3(1.6, 0.45, 0.45)
		var stm := StandardMaterial3D.new()
		stm.albedo_color = Color(1.0, 0.85, 0.2)
		stm.emission_enabled = true
		stm.emission = Color(1.0, 0.75, 0.15)
		stm.emission_energy_multiplier = 1.8
		stm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		st.material_override = stm
		st.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_stars.add_child(st)

	_build_smash_visuals()


func _make_bubble(color: Color, radius: float) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 24
	mesh.rings = 16
	mi.mesh = mesh
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.emission_enabled = true
	m.emission = Color(color.r, color.g, color.b)
	m.emission_energy_multiplier = 0.9
	m.no_depth_test = false
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.visible = false
	add_child(mi)
	return mi


func _build_smash_visuals() -> void:
	_shield_bubble = _make_bubble(Color(0.45, 0.75, 1.0, 0.34), 1.28)
	_shield_bubble.position.y = 1.25
	_charge_glow = _make_bubble(Color(1.0, 0.88, 0.3, 0.30), 1.05)
	_charge_glow.position.y = 1.2
	_final_aura = MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.95
	torus.outer_radius = 1.18
	torus.rings = 36
	torus.ring_segments = 8
	_final_aura.mesh = torus
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1.0, 0.85, 0.25, 0.85)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.emission_enabled = true
	m.emission = Color(1.0, 0.78, 0.2)
	m.emission_energy_multiplier = 2.0
	_final_aura.material_override = m
	_final_aura.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_final_aura.position.y = 0.16
	_final_aura.visible = false
	add_child(_final_aura)


func _build_arms(parent: Node3D, sleeve: Color, glove: Color, y: float, spread: float) -> void:
	arm_r = Node3D.new()
	arm_r.position = Vector3(spread, y, 0.0)
	parent.add_child(arm_r)
	_add(arm_r, _capsule(0.11, 0.55), Vector3(0.08, -0.26, 0.0), sleeve, Vector3(0, 0, -0.25))
	_add(arm_r, _sphere(0.16), Vector3(0.16, -0.55, 0.0), glove)
	arm_l = Node3D.new()
	arm_l.position = Vector3(-spread, y, 0.0)
	parent.add_child(arm_l)
	_add(arm_l, _capsule(0.11, 0.55), Vector3(-0.08, -0.26, 0.0), sleeve, Vector3(0, 0, 0.25))
	_add(arm_l, _sphere(0.16), Vector3(-0.16, -0.55, 0.0), glove)


func _build_face(parent: Node3D, eye_y: float, eye_z: float, spread: float) -> void:
	for s in [-1.0, 1.0]:
		_add(parent, _sphere(0.105), Vector3(s * spread, eye_y, eye_z), Color.WHITE)
		_add(parent, _sphere(0.055), Vector3(s * spread, eye_y, eye_z + 0.075), Color(0.08, 0.08, 0.14))
		var glint := _add(parent, _sphere(0.022), Vector3(s * spread + 0.025, eye_y + 0.035, eye_z + 0.125), Color.WHITE)
		var gm := StandardMaterial3D.new()
		gm.albedo_color = Color.WHITE
		gm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		gm.emission_enabled = true
		gm.emission = Color.WHITE
		gm.emission_energy_multiplier = 1.5
		glint.material_override = gm
		# Mejillas rosadas.
		_add(parent, _sphere(0.085), Vector3(s * (spread + 0.17), eye_y - 0.17, eye_z - 0.02),
				Color(1.0, 0.62, 0.6), Vector3.ZERO, Vector3(1, 0.7, 0.45))


func _build_banana(parent: Node3D) -> void:
	var yellow := Color(1.0, 0.83, 0.12)
	var yellow_dark := Color(0.93, 0.7, 0.08)
	var red := Color(0.85, 0.14, 0.16)
	var blue := Color(0.13, 0.3, 0.85)

	# Capa roja de superhéroe.
	_cape = _add(parent, _box(Vector3(0.78, 1.25, 0.07)), Vector3(-0.08, 0.95, -0.36), red,
			Vector3(0.16, 0, 0.05))
	# Cuerpo: plátano curvado hecho con esferas en arco.
	var points := [
		Vector3(-0.30, 0.38, 0), Vector3(-0.22, 0.72, 0), Vector3(-0.08, 1.05, 0),
		Vector3(0.10, 1.36, 0), Vector3(0.30, 1.62, 0),
	]
	var radii := [0.24, 0.33, 0.37, 0.34, 0.25]
	for i in points.size():
		_add(parent, _sphere(radii[i]), points[i], yellow, Vector3.ZERO, Vector3(1, 1.18, 0.92))
	# Arista del plátano y punta marrón.
	_add(parent, _capsule(0.07, 1.15), Vector3(-0.02, 1.0, 0.30), yellow_dark, Vector3(0, 0, -0.32))
	_add(parent, _cylinder(0.03, 0.09, 0.3), Vector3(0.44, 1.86, 0), Color(0.4, 0.25, 0.1),
			Vector3(0, 0, -0.7))
	# Antifaz rojo y cara.
	_add(parent, _box(Vector3(0.58, 0.2, 0.1)), Vector3(0.12, 1.42, 0.27), red, Vector3(0, 0, 0.1))
	_build_face(parent, 1.42, 0.33, 0.15)
	_add(parent, _torus(0.07, 0.13), Vector3(0.12, 1.22, 0.34), Color(0.45, 0.2, 0.1), Vector3(0.3, 0, PI))
	# Emblema azul en el pecho y cinturón.
	_add(parent, _sphere(0.17), Vector3(0.02, 1.02, 0.32), blue, Vector3.ZERO, Vector3(1, 1, 0.4))
	_add(parent, _torus(0.26, 0.37), Vector3(-0.14, 0.62, 0), blue, Vector3(PI / 2.0, 0, 0.15))
	# Brazos con guantes blancos y botas rojas.
	_build_arms(parent, yellow, Color.WHITE, 1.22, 0.42)
	leg_r = Node3D.new()
	leg_r.position = Vector3(0.06, 0.42, 0.02)
	parent.add_child(leg_r)
	_add(leg_r, _capsule(0.1, 0.34), Vector3(0, -0.18, 0), blue)
	_add(leg_r, _box(Vector3(0.24, 0.15, 0.38)), Vector3(0, -0.34, 0.07), red)
	leg_l = Node3D.new()
	leg_l.position = Vector3(-0.30, 0.42, 0.02)
	parent.add_child(leg_l)
	_add(leg_l, _capsule(0.1, 0.34), Vector3(0, -0.18, 0), blue)
	_add(leg_l, _box(Vector3(0.24, 0.15, 0.38)), Vector3(0, -0.34, 0.07), red)


func _build_faba(parent: Node3D) -> void:
	var cream := Color(0.94, 0.87, 0.66)
	var cream_dark := Color(0.82, 0.72, 0.48)
	var green := Color(0.3, 0.68, 0.28)
	var red := Color(0.78, 0.16, 0.14)
	var brown := Color(0.42, 0.27, 0.14)

	# Cuerpo: haba grande y redondeada.
	_add(parent, _sphere(0.58), Vector3(0, 1.02, 0), cream, Vector3(0, 0, 0.08),
			Vector3(0.95, 1.28, 0.78))
	# La "uña" oscura típica de la faba, en un lateral del frente.
	_add(parent, _capsule(0.07, 0.62), Vector3(0.30, 1.05, 0.40), brown, Vector3(0.15, 0, -0.18))
	_add(parent, _capsule(0.05, 0.9), Vector3(-0.38, 1.0, 0.30), cream_dark, Vector3(0, 0, 0.22))
	# Brote verde en la coronilla.
	_add(parent, _cylinder(0.035, 0.05, 0.3), Vector3(-0.05, 1.86, 0), green, Vector3(0, 0, 0.25))
	_add(parent, _sphere(0.2), Vector3(-0.26, 2.02, 0), green, Vector3(0, 0, 0.7),
			Vector3(1.25, 0.45, 0.6))
	_add(parent, _sphere(0.17), Vector3(0.14, 2.06, 0), Color(0.42, 0.8, 0.34),
			Vector3(0, 0, -0.6), Vector3(1.25, 0.45, 0.6))
	# Montera picona asturiana, ladeada.
	_add(parent, _sphere(0.34), Vector3(0.34, 1.72, -0.05), Color(0.12, 0.12, 0.16),
			Vector3(0, 0, -0.35), Vector3(1, 0.62, 1))
	_add(parent, _cylinder(0.02, 0.13, 0.42), Vector3(0.58, 1.88, -0.05),
			Color(0.12, 0.12, 0.16), Vector3(0, 0, -1.15))
	# Cara con bigotón.
	_build_face(parent, 1.38, 0.44, 0.19)
	_add(parent, _sphere(0.09), Vector3(0, 1.24, 0.48), Color(0.95, 0.72, 0.55))
	for s in [-1.0, 1.0]:
		_add(parent, _sphere(0.16), Vector3(s * 0.17, 1.12, 0.44), Color(0.25, 0.16, 0.1),
				Vector3(0, 0, s * -0.45), Vector3(1.35, 0.5, 0.55))
	# Pañuelo rojo al cuello y faja.
	_add(parent, _torus(0.30, 0.44), Vector3(0, 0.72, 0), red, Vector3(PI / 2.0, 0, 0))
	_add(parent, _box(Vector3(0.2, 0.42, 0.06)), Vector3(0.24, 0.48, 0.38), red, Vector3(0.1, 0, -0.2))
	# Brazos con mangas verdes y madreñas (zuecos) marrones.
	_build_arms(parent, green, cream, 1.18, 0.52)
	leg_r = Node3D.new()
	leg_r.position = Vector3(0.22, 0.42, 0.02)
	parent.add_child(leg_r)
	_add(leg_r, _capsule(0.1, 0.3), Vector3(0, -0.17, 0), Color(0.25, 0.2, 0.35))
	_add(leg_r, _box(Vector3(0.26, 0.16, 0.44)), Vector3(0, -0.33, 0.08), brown)
	_add(leg_r, _box(Vector3(0.26, 0.1, 0.12)), Vector3(0, -0.39, -0.1), brown)
	leg_l = Node3D.new()
	leg_l.position = Vector3(-0.22, 0.42, 0.02)
	parent.add_child(leg_l)
	_add(leg_l, _capsule(0.1, 0.3), Vector3(0, -0.17, 0), Color(0.25, 0.2, 0.35))
	_add(leg_l, _box(Vector3(0.26, 0.16, 0.44)), Vector3(0, -0.33, 0.08), brown)
	_add(leg_l, _box(Vector3(0.26, 0.1, 0.12)), Vector3(0, -0.39, -0.1), brown)


func _profile_mesh(points: PackedVector2Array, depth: float) -> ArrayMesh:
	# Extruye un perfil 2D (sentido antihorario visto desde +Z) para obtener
	# formas planas de dibujo con volumen: sombrero, pecho, capa, emblema.
	var tris := Geometry2D.triangulate_polygon(points)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var hz := depth * 0.5
	for i in range(0, tris.size(), 3):
		st.set_normal(Vector3(0, 0, 1))
		for k in [2, 1, 0]:
			var p := points[tris[i + k]]
			st.add_vertex(Vector3(p.x, p.y, hz))
		st.set_normal(Vector3(0, 0, -1))
		for k in 3:
			var p := points[tris[i + k]]
			st.add_vertex(Vector3(p.x, p.y, -hz))
	for i in points.size():
		var a := points[i]
		var b := points[(i + 1) % points.size()]
		var edge := b - a
		var n := Vector3(edge.y, -edge.x, 0).normalized()
		st.set_normal(n)
		st.add_vertex(Vector3(a.x, a.y, hz))
		st.add_vertex(Vector3(b.x, b.y, hz))
		st.add_vertex(Vector3(b.x, b.y, -hz))
		st.add_vertex(Vector3(a.x, a.y, hz))
		st.add_vertex(Vector3(b.x, b.y, -hz))
		st.add_vertex(Vector3(a.x, a.y, -hz))
	return st.commit()


func _rounded_taper_profile(half_w: float, half_h: float,
		top_scale: float, bottom_scale: float) -> PackedVector2Array:
	# Rectángulo redondeado (superelipse) ligeramente estrechado, como el
	# cuerpo-cabeza de patata del dibujo: más alto que ancho.
	var points := PackedVector2Array()
	var segments := 32
	for i in segments:
		var a := TAU * float(i) / float(segments)
		var c := cos(a)
		var s := sin(a)
		var x := signf(c) * pow(absf(c), 0.42) * half_w
		var y := signf(s) * pow(absf(s), 0.42) * half_h
		var taper := lerpf(bottom_scale, top_scale, (y / half_h + 1.0) * 0.5)
		points.append(Vector2(x * taper, y))
	return points


func _build_papita(parent: Node3D) -> void:
	# Super Papita como el dibujo original de Alejandro, SIN aspiradora:
	# sombrero de copa negro alto y ancho arriba, cuerpo-cabeza de patata
	# beige dorada más alto que ancho, ojos cerrados de dos líneas negras,
	# boca grande abierta negra, pecho azul con emblema triangular rojo
	# con la P, capa roja grande de borde ondulado y extremidades de
	# palillo negras con manos y pies azules redondos.
	var potato := Color(0.83, 0.65, 0.35) # beige dorada del dibujo
	var potato_dark := Color(0.78, 0.62, 0.34)
	var black := Color(0.045, 0.045, 0.055)
	var blue := Color(0.05, 0.48, 0.88)
	var red := Color(0.88, 0.08, 0.10)
	var red_dark := Color(0.62, 0.04, 0.07)

	# Capa roja grande tras el cuerpo, visible a ambos lados y con el
	# borde inferior ondulado en picos, como en el dibujo.
	var cape_points := PackedVector2Array([
		Vector2(-1.05, -0.34), Vector2(-0.79, -0.56), Vector2(-0.48, -0.31),
		Vector2(-0.17, -0.58), Vector2(0.13, -0.31), Vector2(0.44, -0.56),
		Vector2(0.74, -0.31), Vector2(1.05, -0.38), Vector2(0.98, 0.46),
		Vector2(0.68, 0.58), Vector2(-0.68, 0.58), Vector2(-0.98, 0.46),
	])
	_cape = _add(parent, _profile_mesh(cape_points, 0.09),
			Vector3(0, 0.60, -0.36), red)
	# Pliegues laterales de la capa, algo más oscuros y girados.
	for s in [-1.0, 1.0]:
		_add(_cape, _box(Vector3(0.34, 1.04, 0.05)),
				Vector3(s * 0.82, -0.04, 0.075), red_dark,
				Vector3(0, s * -0.38, s * 0.05))

	# Cuerpo-cabeza de patata: rectangular redondeado, más alto que ancho
	# y ligeramente estrechado hacia arriba, con manchitas sutiles.
	_add(parent, _profile_mesh(_rounded_taper_profile(0.56, 0.72, 0.92, 1.03), 0.78),
			Vector3(0, 1.55, 0), potato)
	# Sombrero de copa NEGRO: alto, ancho arriba y estrecho en la base,
	# sin ala, apoyado sobre la cabeza.
	var hat_points := PackedVector2Array([
		Vector2(-0.50, -0.34), Vector2(0.50, -0.34),
		Vector2(0.74, 0.34), Vector2(-0.74, 0.34),
	])
	var hat := _add(parent, _profile_mesh(hat_points, 0.82), Vector3(0, 2.52, 0), black)
	# Que el sombrero no deje la cara en sombra: en el dibujo se lee beige.
	hat.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Tapa superior apenas más ancha, para que se lea el borde del sombrero.
	var hat_top := _add(parent, _box(Vector3(1.50, 0.07, 0.84)), Vector3(0, 2.87, 0),
			Color(0.10, 0.10, 0.12))
	hat_top.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Ojos cerrados felices: dos líneas verticales negras, sin ojos blancos.
	for s in [-1.0, 1.0]:
		_add(parent, _capsule(0.038, 0.52), Vector3(s * 0.22, 1.82, 0.405),
				black, Vector3(0, 0, s * -0.06), Vector3(1, 1, 0.45))

	# Boca grande abierta sonriendo: media luna negra en la parte baja
	# de la cara, con el borde superior casi recto.
	var mouth_points := PackedVector2Array()
	mouth_points.append(Vector2(0.27, 0.13))
	mouth_points.append(Vector2(-0.27, 0.13))
	for i in range(1, 13):
		var a := PI * float(i) / 12.0
		mouth_points.append(Vector2(-cos(a) * 0.27, 0.13 - sin(a) * 0.34))
	_add(parent, _profile_mesh(mouth_points, 0.045), Vector3(0.03, 1.34, 0.405), black)

	# Pecho azul bajo la cabeza, en trapecio, sobre la capa.
	var chest_points := PackedVector2Array([
		Vector2(-0.36, -0.28), Vector2(0.36, -0.28),
		Vector2(0.55, 0.28), Vector2(-0.55, 0.28),
	])
	_add(parent, _profile_mesh(chest_points, 0.20), Vector3(0, 0.74, 0.31), blue)
	# Emblema triangular rojo invertido con borde negro y la P dentro.
	var emblem_outline := PackedVector2Array([
		Vector2(0, -0.31), Vector2(0.34, 0.22), Vector2(-0.34, 0.22),
	])
	_add(parent, _profile_mesh(emblem_outline, 0.04), Vector3(0, 0.75, 0.425), black)
	var emblem_points := PackedVector2Array([
		Vector2(0, -0.26), Vector2(0.28, 0.17), Vector2(-0.28, 0.17),
	])
	_add(parent, _profile_mesh(emblem_points, 0.04), Vector3(0, 0.75, 0.45), red)
	var p_label := Label3D.new()
	p_label.text = "P"
	p_label.font_size = 128
	p_label.pixel_size = 0.0028
	p_label.position = Vector3(0, 0.78, 0.485)
	p_label.modulate = black
	parent.add_child(p_label)

	# Brazos de palillo negros finos con manos azules redondas.
	arm_r = Node3D.new()
	arm_r.position = Vector3(0.57, 1.02, 0.02)
	parent.add_child(arm_r)
	_add(arm_r, _cylinder(0.028, 0.028, 0.68), Vector3(0.13, -0.30, 0), black,
			Vector3(0, 0, -0.38))
	_add(arm_r, _sphere(0.14), Vector3(0.26, -0.61, 0), blue)
	arm_l = Node3D.new()
	arm_l.position = Vector3(-0.57, 1.02, 0.02)
	parent.add_child(arm_l)
	_add(arm_l, _cylinder(0.028, 0.028, 0.68), Vector3(-0.13, -0.30, 0), black,
			Vector3(0, 0, 0.38))
	_add(arm_l, _sphere(0.14), Vector3(-0.26, -0.61, 0), blue)

	# Piernas de palillo negras con pies azules ovalados.
	leg_r = Node3D.new()
	leg_r.position = Vector3(0.25, 0.58, 0.02)
	parent.add_child(leg_r)
	_add(leg_r, _cylinder(0.030, 0.030, 0.58), Vector3(0, -0.27, 0), black)
	_add(leg_r, _sphere(0.15), Vector3(0, -0.56, 0.06), blue,
			Vector3.ZERO, Vector3(0.9, 0.62, 1.35))
	leg_l = Node3D.new()
	leg_l.position = Vector3(-0.25, 0.58, 0.02)
	parent.add_child(leg_l)
	_add(leg_l, _cylinder(0.030, 0.030, 0.58), Vector3(0, -0.27, 0), black)
	_add(leg_l, _sphere(0.15), Vector3(0, -0.56, 0.06), blue,
			Vector3.ZERO, Vector3(0.9, 0.62, 1.35))


func _stick_limb(parent: Node3D, pos: Vector3, side: float, hand: Color) -> Node3D:
	# Brazo de palillo negro con mano redonda, como en los dibujos.
	var arm := Node3D.new()
	arm.position = pos
	parent.add_child(arm)
	_add(arm, _cylinder(0.028, 0.028, 0.62), Vector3(side * 0.12, -0.27, 0),
			Color(0.05, 0.05, 0.06), Vector3(0, 0, side * -0.38))
	_add(arm, _sphere(0.13), Vector3(side * 0.24, -0.56, 0), hand)
	return arm


func _stick_leg(parent: Node3D, pos: Vector3, foot: Color) -> Node3D:
	var leg := Node3D.new()
	leg.position = pos
	parent.add_child(leg)
	_add(leg, _cylinder(0.03, 0.03, 0.52), Vector3(0, -0.24, 0),
			Color(0.05, 0.05, 0.06))
	_add(leg, _sphere(0.14), Vector3(0, -0.5, 0.06), foot,
			Vector3.ZERO, Vector3(0.9, 0.6, 1.35))
	return leg


func _drawn_face(parent: Node3D, eye_y: float, eye_z: float, spread: float,
		serious := false) -> void:
	# Cara del dibujo: ojos de dos líneas verticales negras.
	var black := Color(0.05, 0.05, 0.06)
	for s in [-1.0, 1.0]:
		_add(parent, _capsule(0.035, 0.42), Vector3(s * spread, eye_y, eye_z),
				black, Vector3.ZERO, Vector3(1, 1, 0.45))
	if serious:
		# Boca recta y seria de Sidra Man.
		_add(parent, _box(Vector3(0.42, 0.055, 0.04)),
				Vector3(0, eye_y - 0.42, eye_z), black)
	else:
		# Sonrisa abierta: media luna negra.
		var mouth := PackedVector2Array()
		mouth.append(Vector2(0.24, 0.1))
		mouth.append(Vector2(-0.24, 0.1))
		for i in range(1, 11):
			var a := PI * float(i) / 10.0
			mouth.append(Vector2(-cos(a) * 0.24, 0.1 - sin(a) * 0.28))
		_add(parent, _profile_mesh(mouth, 0.04),
				Vector3(0, eye_y - 0.38, eye_z), black)


func _build_mexican(parent: Node3D) -> void:
	# Mexican Bros del dibujo: taco semicircular con borde ondulado y
	# sonrisa (el principal) y nacho triangular que le sigue detrás.
	var tortilla := Color(0.96, 0.78, 0.42)
	var tortilla_dark := Color(0.88, 0.64, 0.3)
	var black := Color(0.05, 0.05, 0.06)
	# Taco: semicírculo extruido.
	var taco := PackedVector2Array()
	taco.append(Vector2(-0.72, 0.0))
	for i in range(1, 16):
		var a := PI - PI * float(i) / 15.0
		taco.append(Vector2(cos(a) * 0.72, sin(a) * 0.78))
	taco.append(Vector2(0.72, 0.0))
	_add(parent, _profile_mesh(taco, 0.52), Vector3(0, 0.62, 0), tortilla)
	# Borde ondulado de relleno: lechuga, tomate y queso asomando.
	var fill_colors := [Color(0.35, 0.78, 0.3), Color(0.9, 0.22, 0.16),
			Color(1.0, 0.78, 0.2), Color(0.35, 0.78, 0.3)]
	for i in 9:
		var a := PI - PI * float(i) / 8.0
		_add(parent, _sphere(0.15),
				Vector3(cos(a) * 0.7, 0.62 + sin(a) * 0.78, 0.05),
				fill_colors[i % fill_colors.size()],
				Vector3.ZERO, Vector3(1.15, 0.8, 0.9))
	# Manchitas tostadas de la tortilla.
	for pos in [Vector3(-0.42, 0.82, 0.27), Vector3(0.45, 0.95, 0.27),
			Vector3(0.1, 0.72, 0.27)]:
		_add(parent, _sphere(0.09), pos, tortilla_dark,
				Vector3.ZERO, Vector3(1, 0.8, 0.3))
	_drawn_face(parent, 1.12, 0.28, 0.2)
	arm_r = _stick_limb(parent, Vector3(0.66, 0.85, 0.02), 1.0, Color(0.9, 0.22, 0.16))
	arm_l = _stick_limb(parent, Vector3(-0.66, 0.85, 0.02), -1.0, Color(0.35, 0.78, 0.3))
	leg_r = _stick_leg(parent, Vector3(0.3, 0.56, 0.02), black)
	leg_l = _stick_leg(parent, Vector3(-0.3, 0.56, 0.02), black)
	# Nacho: triángulo con sonrisa, nodo aparte que sigue con retraso.
	_partner = Node3D.new()
	_partner.position = Vector3(-1.02, 0, 0.38)
	add_child(_partner)
	var nacho := PackedVector2Array([
		Vector2(-0.55, 0.0), Vector2(0.55, 0.0), Vector2(0.05, 1.05)])
	_add(_partner, _profile_mesh(nacho, 0.34), Vector3(0, 0.52, 0),
			Color(0.98, 0.82, 0.45))
	for pos in [Vector3(-0.2, 0.72, 0.18), Vector3(0.22, 0.9, 0.18),
			Vector3(0.02, 1.18, 0.18)]:
		_add(_partner, _sphere(0.07), pos, tortilla_dark,
				Vector3.ZERO, Vector3(1, 0.8, 0.3))
	# Un poco de salsa roja en la punta.
	_add(_partner, _sphere(0.16), Vector3(0.05, 1.52, 0),
			Color(0.88, 0.16, 0.12), Vector3.ZERO, Vector3(1, 0.75, 0.8))
	_drawn_face(_partner, 1.02, 0.19, 0.16)
	_partner_arm_r = _stick_limb(_partner, Vector3(0.48, 0.78, 0.02), 1.0, Color(1.0, 0.78, 0.2))
	_partner_arm_l = _stick_limb(_partner, Vector3(-0.48, 0.78, 0.02), -1.0, Color(0.9, 0.22, 0.16))
	_partner_leg_r = _stick_leg(_partner, Vector3(0.24, 0.52, 0.02), black)
	_partner_leg_l = _stick_leg(_partner, Vector3(-0.24, 0.52, 0.02), black)


func _build_sidra(parent: Node3D) -> void:
	# Sidra Man del dibujo: botella de sidra verde con cuello, tapón y
	# cara seria de dos ojos verticales y boca recta.
	var glass := Color(0.13, 0.42, 0.22)
	var glass_dark := Color(0.08, 0.3, 0.16)
	var black := Color(0.05, 0.05, 0.06)
	# Cuerpo de botella: perfil con hombros y cuello.
	var bottle := PackedVector2Array([
		Vector2(-0.5, 0.0), Vector2(0.5, 0.0), Vector2(0.52, 0.85),
		Vector2(0.34, 1.22), Vector2(0.19, 1.38), Vector2(0.19, 1.78),
		Vector2(-0.19, 1.78), Vector2(-0.19, 1.38), Vector2(-0.34, 1.22),
		Vector2(-0.52, 0.85)])
	_add(parent, _profile_mesh(bottle, 0.62), Vector3(0, 0.5, 0), glass)
	# Brillo vertical del cristal.
	_add(parent, _box(Vector3(0.13, 1.15, 0.04)), Vector3(-0.3, 1.05, 0.32),
			Color(0.55, 0.85, 0.6))
	# Tapón/corcho y precinto.
	_add(parent, _cylinder(0.21, 0.21, 0.24), Vector3(0, 2.4, 0),
			Color(0.82, 0.66, 0.42))
	_add(parent, _cylinder(0.23, 0.23, 0.12), Vector3(0, 2.28, 0),
			Color(0.78, 0.14, 0.14))
	# Etiqueta crema con manzana roja y texto.
	_add(parent, _box(Vector3(0.78, 0.72, 0.05)), Vector3(0, 0.92, 0.32),
			Color(0.96, 0.91, 0.76))
	_add(parent, _sphere(0.15), Vector3(0, 1.12, 0.37), Color(0.85, 0.16, 0.14),
			Vector3.ZERO, Vector3(1, 0.92, 0.45))
	_add(parent, _sphere(0.08), Vector3(0.1, 1.28, 0.37), Color(0.3, 0.7, 0.3),
			Vector3(0, 0, -0.6), Vector3(1.3, 0.5, 0.4))
	var label := Label3D.new()
	label.text = "SIDRA"
	label.font_size = 96
	label.pixel_size = 0.0022
	label.position = Vector3(0, 0.76, 0.36)
	label.modulate = glass_dark
	parent.add_child(label)
	# Cara seria sobre la etiqueta, en el cristal.
	_drawn_face(parent, 1.72, 0.33, 0.17, true)
	arm_r = _stick_limb(parent, Vector3(0.52, 1.25, 0.02), 1.0, Color(0.85, 0.16, 0.14))
	arm_l = _stick_limb(parent, Vector3(-0.52, 1.25, 0.02), -1.0, Color(0.85, 0.16, 0.14))
	leg_r = _stick_leg(parent, Vector3(0.26, 0.54, 0.02), black)
	leg_l = _stick_leg(parent, Vector3(-0.26, 0.54, 0.02), black)
