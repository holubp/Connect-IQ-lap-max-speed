const assert = require('node:assert/strict');
const { test } = require('node:test');
const { field } = require('./field.cjs');

test('rolling average waits for valid samples, wraps and keeps both peaks', () => {
    const { view, sample, fit } = field(3);
    view.onTimerStart();
    sample(3, null, 2, 2000, 4763019.5);
    assert.equal(view._lap_maxfloatavg_speed, null);
    sample(1, 0);
    assert.equal(view._lap_max_speed, 3);
    assert.equal(view._lap_maxfloatavg_speed, 2);
    assert.equal(fit[0].value, 3.6);
    assert.equal(fit[1].value, 7.2);
});

test('lap resets the window and both peaks but preserves the session maximum', () => {
    const { view, sample, fit } = field(2);
    view.onTimerStart();
    sample(5, 3);
    view.onTimerLap();
    assert.equal(view._lastlap_max_speed, 5);
    assert.equal(view._lastlap_maxfloatavg_speed, 4);
    assert.equal(view._lap_max_speed, null);
    sample(1);
    assert.equal(view._lap_maxfloatavg_speed, null);
    sample(1);
    assert.equal(view._lap_maxfloatavg_speed, 1);
    assert.equal(fit[1].value, 14.4);
});

test('only a running timer accepts samples, including zero speed', () => {
    const { view, sample } = field(1);
    sample(11);
    view.onTimerStart();
    sample(0);
    assert.equal(view._lap_maxfloatavg_speed, 0);
    view.onTimerPause();
    sample(12);
    view.onTimerResume();
    sample(4);
    view.onTimerStop();
    sample(13);
    assert.equal(view._lap_max_speed, 4);
    assert.equal(view._lap_maxfloatavg_speed, 4);
});

test('statute units change the display while both FIT messages stay metric', () => {
    const { view, sample, fit } = field(1, true);
    view.onTimerStart();
    sample(10);
    assert.equal(view.speedToKmh(null), '-');
    assert.equal(view.speedToKmh(10), '22.4');
    assert.equal(field(1).view.speedToKmh(10), '36.0');
    assert.deepEqual([fit[0].mesgType, fit[1].mesgType], ['record', 'session']);
    for (const f of Object.values(fit)) {
        assert.equal(f.units, 'km/h');
        assert.equal(f.value, 36);
    }
});

test('missing or invalid settings default to ten samples and the longest window fills', () => {
    for (const period of [null, 0, -1, 120]) {
        const { view, sample } = field(period);
        view.onTimerStart();
        sample(...Array(period === 120 ? 119 : 9).fill(2));
        assert.equal(view._lap_maxfloatavg_speed, null);
        sample(2);
        assert.equal(view._lap_maxfloatavg_speed, 2);
    }
});

test('the first draw and a later lap use the matching layout labels', () => {
    const { view, sample, screen, resize, draw } = field(1);
    resize();
    const labels = screen.labels;
    draw();
    assert.equal(labels.Background.color, 'black');
    assert.equal(labels.value.color, 'white');
    assert.equal(labels.value.text, 'ready to start');
    view.onTimerStart();
    sample(5);
    view.onTimerLap();
    sample(3);
    draw();
    assert.equal(labels.value_cur_max.text, '10.8');
    assert.equal(labels.value_last_max.text, '18.0');
    assert.equal(labels.value_cur_maxavg.text, '10.8');
    assert.equal(labels.value_last_maxavg.text, '18.0');
    assert.equal(labels.value_avgwindow.text.trim(), '1s');
});

test('only integer settings from 1 through 120 determine allocation and FIT names', () => {
    for (const value of [121, 5000000, 0.5, '30', true, NaN, Infinity, {}, 1, 120]) {
        const size = value === 1 || value === 120 ? value : 10;
        const { fit, view } = field(value, false, n => {
            assert.equal(n, size);
            return new Array(n);
        });
        assert.equal(view._lap_speed_array.getSize(), size);
        assert.equal(fit[0].name, 'speed_floatavg_' + size + 's');
        assert.equal(fit[1].name, 'max_speed_floatavg_' + size + 's');
    }
});

