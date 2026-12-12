import Toybox.Activity;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;
import Toybox.FitContributor;
import Toybox.System;

class LapMaxSpeedView extends WatchUi.DataField {

    hidden var appVersion = "1.4.2";
    hidden var label;
    hidden var _M_paused = false;
    hidden var _M_stopped = true;
    hidden var _lap_max_speed;
    hidden var _lastlap_max_speed;
    // Allow high-speed activities but reject extreme sensor spikes (m/s).
    hidden const MAX_SPEED_CHECK = 150.0;
    hidden var speedMultiplier = 3.6;

    class AveragingBoundedArray {
        hidden var _size as Number;
        hidden var _array as Array<Float>;
        hidden var _current_index = 0;
        hidden var _initialized_size = 0;
        hidden var _sum as Double = 0.0d;
        hidden var _untilRefresh = 1024;

        function initialize(size as Number) {
            _size = size;
            _array = new[size];
        }

        function clear() as Void {
            // No old slot is read until all slots have been overwritten.
            _current_index = 0;
            _initialized_size = 0;
            _sum = 0.0d;
            _untilRefresh = 1024;
        }

        // True when a full mean needs evaluating. An identical replacement
        // still advances the ring, but requires no arithmetic on the sum.
        function store(speed as Float) as Boolean {
            var slot = _current_index;
            _current_index++;
            if (_current_index == _size) {
                _current_index = 0;
            }
            _untilRefresh--;
            if (_initialized_size == _size) {
                var old = _array[slot];
                if (old == speed && _untilRefresh != 0) {
                    return false;
                }
                _sum -= old;
            } else {
                _initialized_size++;
            }
            _array[slot] = speed;
            _sum += speed;

            // Bound drift even on multi-day laps. All supported windows are
            // full by the first correction. Keep only the accumulator wide.
            if (_untilRefresh == 0) {
                var total = 0.0d;
                for (var i = 0; i < _size; i++) {
                    total += _array[i];
                }
                _sum = total;
                _untilRefresh = 1024;
            }
            return _initialized_size == _size;
        }

        function getSize() as Number {
            return _size;
        }

        function getAverage() as Float or Null {
            if (_initialized_size != _size) {
                return null;
            }
            return (_sum / _size).toFloat();
        }
    }

    hidden var _lap_speed_array;
    hidden var _lap_maxfloatavg_speed;
    hidden var _lastlap_maxfloatavg_speed;

    hidden var _refresh = true;
    hidden var _peakChanged = false;
    hidden var _averageChanged = false;
    hidden var _lastRecord;
    hidden var _windowText;

    function getPropertyValue(name as String) {
        try {
            if (Application has :Properties) {
                return Application.Properties.getValue(name);
            }
            else if (Application has :getApp) {
                return Application.getApp().getProperty(name);
            }
        }
        catch (ex) {}
        return 0;
    }

    hidden var _max_speed_floatavg;
    hidden var speedFloatAvgField = null;
    hidden var maxSpeedFloatAvgField = null;

    function initialize() {
        DataField.initialize();
        label = "Lap max speed v" + appVersion;

        var period = getPropertyValue("avgPeriod");
        if (!(period instanceof Lang.Number) || period < 1 || period > 120) {
            period = 10;
        }
        _lap_speed_array = new AveragingBoundedArray(period);
        _windowText = period.format("%3d") + "s";

        if (System.getDeviceSettings().paceUnits == System.UNIT_STATUTE) {
            speedMultiplier = 2.23694;
        }

        // FIT values always use km/h, independent of the display units.
        speedFloatAvgField = createField(
            "speed_floatavg_" + period + "s", 0, FitContributor.DATA_TYPE_FLOAT,
            {:mesgType=>FitContributor.MESG_TYPE_RECORD, :units=> "km/h"}
        );
        maxSpeedFloatAvgField = createField(
            "max_speed_floatavg_" + period + "s", 1, FitContributor.DATA_TYPE_FLOAT,
            {:mesgType=>FitContributor.MESG_TYPE_SESSION, :units=> "km/h"}
        );
        onTimerReset();
    }

    function onTimerPause() as Void {
        // This may be the first event when loaded during auto-pause.
        _M_paused = true;
        _refresh = true;
    }

