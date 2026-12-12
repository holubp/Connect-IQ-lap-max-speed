const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

// Adapt the production window, initialization, timer, display and compute routines.
// Each field gets its own VM so instance variables cannot leak across tests.
const source = readFileSync(join(__dirname, '../source/LapMaxSpeedView.mc'), 'utf8');
const body = source.slice(source.indexOf('hidden var appVersion'), source.indexOf('    function getMaximum'))
    + source.slice(source.indexOf('    function setValueColors('), source.lastIndexOf('}'));
const code = body.replace(/\/\/.*$/gm, '')
    .replace(/ as [\w.<>]+(?: or Null)?/g, '')
    .replace(/hidden var (\w+);/g, 'var $1 = null;')
    .replace(/hidden var /g, 'var ')
    .replace(/class AveragingBoundedArray \{([\s\S]*?)\n    \}/, (_, block) =>
        'function AveragingBoundedArray(size) {' + block.replace('new[size]', 'new Array(size)') +
        'initialize(size); return { store, getSize, getAverage, clear }; }')
    .replace(/Application has :(\w+)/g, '("$1" in Application)')
    .replace(/:(\w+)\s*=>/g, '$1:');

function field(period, statute = false) {
    const fit = {};
    const System = { UNIT_STATUTE: 1, getDeviceSettings: () => ({ paceUnits: statute ? 1 : 0 }) };
    const context = vm.createContext({
        System, Toybox: { System }, DataField: { initialize() {} },
        Application: { Properties: { getValue: name => ({ avgPeriod: period })[name] } },
        FitContributor: { MESG_TYPE_RECORD: 'record', MESG_TYPE_SESSION: 'session' },
        createField(name, id, type, options) {
            fit[id] = { ...options, name, setData(value) { this.value = value; } };
            return fit[id];
        }
    });
    vm.runInContext(`
        Number.prototype.toFloat = function () { return Number(this); };
        Number.prototype.format = function (pattern) {
            return pattern === '%3d' ? String(this).padStart(3) : this.toFixed(1);
        };
        ${code}
        initialize();
    `, context);
    const sample = (...speeds) => speeds.forEach(currentSpeed => context.compute({ currentSpeed }));
    return { view: context, sample, fit };
}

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
    const { view, sample } = field(1);
    const layout = readFileSync(join(__dirname, '../resources/layouts/layouts.xml'), 'utf8');
    const labels = {};
    for (const [, id] of layout.matchAll(/<label id="([^"]+)"/g)) {
        labels[id] = { setText(value) { this.text = value; }, setColor(value) { this.color = value; } };
    }
    const background = { setColor(value) { this.color = value; } };
    Object.assign(view, {
        View: { findDrawableById: id => id === 'Background' ? background : labels[id], onUpdate() {} },
        getBackgroundColor: () => 'black',
        Graphics: { COLOR_BLACK: 'black', COLOR_WHITE: 'white', COLOR_DK_GRAY: 'dark', COLOR_LT_GRAY: 'light' }
    });
    view.onUpdate({});
    assert.equal(background.color, 'black');
    assert.equal(labels.value.color, 'white');
    assert.equal(labels.value.text, 'ready to start');
    view.onTimerStart();
    sample(5);
    view.onTimerLap();
    sample(3);
    view.onUpdate({});
    assert.equal(labels.value_cur_max.text, '10.8');
    assert.equal(labels.value_last_max.text, '18.0');
    assert.equal(labels.value_cur_maxavg.text, '10.8');
    assert.equal(labels.value_last_maxavg.text, '18.0');
    assert.equal(labels.value_avgwindow.text.trim(), '1s');
});
