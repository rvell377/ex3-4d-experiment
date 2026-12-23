(function (root, factory) {
    const node = typeof module === 'object' && module.exports;
    const api = factory(node ? require('../core/contracts.js') : root.V3Contracts, node ? require('../render/display4d.js') : root.V3Display);
    if (node) module.exports = api; else root.V3Comparison = api;
})(globalThis, function (C, D) {
    'use strict';
    const VERSION = 'abc-comparison-3';
    const SCENARIOS = Object.freeze({ 'w-route': { name: 'W方向の橋と入口', target: 'w-site', rotation: 0 }, 'x-route': { name: 'X方向の細道', target: 'x-site', rotation: 0 }, 'rotated-route': { name: '回転した視点で橋へ', target: 'w-site', rotation: Math.PI / 4 } });
    function hiddenReason(contact, event, world, display) {
        const box = world.solids.find(b => b.id === contact.solidId);
        if (!box || !event.data.position || !event.data.frame) return null;
        const position = event.data.position, frame = event.data.frame;
        if (D.minDistance(position, box) >= display.far) return 'outside-range';
        const eye = D.makeCamera({ position, frame }, display, world).eye;
        let lo = 0, hi = 0;
        for (const k of C.AXES) { const origin = display.mode === 'slice' ? position[k] : eye[k], a = (box.min[k] - origin) * frame.n[k], b = (box.max[k] - origin) * frame.n[k]; lo += Math.min(a, b); hi += Math.max(a, b); }
        if (display.mode === 'slice' && (lo > 1e-6 || hi < -1e-6)) return 'outside-slice';
        if (display.mode === 'projection' && hi < display.near4D) return 'before-near-plane';
        return null; // Does not infer perception, screen visibility, or occlusion from overlap.
    }
    class ComparisonSession {
        constructor() { this.records = []; this.active = null; this.candidate = { value: 'A', status: 'provisional-awaiting-user-play', reason: '自由探索を基本とする仮候補。操作性の選定は試遊後。', basedOn: [] }; }
        start(player, world, log, scenarioId, display, wallNow, aidPreset='custom') {
            if(!['native','common','custom'].includes(aidPreset))throw Error('Unknown aid preset');
            if (this.active || !SCENARIOS[scenarioId] || !['projection', 'slice'].includes(display.mode) || !Number.isFinite(wallNow)) throw Error('Invalid comparison start');
            const scenario = SCENARIOS[scenarioId];
            if (!world.manifest.landmarks.some(l => l.id === scenario.target)) throw Error('Missing comparison target');
            this.active = { id: `${log.metadata.runId}-comparison-${this.records.length + 1}`, player, world, log, scenarioId, target: scenario.target, aidPreset,display: C.clone(display), policy: player.policy.snapshot(), startTime: player.time, startDistance: player.distance, startTeleport: player.teleportDistance, startWall: wallNow, lastWall: wallNow, suspended: true, suspendedSeconds: 0, aidSeconds: { contact: 0, depthColor: 0, diagnostic: 0,monitor:0,screens:0,sections:0,orbitCoupling:0 }, lastAids: {}, initialAids: null, initialPosition: { ...player.position }, initialFrame: player.frame.snapshot(), startIndex: log.events.length };
            log.record('comparison_started', player.time, { version: VERSION, id: this.active.id, scenarioId, target: scenario.target, aidPreset,policy: player.policy.snapshot(), display, initialFrame: player.frame.snapshot() });
        }
        observe(blocked, aids, wallNow) {
            if (!this.active) return;
            const a = this.active, seconds = Math.max(0, (wallNow - a.lastWall) / 1000);
            if (a.initialAids === null) { a.initialAids = { ...aids }; a.log.record('comparison_aids_initial', a.player.time, { available: a.initialAids }); }
            if (a.suspended) a.suspendedSeconds += seconds;
            else for (const key of Object.keys(a.aidSeconds)) if (a.lastAids[key]) a.aidSeconds[key] += seconds;
            a.suspended = blocked; a.lastAids = { ...aids }; a.lastWall = wallNow;
        }
        finish(outcome, wallNow) {
            if (!this.active || !['success', 'aborted'].includes(outcome)) throw Error('Invalid comparison finish');
            const a = this.active, { player, world, log } = a;
            if (outcome === 'success' && (!player.visited.has(a.target) || !world.nearLandmark(player.position).some(l => l.id === a.target))) throw Error('Target must be reached and confirmed');
            this.observe(a.suspended, a.lastAids, wallNow);
            const events = log.events.slice(a.startIndex), count = type => events.filter(e => e.type === type).length;
            let previous = new Set(), contacts = 0, outsideContacts = 0, reversedInputs = 0;
            const signs = { right: 0, forward: 0, extra: 0 }, reasons = {};
            for (const e of events) {
                if (e.type === 'contact_changed') {
                    const current = new Set(e.data.contacts.filter(c => c.axis !== 'y').map(c => `${c.axis}:${c.solidId}`));
                    for (const c of e.data.contacts.filter(c => c.axis !== 'y')) if (!previous.has(`${c.axis}:${c.solidId}`)) {
                        contacts++; const reason = hiddenReason(c, e, world, a.display);
                        if (reason) { outsideContacts++; reasons[reason] = (reasons[reason] || 0) + 1; }
                    }
                    previous = current;
                }
                if (e.type === 'movement_input' && !e.data.blocked) for (const key of Object.keys(signs)) {
                    const sign = Math.sign(e.data.input[key] || 0); if (sign && signs[key] && sign !== signs[key]) reversedInputs++; if (sign) signs[key] = sign;
                }
            }
            const recoveries = events.filter(e => e.type === 'recovery'), wallSeconds = Math.max(0, (wallNow - a.startWall) / 1000);
            const result = { id: a.id, version: VERSION, order: this.records.length + 1, scenarioId: a.scenarioId, target: a.target, variant: a.policy.variant, display: a.display.mode, style: a.policy.style, movement: a.policy.mode,
                aidPreset:a.aidPreset,aidComparison:a.aidPreset==='common'?'shared-aids':a.aidPreset==='native'?'display-with-method-aids':'custom-aids',
                controlComparison: a.policy.variant === 'B' ? 'display-and-controls' : `display-only-${a.policy.mode}`,
                comparisonMeaning: `${a.policy.variant === 'B' ? 'display-and-controls' : `display-only-${a.policy.mode}`}${a.aidPreset==='native'?'-with-method-aids':a.aidPreset==='custom'?'-custom-aids':''}`,
                outcome, assisted: recoveries.length > 0, successType: outcome === 'success' ? recoveries.length ? 'assisted' : 'unassisted' : 'unfinished',
                simulationSeconds: player.time - a.startTime, wallSeconds, suspendedWallSeconds: a.suspendedSeconds, activeWallSeconds: Math.max(0, wallSeconds - a.suspendedSeconds),
                physicalDistance: player.distance - a.startDistance, teleportDistance: player.teleportDistance - a.startTeleport, contacts, outsideContacts, outsideReasons: reasons, reversedInputs,
                falls: recoveries.filter(e => e.data.reason === 'fall').length, recoveries: recoveries.length, policyRejections: count('policy_rejected'),
                extraStarts: count('extra_motion_started'), extraCompleted: events.filter(e => e.type === 'extra_motion_finished' && e.data.outcome === 'completed').length,
                initialAids: a.initialAids, aidAvailableActiveWallSeconds: { ...a.aidSeconds }, aidChanges: events.filter(e => e.type === 'display_changed').length, helpOpens: count('help_opened'), mapChanges: count('map_aid_changed'), outerRotations: count('display_orbit_changed'),faceSnaps:count('display_face_snapped'),faceSequence:events.filter(e=>e.type==='display_face_snapped').map(e=>e.data.face),
                observationPolicy:a.observationPolicy||'free',initialObservation:a.initialObservation||null,outerZooms:events.filter(e=>e.type==='display_orbit_changed'&&e.data.reason==='zoom').length,initialPosition: a.initialPosition, initialFrame: a.initialFrame, displaySettings: a.display, worldSeed: world.manifest.seed, worldVersion: world.manifest.version };
            log.record('comparison_finished', player.time, result);
            this.records.push({ result, run: log.export(), manifest: C.clone(world.manifest), finalState: player.snapshot() }); this.active = null;
            return C.clone(result);
        }
        nominate(value, reason) {
            if (!['A', 'B', 'C'].includes(value) || !reason.trim()) throw Error('Candidate and rationale required');
            this.candidate = { value, status: 'user-review', reason: reason.trim(), basedOn: this.records.map(r => r.result.id) };
        }
        snapshot() { return { version: VERSION, records: this.records.map(r => C.clone(r.result)), active: this.active ? { id: this.active.id, target: this.active.target, scenarioId: this.active.scenarioId,observationPolicy:this.active.observationPolicy||'free',initialObservation:C.clone(this.active.initialObservation||null), policy: C.clone(this.active.policy) } : null, candidate: C.clone(this.candidate) }; }
        export() { return { ...this.snapshot(), records: C.clone(this.records) }; }
    }
    return { VERSION, SCENARIOS, hiddenReason, ComparisonSession };
});