    function onTimerResume() as Void {
        if (_M_paused) {
            onTimerStart();
        }
    }

    function onTimerStart() as Void {
        _M_paused = false;
        _M_stopped = false;
        _refresh = true;
    }

    function onTimerStop() as Void {
        _M_paused = false;
        _M_stopped = true;
        _refresh = true;
    }

    function clearLap() as Void {
        _lap_max_speed = null;
        _lap_maxfloatavg_speed = null;
        _lastRecord = null;
        _lap_speed_array.clear();
        _refresh = true;
    }

    function onTimerLap() as Void {
        _lastlap_max_speed = _lap_max_speed;
        _lastlap_maxfloatavg_speed = _lap_maxfloatavg_speed;
        clearLap();
    }

    function onTimerReset() as Void {
        onTimerStop();
        clearLap();
        _lastlap_max_speed = null;
        _lastlap_maxfloatavg_speed = null;
        _max_speed_floatavg = 0.0;
        speedFloatAvgField.setData(0.0);
        maxSpeedFloatAvgField.setData(0.0);
    }

    function speedToKmh(s as Lang.Float or Null) {
        if (s == null) {
            return "-";
        }
        return (s * speedMultiplier).format("%0.1f");
    }

    hidden var _background;
    hidden var _labelView;
    hidden var _status;
    hidden var _peak;
    hidden var _average;
    hidden var _previousPeak;
    hidden var _previousAverage;
    hidden var _window;
    hidden var _averageX;
    hidden var _readyLabel;
    hidden var _readyText;
    hidden var _backgroundColor;
    hidden var _layoutPending = true;
    hidden var showLastLap;
    hidden var showAvgWindow;

    // Layout objects belong to this particular field size. Always discard the
    // old references and recalculate both rows on a resize or obscurity change.
    function onLayout(dc as Dc) as Void {
        View.setLayout(Rez.Layouts.MainLayout(dc));
        _background = View.findDrawableById("Background") as Background;
        _labelView = View.findDrawableById("label") as Text;
        _status = View.findDrawableById("value") as Text;
        _peak = View.findDrawableById("value_cur_max") as Text;
        _average = View.findDrawableById("value_cur_maxavg") as Text;
        _previousPeak = View.findDrawableById("value_last_max") as Text;
        _previousAverage = View.findDrawableById("value_last_maxavg") as Text;
        _window = View.findDrawableById("value_avgwindow") as Text;
        _backgroundColor = null;
        _layoutPending = true;
        _refresh = true;
    }

    // Garmin makes obscurity flags available only during onUpdate.
    function positionLabels(dc as Dc) as Void {
        var width = dc.getWidth();
        var main = dc.getTextDimensions("888.8", Graphics.FONT_TINY);
        var sub = dc.getTextDimensions("888.8", Graphics.FONT_XTINY);
        var windowWidth = dc.getTextWidthInPixels("888s", Graphics.FONT_XTINY);
        var gap = dc.getTextWidthInPixels("  ", Graphics.FONT_XTINY);
        _readyLabel = dc.getTextWidthInPixels(label, Graphics.FONT_XTINY) <= width ? label : "";
        _readyText = dc.getTextWidthInPixels("ready to start", Graphics.FONT_TINY) <= width
            ? "ready to start" : "ready";
        var column = main[0] > sub[0] ? main[0] : sub[0];
        var flags = DataField.getObscurityFlags();
        var edges = flags & (OBSCURE_LEFT | OBSCURE_RIGHT);
        // Full-width round fields can have both side bits set.
        var side = edges == OBSCURE_LEFT || edges == OBSCURE_RIGHT;
        showLastLap = !side && width >= 2 * column + gap;
        _labelView.locY -= 22;
        _peak.locY -= main[1] / 2;
        _previousPeak.locY -= main[1] / 2;
        _average.locY += sub[1] / 2;
        _previousAverage.locY += sub[1] / 2;
        _window.locY += sub[1] / 2;

        if (showLastLap) {
            showAvgWindow = width >= 2 * column + gap + windowWidth;
            var offset = (column + gap + (showAvgWindow ? windowWidth : 0)) / 2;
            _peak.locX -= offset;
            _average.locX -= offset;
            _previousPeak.locX += offset;
            _previousAverage.locX += offset;
        } else {
            showAvgWindow = !(side && (flags & OBSCURE_BOTTOM) != 0)
                && width >= sub[0] + gap + windowWidth;
            if (showAvgWindow) {
                var direction = (flags & OBSCURE_LEFT) != 0 ? -1 : 1;
                _average.locX -= direction * ((windowWidth + gap) / 2);
                _window.locX += direction * ((sub[0] + gap) / 2);
            }
        }
        _averageX = _average.locX;
    }

