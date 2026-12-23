extends Node3D
## Proyectiles de los ataques especiales:
## - Superbanana: cáscara boomerang que sale y vuelve.
## - Fabio la Faba: fabona lanzada en arco (¡cuidado con la fabada!).

var kind := "boomerang" # "boomerang" o "faba"
var owner_fighter: Node3D = null
var target: Node3D = null
var velocity := Vector3.ZERO
var life := 0.0
var has_hit := false
var _spin := 0.0
var _returning := false
var _trail_timer := 0.0


func setup(p_kind: String, p_owner: Node3D, p_target: Node3D) -> void:
	kind = p_kind
	owner_fighter = p_owner
	target = p_target
	var dir: Vector3 = p_owner.facing_dir
	position = p_owner.position + dir * 0.7 + Vector3(0, 1.35, 0)
	rotation.y = atan2(dir.x, dir.z)
	if kind == "boomerang":
		velocity = dir * 15.0 + Vector3(0, 1.2, 0)
		life = 1.7
		_build_boomerang()
	else:
		velocity = dir * 7.5 + Vector3(0, 9.5, 0)
		life = 2.4
		_build_faba()


func step(delta: float) -> bool:
	## Devuelve false cuando el proyectil debe desaparecer.
	life -= delta
	if life <= 0.0:
		return false
	_spin += delta * 16.0

	if kind == "boomerang":
		if not _returning and life < 1.15:
			_returning = true
		if _returning and is_instance_valid(owner_fighter):
			var to_owner: Vector3 = (owner_fighter.position + Vector3(0, 1.2, 0)) - position
			if to_owner.length() < 0.55:
				return false
			velocity = velocity.lerp(to_owner.normalized() * 16.0, minf(1.0, delta * 5.0))
		rotation.z = _spin
	else:
		velocity.y -= 24.0 * delta
		rotation.z -= delta * 7.0 * signf(velocity.x if velocity.x != 0.0 else 1.0)
		if position.y < -6.0:
			return false

	position += velocity * delta
	if not has_hit and is_instance_valid(owner_fighter) and owner_fighter.game != null \
			and owner_fighter.game.has_method("try_projectile_hit_item"):
		if owner_fighter.game.try_projectile_hit_item(self, owner_fighter,
				9.0 if kind == "boomerang" else 11.0):
			has_hit = true
			if kind == "faba":
				return false
	if kind == "boomerang":
		_trail_timer -= delta
		if _trail_timer <= 0.0 and is_instance_valid(owner_fighter) \
				and owner_fighter.game != null and owner_fighter.game.has_method("spawn_trail"):
			_trail_timer = 0.03
			owner_fighter.game.spawn_trail(position, Color(1.0, 0.83, 0.12), 0.42)

	if not has_hit and target != null and is_instance_valid(target):
		var center: Vector3 = target.position + Vector3(0.0, 1.05, 0.0)
		if position.distance_to(center) < 0.85:
			var dir := Vector3(velocity.x, 0, velocity.z)
			dir = dir.normalized() if dir.length() > 0.05 else Vector3.RIGHT
			var damage := 9.0 if kind == "boomerang" else 11.0
			var knock := 0.95 if kind == "boomerang" else 1.2
			if target.take_hit(damage, dir, knock, owner_fighter):
				has_hit = true
				if kind == "faba":
					return false # la fabona se estampa
	return true


func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.6
	return m


func _add(mesh: Mesh, pos: Vector3, color: Color, rot := Vector3.ZERO,
		scl := Vector3.ONE) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	mi.material_override = _mat(color)
	add_child(mi)


func _sphere(r: float) -> SphereMesh:
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 16
	s.rings = 10
	return s


func _build_boomerang() -> void:
	# Cáscara de plátano curvada: tres esferas amarillas en arco.
	var yellow := Color(1.0, 0.83, 0.12)
	_add(_sphere(0.20), Vector3(-0.30, -0.16, 0), yellow, Vector3.ZERO, Vector3(1.3, 0.75, 0.6))
	_add(_sphere(0.22), Vector3(0.0, 0.10, 0), yellow, Vector3.ZERO, Vector3(1.3, 0.75, 0.6))
	_add(_sphere(0.20), Vector3(0.30, -0.16, 0), yellow, Vector3.ZERO, Vector3(1.3, 0.75, 0.6))
	_add(_sphere(0.09), Vector3(0.0, 0.10, 0.1), Color(0.4, 0.25, 0.1))


func _build_faba() -> void:
	# Fabona hermosa, con su uña oscura.
	_add(_sphere(0.34), Vector3.ZERO, Color(0.94, 0.87, 0.66), Vector3.ZERO,
			Vector3(0.95, 1.25, 0.8))
	var stripe := CapsuleMesh.new()
	stripe.radius = 0.05
	stripe.height = 0.42
	_add(stripe, Vector3(0.17, 0.0, 0.24), Color(0.42, 0.27, 0.14), Vector3(0.1, 0, -0.15))
