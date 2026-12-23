(function (root, factory) {
    const node = typeof module === 'object' && module.exports;
    const api = factory(node ? require('../core/contracts.js') : root.V3Contracts, node ? require('../core/frame4d.js') : root.V3Frame, node ? require('./movement_policy.js') : root.V3Movement);
    if (node) module.exports = api; else root.V3Player = api;
})(globalThis, function (C, F, M) {
    'use strict';
    const EPS = 1e-7;
    const BODY = Object.freeze({ radius: 0.26, height: 1.7, eyeHeight: 1.5 });
    const bounds = p => ({ min: C.vec(p.x - BODY.radius, p.y, p.z - BODY.radius, p.w - BODY.radius), max: C.vec(p.x + BODY.radius, p.y + BODY.height, p.z + BODY.radius, p.w + BODY.radius) });
    const overlaps = (a, b, except) => C.AXES.filter(k => k !== except).every(k => a.min[k] < b.max[k] - EPS && a.max[k] > b.min[k] + EPS);
    // Axis sweeps are continuous along each segment, so even a thin obstacle stops a fast body.
    function sweep(world, position, axis, amount) {
        if (!amount) return { amount: 0, hit: null };
        const body = bounds(position); let allowed = amount, hit = null;
        for (const b of world.colliders()) {
            if (!overlaps(body, b, axis)) continue;
            if (amount > 0 && body.max[axis] <= b.min[axis] + EPS) {
                const gap = Math.max(0, b.min[axis] - body.max[axis]);
                if (gap < allowed) { allowed = gap; hit = b.id; }
            } else if (amount < 0 && body.min[axis] >= b.max[axis] - EPS) {
                const gap = Math.min(0, b.max[axis] - body.min[axis]);
                if (gap > allowed) { allowed = gap; hit = b.id; }
            }
        }
        position[axis] += allowed; return { amount: allowed, hit };
    }
    const { MovementPolicy } = M;
    // Common swept 4D body solver. Slide directions are projected into the
    // currently permitted input subspace, never corrected by teleporting a body.
    function horizontalSweep(world, position, displacement, basis) {
        let remaining = { ...displacement }; const contacts = [], normals = [];
        for (let iteration = 0; iteration < 8 && C.length(remaining) > 1e-10; iteration++) {
            let earliest = 1, hits = [];
            for (const box of world.colliders()) {
                let enter = -Infinity, exit = Infinity, entering = [];
                for (const k of C.AXES) {
                    const lo = box.min[k] - (k === 'y' ? BODY.height : BODY.radius), hi = box.max[k] + (k === 'y' ? 0 : BODY.radius), v = remaining[k];
                    if (Math.abs(v) < 1e-12) { if (position[k] <= lo + EPS || position[k] >= hi - EPS) { exit = -Infinity; break; } continue; }
                    const a = (lo - position[k]) / v, b = (hi - position[k]) / v, near = Math.min(a, b);
                    if (near > enter + 1e-8) { enter = near; entering = [{ axis: k, sign: v > 0 ? -1 : 1 }]; }
                    else if (Math.abs(near - enter) < 1e-8) entering.push({ axis: k, sign: v > 0 ? -1 : 1 });
                    exit = Math.min(exit, Math.max(a, b));
                }
                if (enter < -EPS || exit <= EPS || enter > exit + EPS || enter > earliest + EPS || enter > 1) continue;
                const t = Math.max(0, enter), list = entering.map(n => ({ ...n, solidId: box.id }));
                if (t < earliest - EPS) { earliest = t; hits = list; } else hits.push(...list);
            }
            for (const k of C.AXES) position[k] += remaining[k] * earliest;
            if (!hits.length) break;
            remaining = Object.fromEntries(C.AXES.map(k => [k, remaining[k] * (1 - earliest)]));
            for (const hit of hits) {
                if (!contacts.some(c => c.axis === hit.axis && c.solidId === hit.solidId)) contacts.push({ axis: hit.axis, solidId: hit.solidId });
                const normal = C.vec(); normal[hit.axis] = hit.sign;
                normals.push(normal);
            }
            for (let pass = 0; pass < 16; pass++) for (const normal of normals) {
                const component = C.dot(remaining, normal);
                if (component >= -1e-12) continue;
                const projected = Object.fromEntries(C.AXES.map(k => [k, basis.reduce((s, b) => s + b[k] * C.dot(b, normal), 0)])), norm = C.dot(projected, projected);
                if (norm > 1e-12) for (const k of C.AXES) remaining[k] -= projected[k] * component / norm;
                else remaining = C.vec();
            }
            if (normals.some(n => C.dot(remaining, n) < -1e-8)) remaining = C.vec();
        }
        return contacts;
    }
    class Player4D {
        constructor(world, log, options = {}) {
            this.world = world; this.log = log; this.frame = new F.Frame4D(); this.policy = new MovementPolicy();
            this.position = { ...world.manifest.spawn }; this.velocity = C.vec(); this.time = 0; this.distance = 0; this.teleportDistance = 0;
            this.grounded = false; this.contacts = []; this.stableTime = 0; this.restTime = 0; this.lastSafe = null; this.checkpoint = { ...world.manifest.checkpoint };
            this.recentFalls = []; this.invalidTime = 0; this.airStallTime = 0; this.previousJump = false; this.visited = new Set(); this.nextSample = 0;
            this.speed = options.speed ?? 3.2; this.gravity = options.gravity ?? 20; this.jumpSpeed = options.jumpSpeed ?? 6;
            if (![this.speed, this.gravity, this.jumpSpeed].every(n => Number.isFinite(n) && n > 0)) throw Error('Invalid movement constants');
            if (this.penetrating(this.position) || this.penetrating(this.checkpoint) || !world.supported(this.checkpoint)) throw Error('Unsafe spawn/checkpoint');
            this.emit('run_start', { position: this.position, body: BODY, physics: { solver: world.manifest.physics?.stepHeight ? 'swept-subspace-stairs-1' : 'swept-subspace-1', stepHeight: world.manifest.physics?.stepHeight || 0, fixedStep: 1 / 120, speed: this.speed, gravity: this.gravity, jumpSpeed: this.jumpSpeed, terminalSpeed: 35 } });
        }
        emit(type, data) { this.log?.record(type, this.time, data); }
        setMovementCondition(variant, display, style = 'discrete') { this.policy.configure(variant, display, style, this); this.emit('policy_changed', this.policy.snapshot()); }
        look(dx, dy, extra = false) {
            if (extra && !this.policy.canRotate(this)) {
                if (this.time - (this.lastLookRejectedAt ?? -Infinity) > .5) { this.lastLookRejectedAt = this.time; this.emit('policy_rejected', { reason: 'rotation-requires-stop' }); }
                return false;
            }
            this.frame.look(dx, dy, extra); return true;
        }
        resetFrame() { if (!this.policy.canRotate(this)) { this.emit('policy_rejected', { reason: 'rotation-requires-stop' }); return false; } this.frame.reset(); return true; }
        penetrating(position) { const a = bounds(position); return this.world.colliders().some(b => overlaps(a, b)); }
        stableSupport() {
            if (!this.grounded || !this.world.supported(this.position)) return false;
            return ['x', 'z', 'w'].every(k => [-1, 1].every(sign => this.world.supported({ ...this.position, [k]: this.position[k] + sign * BODY.radius * 0.95 })));
        }
        recover(reason = 'manual') {
            this.policy.cancel(this, 'recovery'); this.policy.stationaryTime = 0;
            if (reason === 'fall') this.recentFalls.push(this.time);
            this.recentFalls = this.recentFalls.filter(t => this.time - t < 20);
            const useCheckpoint = reason === 'stuck' || this.recentFalls.length >= 3 || !this.lastSafe;
            let destination = useCheckpoint ? this.checkpoint : this.lastSafe;
            if (this.penetrating(destination) || !this.world.supported(destination)) destination = this.checkpoint;
            const from = { ...this.position }, target = { ...destination };
            this.teleportDistance += C.distance(from, target); this.position = target; this.velocity = C.vec();
            this.grounded = true; this.stableTime = 0; this.restTime = 0; this.invalidTime = 0; this.airStallTime = 0; this.contacts = [];
            this.emit('recovery', { reason, source: useCheckpoint || destination === this.checkpoint ? 'checkpoint' : 'stable-ground', from, to: target, teleportDistance: C.distance(from, target), assisted: true });
        }
        confirmVisit() {
            const nearby = this.world.nearLandmark(this.position);
            for (const landmark of nearby) {
                if (this.visited.has(landmark.id)) continue;
                this.visited.add(landmark.id); this.emit('landmark_confirmed', { landmarkId: landmark.id, position: this.position });
            }
            if (!nearby.length) this.emit('visit_rejected', { position: this.position });
            return nearby.map(l => l.id);
        }
        step(dt, input = {}, blocked = false) {
            if (!(dt > 0 && dt <= 1 / 30)) throw Error('Physics requires a small fixed step');
            this.time += dt;
            const inputSignature = JSON.stringify({ right: input.right || 0, forward: input.forward || 0, extra: input.extra || 0, jump: Boolean(input.jump), blocked });
            if (inputSignature !== this.lastInputSignature) { this.lastInputSignature = inputSignature; this.emit('movement_input', { input: { right: input.right || 0, forward: input.forward || 0, extra: input.extra || 0, jump: Boolean(input.jump) }, blocked }); }
            const start = { ...this.position }, plan = this.policy.plan(this.frame, input, blocked, dt, this), direction = plan.direction;
            const jump = !blocked && plan.allowJump && Boolean(input.jump);
            if (jump && !this.previousJump && this.grounded) { this.velocity.y = this.jumpSpeed; this.grounded = false; this.emit('jump', { position: this.position }); }
            this.previousJump = jump;
            for (const k of ['x', 'z', 'w']) this.velocity[k] = direction[k] * this.speed;
            this.velocity.y = Math.max(-35, this.velocity.y - this.gravity * dt);
            const oldContacts = this.contacts;
            const displacement = C.vec(this.velocity.x * dt, 0, this.velocity.z * dt, this.velocity.w * dt);
            this.contacts = horizontalSweep(this.world, this.position, displacement, plan.basis);
            // Optional low stairs use the same swept body in both display modes.
            // Never lift an airborne body, tunnel through a ceiling, or step onto empty space.
            const stepHeight=this.world.manifest.physics?.stepHeight||0;
            if(stepHeight && this.grounded && this.velocity.y<=0 && this.contacts.some(c=>c.axis!=='y')){
                const baseProgress=C.distance(start,this.position);
                const heights=[...new Set(this.world.colliders().map(b=>b.max.y-start.y).filter(h=>h>EPS&&h<=stepHeight+EPS))].sort((a,b)=>a-b);
                for(const height of heights){
                    const trial={...start};const up=sweep(this.world,trial,'y',height);
                    if(up.hit)continue;
                    const contacts=horizontalSweep(this.world,trial,displacement,plan.basis);
                    const down=sweep(this.world,trial,'y',-height-.025);
                    const progress=Math.hypot(trial.x-start.x,trial.z-start.z,trial.w-start.w);
                    if(down.hit&&progress>baseProgress+EPS&&!this.penetrating(trial)){
                        this.position=trial;this.contacts=contacts;this.emit('step_up',{from:start,to:trial,height:trial.y-start.y});break;
                    }
                }
            }
            const actual = Object.fromEntries(C.AXES.map(k => [k, this.position[k] - start[k]]));
            this.policy.afterMove(this, actual, C.length(displacement));
            for (const k of ['x', 'z', 'w']) this.velocity[k] = actual[k] / dt;
            const vertical = sweep(this.world, this.position, 'y', this.velocity.y * dt);
            if (vertical.hit) { this.contacts.push({ axis: 'y', solidId: vertical.hit }); this.velocity.y = 0; }
            const probe = sweep(this.world, { ...this.position }, 'y', -0.025);
            const wasGrounded = this.grounded;
            this.grounded = this.velocity.y <= 0 && Boolean(probe.hit);
            this.restTime = this.grounded && Math.hypot(this.velocity.x, this.velocity.z, this.velocity.w) < .01 ? this.restTime + dt : 0;
            if (this.grounded && !wasGrounded) this.emit('landed', { position: this.position });
            const key = contacts => contacts.map(c => `${c.axis}:${c.solidId}`).sort().join('|');
            if (key(oldContacts) !== key(this.contacts)) this.emit('contact_changed', { contacts: this.contacts, position: this.position, frame: this.frame.snapshot(), policy: this.policy.snapshot() });
            const moved = C.distance(start, this.position); this.distance += moved;
            if (this.stableSupport() && Math.abs(this.velocity.y) < EPS) {
                this.stableTime += dt;
                if (this.stableTime >= 0.65) this.lastSafe = { ...this.position };
            } else this.stableTime = 0;
            this.invalidTime = this.penetrating(this.position) ? this.invalidTime + dt : 0;
            this.airStallTime = !this.grounded && moved < 1e-7 ? this.airStallTime + dt : 0;
            if (this.position.y < -9) this.recover('fall');
            else if (this.invalidTime > 0.5 || this.airStallTime > 3) this.recover('stuck');
            if (this.time >= this.nextSample) {
                this.nextSample = this.time + 0.1;
                this.emit('pose', { position: this.position, velocity: this.velocity, frame: this.frame.snapshot(), grounded: this.grounded, physicalDistance: this.distance, policy: this.policy.snapshot() });
            }
        }
        snapshot() { return C.clone({ position: this.position, velocity: this.velocity, frame: this.frame.snapshot(), time: this.time, grounded: this.grounded, contacts: this.contacts, stableTime: this.stableTime, lastSafe: this.lastSafe, checkpoint: this.checkpoint, physicalDistance: this.distance, teleportDistance: this.teleportDistance, visited: [...this.visited], policy: this.policy.snapshot() }); }
    }
    return { BODY, bounds, sweep, horizontalSweep, MovementPolicy, Player4D };
});