    function updateColors(color) as Void {
        _backgroundColor = color;
        _background.setColor(color);
        var dark = color == Graphics.COLOR_BLACK;
        var primary = dark ? Graphics.COLOR_WHITE : Graphics.COLOR_BLACK;
        var secondary = dark ? Graphics.COLOR_LT_GRAY : Graphics.COLOR_DK_GRAY;
        _status.setColor(primary);
        _peak.setColor(primary);
        _average.setColor(primary);
        _previousPeak.setColor(secondary);
        _previousAverage.setColor(secondary);
        _window.setColor(dark ? Graphics.COLOR_DK_GRAY : Graphics.COLOR_LT_GRAY);
    }

    // Only transitions and new layouts require replacing every label.
    function refreshLabels() as Void {
        var stopped = _M_paused || _M_stopped;
        var ready = stopped && _lap_max_speed == null && _lastlap_max_speed == null;
        var justLapped = stopped && _lap_max_speed == null;
        _labelView.setText(ready ? _readyLabel : "");
        _status.setText(ready ? _readyText : "");
        _peak.setText(justLapped ? "" : speedToKmh(_lap_max_speed));
        var statusHere = stopped && (!showLastLap || justLapped);
        _average.locX = stopped && !showLastLap ? _peak.locX : _averageX;
        _average.setText(ready ? "" : (statusHere ? "stopped" : speedToKmh(_lap_maxfloatavg_speed)));
        _previousPeak.setText(showLastLap && !ready ? speedToKmh(_lastlap_max_speed) : "");
        _previousAverage.setText(!showLastLap || ready ? "" :
            (stopped && !justLapped ? "stopped" : speedToKmh(_lastlap_maxfloatavg_speed)));
        _window.setText(!stopped && showAvgWindow ? _windowText : "");
    }

    function onUpdate(dc as Dc) as Void {
        if (_background == null) {
            onLayout(dc);
        }
        if (_layoutPending) {
            positionLabels(dc);
            _layoutPending = false;
        }
        var color = getBackgroundColor();
        if (color != _backgroundColor) {
            updateColors(color);
        }
        if (_refresh) {
            refreshLabels();
            _refresh = false;
        } else {
            if (_peakChanged) {
                _peak.setText(speedToKmh(_lap_max_speed));
            }
            if (_averageChanged) {
                _average.setText(speedToKmh(_lap_maxfloatavg_speed));
            }
        }
        _peakChanged = false;
        _averageChanged = false;
        // The system can invalidate the drawing surface even with unchanged data.
        View.onUpdate(dc);
    }

    // Sampling is independent of visibility. Invalid readings neither advance
    // the accepted-sample window nor submit the previous value again.
    function compute(info as Activity.Info) as Void {
        if (_M_paused || _M_stopped) {
            return;
        }
        var speed = info.currentSpeed;
        if (speed == null || !(speed >= 0.0 && speed <= MAX_SPEED_CHECK)) {
            return;
        }
        if (_lap_max_speed == null || speed > _lap_max_speed) {
            _lap_max_speed = speed;
            _peakChanged = true;
        }

        var average = speed;
        if (_lap_speed_array.getSize() > 1) {
            if (!_lap_speed_array.store(speed)) {
                return;
            }
            average = _lap_speed_array.getAverage();
        }
        if (average == null || average == _lastRecord) {
            return;
        }
        _lastRecord = average;
        var kmh = average * 3.6;
        speedFloatAvgField.setData(kmh);
        if (average > _max_speed_floatavg) {
            _max_speed_floatavg = average;
            maxSpeedFloatAvgField.setData(kmh);
        }
        if (_lap_maxfloatavg_speed == null || average > _lap_maxfloatavg_speed) {
            _lap_maxfloatavg_speed = average;
            _averageChanged = true;
        }
    }
}
