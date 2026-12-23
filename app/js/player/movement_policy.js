(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('../core/contracts.js') : root.V3Contracts);
    if (typeof module === 'object' && module.exports) module.exports = api; else root.V3Movement = api;
})(globalThis, function (C) {
    'use strict';
    const resolveMode = (variant, display) => variant === 'C' || (variant === 'B' && display === 'slice') ? 'separated' : 'free';
    class MovementPolicy {
        constructor(mode = 'free') {
            if (mode !== 'free') throw Error('Use an explicit A/B/C condition');
            this.variant = 'A'; this.display = 'projection'; this.style = 'discrete'; this.mode = 'free';
            this.stationaryTime = 0; this.motion = null; this.extraHeld = 0; this.signature = ''; this.rejected = new Set(); this.phase = 'free';
        }
        configure(variant, display, style, player) {
            if (!['A', 'B', 'C'].includes(variant) || !['slice', 'projection'].includes(display) || !['discrete', 'continuous'].includes(style)) throw Error('Invalid movement comparison condition');
            const nextMode = resolveMode(variant, display);
            if (nextMode !== this.mode || style !== this.style) { this.cancel(player, 'condition-change'); this.stationaryTime = 0; }
            this.variant = variant; this.display = display; this.style = style; this.mode = nextMode;
            this.phase = this.mode === 'free' ? 'free' : 'waiting';
        }
        reject(player, reason) { if (!this.rejected.has(reason)) { this.rejected.add(reason); player.emit('policy_rejected', { reason, condition: this.snapshot() }); } }
        cancel(player, reason) {
            if (this.motion) player?.emit('extra_motion_cancelled', { reason, remaining: this.motion.remaining, style: this.style });
            this.motion = null;
            this.stationaryTime = 0;
            this.phase = this.mode === 'free' ? 'free' : 'waiting';
        }
        canRotate(player) { return this.mode === 'free' || (!this.motion && player.grounded && player.restTime >= .15 && Math.hypot(player.velocity.x, player.velocity.z, player.velocity.w) < .01); }
        plan(frame, input, blocked, dt, player) {
            const right = input.right || 0, forward = input.forward || 0, extra = input.extra || 0;
            if (![right, forward, extra].every(Number.isFinite)) throw Error('Finite movement input required');
            const signature = [right, forward, extra, Boolean(input.jump)].join(':');
            if (signature !== this.signature) { this.rejected.clear(); this.signature = signature; }
            const justPressed = extra !== 0 && Math.sign(extra) !== this.extraHeld; this.extraHeld = Math.sign(extra);
            const freeBasis = [C.vec(1), C.vec(0, 0, 1), C.vec(0, 0, 0, 1)];
            if (blocked) { this.cancel(player, 'input-blocked'); this.stationaryTime = 0; this.phase = 'blocked'; return { direction: C.vec(), basis: freeBasis, allowJump: false }; }
            if (this.mode === 'free') { this.phase = 'free'; return { direction: frame.movement(right, forward, extra), basis: freeBasis, allowJump: true }; }
            const walking = Math.abs(right) + Math.abs(forward) > 0;
            const resting = !walking && !input.jump && player.grounded && Math.hypot(player.velocity.x, player.velocity.z, player.velocity.w) < .01;
            if (!this.motion) this.stationaryTime = resting ? this.stationaryTime + dt : 0;
            if (this.motion && this.style === 'continuous' && (!extra || C.dot(this.motion.direction, frame.n) * extra < 0)) this.cancel(player, extra ? 'reverse-requires-stop' : 'released');
            if (!this.motion && justPressed) {
                if (walking || input.jump) this.reject(player, 'release-walk-before-extra');
                else if (!player.grounded) this.reject(player, 'extra-requires-ground');
                else if (this.stationaryTime < .15) this.reject(player, 'wait-for-stop');
                else {
                    this.motion = { direction: Object.fromEntries(C.AXES.map(k => [k, frame.n[k] * Math.sign(extra)])), remaining: this.style === 'discrete' ? .5 : null };
                    player.emit('extra_motion_started', { style: this.style, direction: this.motion.direction, requestedDistance: this.motion.remaining, position: player.position });
                }
            }
            if (this.motion) {
                if (walking || input.jump) this.reject(player, 'finish-extra-before-walk');
                this.phase = 'extra';
                const scale = this.motion.remaining === null ? 1 : Math.min(1, this.motion.remaining / (player.speed * dt));
                return { direction: Object.fromEntries(C.AXES.map(k => [k, this.motion.direction[k] * scale])), basis: [{ ...this.motion.direction }], allowJump: false };
            }
            this.phase = walking ? 'plane-walk' : this.stationaryTime >= .15 ? 'ready' : 'waiting';
            return { direction: frame.movement(right, forward, 0), basis: [{ ...frame.r }, { ...frame.f }], allowJump: true };
        }
        afterMove(player, displacement, requestedDistance) {
            if (!this.motion) return;
            const actual = Math.max(0, C.dot(displacement, this.motion.direction));
            if (this.motion.remaining !== null) this.motion.remaining = Math.max(0, this.motion.remaining - actual);
            const blocked = actual < requestedDistance - 1e-6;
            if (blocked || (this.motion.remaining !== null && this.motion.remaining < 1e-7)) {
                player.emit('extra_motion_finished', { outcome: blocked ? 'blocked' : 'completed', style: this.style, remaining: this.motion.remaining, position: player.position });
                this.motion = null; this.stationaryTime = 0; this.phase = 'waiting';
            }
        }
        snapshot() { return { variant: this.variant, display: this.display, style: this.style, mode: this.mode, phase: this.phase, stationaryTime: this.stationaryTime, extraRemaining: this.motion?.remaining ?? null, extraActive: Boolean(this.motion) }; }
    }
    return { MovementPolicy, resolveMode };
});
