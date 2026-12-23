(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('../core/contracts.js') : root.V3Contracts);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.V3Telemetry = api;
})(globalThis, function (C) {
    'use strict';
    class EventLog {
        constructor(manifest, condition = C.defaultCondition()) {
            C.validateManifest(manifest); C.validateCondition(condition);
            this.metadata = { schemaVersion: C.VERSIONS.schema, worldId: manifest.id, worldVersion: manifest.version,
                worldSeed: manifest.seed, taskVersion: manifest.task.version, taskId: manifest.task.id, familyId: manifest.task.familyId,
                conditionVersion: condition.version, condition: C.clone(condition), runId: globalThis.crypto?.randomUUID?.() || `run-${Date.now()}`, startedAt: new Date().toISOString(), practice: true };
            this.events = []; this.sequence = 0;
        }
        record(type, time, data = {}) {
            if (typeof type !== 'string' || !type || !Number.isFinite(time) || time < 0 || time < (this.events.at(-1)?.simulationTime ?? 0)) throw Error('Invalid or non-monotonic event');
            const event = { id: ++this.sequence, type, simulationTime: time, data: C.clone(data) };
            this.events.push(event); return event;
        }
        export() { return C.clone({ metadata: this.metadata, events: this.events }); }
    }
    return { EventLog };
});
