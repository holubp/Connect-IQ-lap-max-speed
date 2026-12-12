// Adapt the actual view methods, including layout, to an isolated JS context.
// This is a behavioural fixture. It cannot reproduce Garmin's VM or renderer.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../source/LapMaxSpeedView.mc'), 'utf8');
const layout = readFileSync(join(__dirname, '../resources/layouts/layouts.xml'), 'utf8');
const code = source.slice(source.indexOf('hidden var appVersion'), source.lastIndexOf('}'))
    .replace(/\/\/.*$/gm, '')
    .replace(/ as [\w.<>]+(?: or Null)?/g, '')
    .replace(/hidden var (\w+);/g, 'var $1 = null;')
    .replace(/hidden (?:var|const) /g, 'var ')
    .replace(/(\d+\.\d+)d\b/g, '$1') // JS numbers are binary64.
    .replace(/(\w+) instanceof Lang.Number/g, 'Number.isInteger($1)')
    .replace(/class AveragingBoundedArray \{([\s\S]*?)\n    \}/, (_, block) =>
        'function AveragingBoundedArray(size) {' + block.replace('new[size]', 'allocate(size)') +
        'initialize(size); return { store, getSize, getAverage, clear }; }')
    .replace(/Application has :(\w+)/g, '("$1" in Application)')
    .replace(/:(\w+)\s*=>/g, '$1:');

function field(period, statute = false, allocate = size => new Array(size)) {
    const fit = {};
    const System = { UNIT_STATUTE: 1, getDeviceSettings: () => ({ paceUnits: statute ? 1 : 0 }) };
    const screen = { width: 280, flags: 0, background: 'black', draws: 0,
        formats: 0, lookups: 0, colors: 0, texts: 0 };
    const dc = {
        getWidth: () => screen.width,
        getTextWidthInPixels: (text, font) => text.length * (font === 'tiny' ? 10 : 8),
        getTextDimensions(text, font) {
            return [this.getTextWidthInPixels(text, font), font === 'tiny' ? 20 : 16];
        }
    };
    const context = vm.createContext({
        System, Toybox: { System }, allocate, screen,
        OBSCURE_LEFT: 1, OBSCURE_RIGHT: 4, OBSCURE_TOP: 2, OBSCURE_BOTTOM: 8,
        DataField: { initialize() {}, getObscurityFlags() {
            if (!screen.drawing) { throw new Error('obscurity flags requested outside onUpdate'); }
            return screen.flags;
        } },
        Graphics: { FONT_TINY: 'tiny', FONT_XTINY: 'xtiny', COLOR_BLACK: 'black',
            COLOR_WHITE: 'white', COLOR_DK_GRAY: 'dark', COLOR_LT_GRAY: 'light' },
        Rez: { Layouts: { MainLayout() {} } },
        getBackgroundColor: () => screen.background,
        View: {
            setLayout() {
                screen.labels = {};
                for (const [, id] of layout.matchAll(/<label id="([^"]+)"/g)) {
                    screen.labels[id] = { locX: screen.width / 2, locY: 40,
                        setText(value) { this.text = value; screen.texts++; },
                        setColor(value) { this.color = value; screen.colors++; } };
                }
                screen.labels.Background = { setColor(value) { this.color = value; screen.colors++; } };
            },
            findDrawableById(id) { screen.lookups++; return screen.labels[id]; },
            onUpdate() { screen.draws++; }
        },
        Application: { Properties: { getValue: name => ({ avgPeriod: period })[name] } },
        FitContributor: { MESG_TYPE_RECORD: 'record', MESG_TYPE_SESSION: 'session' },
        createField(name, id, type, options) {
            fit[id] = { ...options, name, writes: 0,
                setData(value) { this.value = value; this.writes++; } };
            return fit[id];
        }
    });
    vm.runInContext(`
        Number.prototype.toFloat = function () { return Math.fround(this); };
        Number.prototype.toNumber = function () { return Math.trunc(this); };
        Number.prototype.format = function (pattern) {
            screen.formats++;
            return pattern === '%3d' ? String(this).padStart(3) : this.toFixed(1);
        };
        ${code}
        initialize();
    `, context);
    const sample = (...speeds) => speeds.forEach(currentSpeed => context.compute({ currentSpeed }));
    function resize(width = 280, flags = 0) {
        screen.width = width;
        screen.flags = flags;
        context.onLayout(dc);
    }
    function draw() {
        screen.drawing = true;
        try { context.onUpdate(dc); }
        finally { screen.drawing = false; }
    }
    return { view: context, sample, fit, screen, resize, draw, dc };
}
module.exports = { field };
