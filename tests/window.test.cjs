const assert = require('node:assert/strict');
const { test } = require('node:test');
const { field } = require('./field.cjs');

// The adapter runs the production window with binary32 readings, a binary64
// accumulator and a binary32 result. Recompute the reference from raw samples
// in chronological order, independently of the circular buffer and index.
test('72 hours of uninterrupted 1 Hz input agrees with a full rescan on every update', () => {
    const input = new Float32Array(72 * 3600);
    let seed = 173;
    for (let i = 0; i < input.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const phase = i % 8192;
        input[i] = phase < 2048 ? (seed % 150001) / 1000 :
            phase < 4096 ? 14.347 + (i % 7) * 0.0001 :
            phase < 6144 ? (i % 2 ? 149.99 : 0.001) : 0;
    }
    const Window = field(1).view.AveragingBoundedArray;
    for (const n of [1, 2, 3, 10, 57, 120]) {
        const window = new Window(n);
        let maxError = 0, actualPeak = 0, referencePeak = 0;
        for (let i = 0; i < input.length; i++) {
            window.store(input[i]);
            const actual = window.getAverage();
            if (i < n - 1) {
                assert.equal(actual, null);
                continue;
            }
            let sum = 0;
            for (let j = i - n + 1; j <= i; j++) { sum += input[j]; }
            const expected = sum / n;
            if (actual !== Math.fround(expected)) {
                assert.fail('window ' + n + ' at ' + i + ': ' + actual + ' vs ' + expected);
            }
            maxError = Math.max(maxError, Math.abs(actual - expected));
            actualPeak = Math.max(actualPeak, actual);
            referencePeak = Math.max(referencePeak, expected);
        }
        assert.equal(actualPeak, Math.fround(referencePeak));
        assert.ok(maxError < 0.00001);
        console.log('window', n, 'max absolute error (m/s)', maxError);
    }
});

test('buffer reads are bounded across wraps, periodic corrections and partial laps', () => {
    let reads = 0;
    const { view } = field(120, false, n => new Proxy(new Array(n), {
        get(buffer, key) { if (/^[0-9]+$/.test(key)) { reads++; } return buffer[key]; }
    }));
    const window = view._lap_speed_array;
    for (let i = 0; i < 4096; i++) {
        window.store(10);
        window.getAverage();
    }
    assert.ok(reads <= 4096 + 4 * 120, 'unexpected number of sample reads: ' + reads);
    window.clear();
    for (let i = 0; i < 119; i++) { window.store(80); }
    window.clear();
    for (let i = 0; i < 1025; i++) {
        window.store(2.5);
        assert.equal(window.getAverage(), i < 119 ? null : 2.5);
    }
});

test('a day of laps and gaps preserves FIT data, warm-up, lap peaks and the session peak', () => {
    const { view, fit } = field(120, true);
    let samples = [];
    let peak = null, peakAverage = null, sessionPeak = 0, lastMean = null;
    view.onTimerStart();
    for (let second = 0; second < 86400; second++) {
        if (second && second % 3701 === 0) {
            view.onTimerLap();
            assert.equal(view._lastlap_max_speed, peak);
            assert.equal(view._lastlap_maxfloatavg_speed, peakAverage);
            samples = [];
            peak = peakAverage = lastMean = null;
        }
        const pause = second % 3600;
        if (pause === 1900) { view.onTimerPause(); }
        if (pause === 1920) { view.onTimerResume(); }
        const speed = second % 37 === 0 ? null : second % 113 === 0 ? 1500 :
            Math.fround((second * 181 % 7271) / 100);
        const writes = fit[0].writes;
        view.compute({ currentSpeed: speed });
        if (speed == null || speed === 1500 || (pause >= 1900 && pause < 1920)) {
            assert.equal(fit[0].writes, writes);
            continue;
        }
        peak = Math.max(peak ?? 0, speed);
        samples.push(speed);
        if (samples.length > 120) { samples.shift(); }
        if (samples.length === 120) {
            const mean = Math.fround(samples.reduce((sum, s) => sum + s, 0) / 120);
            assert.equal(fit[0].writes, writes + Number(mean !== lastMean));
            assert.equal(fit[0].value, mean * 3.6);
            peakAverage = Math.max(peakAverage ?? 0, mean);
            sessionPeak = Math.max(sessionPeak, mean);
            lastMean = mean;
        } else {
            assert.equal(fit[0].writes, writes);
        }
        assert.equal(view._lap_max_speed, peak);
        assert.equal(view._lap_maxfloatavg_speed, peakAverage);
        assert.equal(fit[1].value, sessionPeak * 3.6);
    }
});