test('bad readings cannot seed a lap, displace samples or resubmit stale FIT data', () => {
    const { view, sample, fit } = field(2);
    const bad = [null, -1, -Infinity, NaN, Infinity, 150.01, 1500, 2000, 4763019.5];
    view.onTimerStart();
    sample(...bad);
    assert.equal(view._lap_max_speed, null);
    sample(150, ...bad);
    assert.equal(view._lap_maxfloatavg_speed, null);
    sample(0);
    assert.equal(view._lap_max_speed, 150);
    assert.equal(fit[0].value, 270);
    const writes = fit[0].writes;
    sample(...bad);
    assert.equal(fit[0].writes, writes);
    sample(2);
    assert.equal(fit[0].value, 3.6);
    assert.equal(fit[1].value, 270);
});

test('repeated averages avoid FIT writes but a new lap can report the same average', () => {
    const { view, sample, fit } = field(2);
    view.onTimerStart();
    sample(2, 4);
    const writes = [fit[0].writes, fit[1].writes];
    sample(2, 4, 2, 4);
    assert.deepEqual([fit[0].writes, fit[1].writes], writes);
    view.onTimerLap();
    sample(4, 2);
    assert.equal(fit[0].writes, writes[0] + 1);
    assert.equal(fit[1].writes, writes[1]);
    sample(0, 0);
    assert.equal(fit[0].value, 0);
    assert.equal(fit[1].value, 10.8);
});

test('stop and restart retain the lap, including after auto-pause, but reset ends the activity', () => {
    const { view, sample, fit, resize, draw, screen } = field(2);
    resize();
    view.onTimerStart();
    sample(10);
    view.onTimerPause();
    view.onTimerStop();
    view.onTimerStart();
    sample(6);
    assert.equal(view._lap_maxfloatavg_speed, 8);
    view.onTimerLap();
    sample(3, 5);
    view.onTimerStop();
    view.onTimerReset();
    sample(100);
    draw();
    assert.equal(screen.labels.value.text, 'ready to start');
    assert.equal(view._lastlap_max_speed, null);
    assert.equal(view._lastlap_maxfloatavg_speed, null);
    assert.equal(view._lap_max_speed, null);
    assert.equal(view._lap_maxfloatavg_speed, null);
    assert.equal(fit[0].value, 0);
    assert.equal(fit[1].value, 0);
    view.onTimerStart();
    sample(1);
    assert.equal(view._lap_maxfloatavg_speed, null);
    sample(3);
    assert.equal(fit[1].value, 7.2);
});

test('a field opened during auto-pause starts sampling on resume', () => {
    const { view, sample } = field(1);
    view.onTimerPause();
    sample(8);
    view.onTimerResume();
    sample(2);
    assert.equal(view._lap_max_speed, 2);
    view.onTimerStop();
    view.onTimerResume(); // a stray resume must not undo an explicit stop
    sample(7);
    assert.equal(view._lap_max_speed, 2);
});

test('unchanged frames redraw without lookups, formatting, text or colour updates', () => {
    const { view, sample, resize, draw, screen } = field(2);
    resize();
    view.onTimerStart();
    sample(3, 3);
    draw();
    const counts = () => [screen.lookups, screen.formats, screen.texts, screen.colors];
    const previous = counts();
    for (let i = 0; i < 10; i++) { sample(1); draw(); }
    assert.equal(screen.draws, 11);
    assert.deepEqual(counts(), previous);
    screen.background = 'white';
    draw();
    assert.equal(screen.labels.value_cur_max.color, 'black');
    assert.equal(screen.labels.Background.color, 'white');
    assert.equal(screen.formats, previous[1]);
    sample(4);
    draw();
    assert.equal(screen.labels.value_cur_max.text, '14.4');
    assert.equal(screen.formats, previous[1] + 1);
    view.onTimerPause();
    draw();
    assert.equal(screen.labels.value_last_maxavg.text, 'stopped');
    view.onTimerResume();
    draw();
    assert.equal(screen.labels.value_last_maxavg.text, '-');
});

test('each layout respects width and obscurity and replaces cached labels', () => {
    const { view, sample, resize, draw, screen } = field(1);
    view.onTimerStart();
    sample(6);
    view.onTimerLap();
    sample(2);
    const cases = [[280, 0, true, true], [125, 0, true, false], [60, 0, false, false],
        [115, 3, false, true], [115, 6, false, true], [60, 3, false, false],
        [140, 9, false, false], [140, 12, false, false], [280, 15, true, true], [218, 5, true, true], [280, 0, true, true]];
    for (const [width, flags, last, period] of cases) {
        resize(width, flags);
        draw();
        const { value_cur_max: peak, value_cur_maxavg: avg, value_last_max: prev,
            value_last_maxavg: prevAvg, value_avgwindow: win } = screen.labels;
        assert.equal(peak.text, '7.2');
        assert.equal(peak.color, 'white');
        assert.equal(avg.text, '7.2');
        assert.equal(prev.text, last ? '21.6' : '', 'last lap at ' + width);
        assert.equal(prevAvg.text, last ? '21.6' : '');
        assert.equal(win.text.trim(), period ? '1s' : '', 'window at ' + width);
        if (!last) { assert.equal(peak.locX, width / 2); }
        if (!period && !last) { assert.equal(avg.locX, width / 2); }
        if (period) { assert.ok(Math.abs(win.locX - avg.locX) >= 36); }
    }
});

test('the first update can precede both layout and the first sample', () => {
    const { screen, draw } = field(10);
    draw();
    assert.equal(screen.labels.value.text, 'ready to start');
    assert.equal(screen.draws, 1);
});

test('stopped status fits separately from both peaks after a lap on medium fields', () => {
    const { screen, view, resize, draw, sample } = field(1);
    resize(125);
    view.onTimerStart();
    sample(50);
    view.onTimerLap();
    view.onTimerStop();
    draw();
    const { value_last_maxavg: last, value_cur_maxavg: current, value_avgwindow: period } = screen.labels;
    assert.equal(last.text, '180.0');
    assert.equal(current.text, 'stopped');
    assert.equal(period.text, '');
    assert.ok(last.locX - current.locX >= 48);
});

test('unchanged samples can skip averaging but still advance the circular index', () => {
    const { view, sample, fit } = field(3);
    const window = view._lap_speed_array;
    let averages = 0;
    const getAverage = window.getAverage;
    window.getAverage = () => { averages++; return getAverage(); };
    view.onTimerStart();
    sample(1, 2, 3);
    const initial = averages;
    sample(1, 2);
    assert.equal(averages, initial);
    sample(6);
    assert.equal(fit[0].value, 10.8);
});

test('narrow fields keep status text on screen and restore the active positions', () => {
    const { screen, view, resize, draw, sample } = field(1);
    resize(90);
    draw();
    assert.equal(screen.labels.label.text, '');
    assert.equal(screen.labels.value.text, 'ready');
    view.onTimerStart();
    sample(1);
    draw();
    const avg = screen.labels.value_cur_maxavg;
    const runningX = avg.locX;
    view.onTimerStop();
    draw();
    assert.equal(avg.text, 'stopped');
    assert.equal(avg.locX, 45);
    view.onTimerStart();
    draw();
    assert.equal(avg.locX, runningX);
    assert.equal(avg.text, '3.6');
    view.onTimerReset();
    resize(280);
    draw();
    assert.ok(screen.labels.label.text.startsWith('Lap max speed v'));
    assert.equal(screen.labels.value.text, 'ready to start');
});
