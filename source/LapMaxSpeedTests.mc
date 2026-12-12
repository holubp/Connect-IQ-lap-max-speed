// The compiler includes these functions only when building with -t.
(:test)
function fullWindowAndWrap(logger) {
    var window = new LapMaxSpeedView.AveragingBoundedArray(3);
    window.store(3.0);
    window.store(2.0);
    if (window.getAverage() != null) { return false; }
    window.store(1.0);
    if (window.getAverage() != 2.0) { return false; }
    window.store(0.0);
    return window.getAverage() == 1.0;
}

(:test)
function clearWindowAtLap(logger) {
    var window = new LapMaxSpeedView.AveragingBoundedArray(2);
    window.store(10.0);
    window.store(12.0);
    window.clear();
    window.store(1.0);
    if (window.getAverage() != null) { return false; }
    window.store(2.0);
    return window.getAverage() == 1.5;
}

// Exercise cancellation when 120 large Float samples leave the window.
// Record simulator observations separately from physical device measurements.
(:test)
function longestWindowPrecision(logger) {
    var window = new LapMaxSpeedView.AveragingBoundedArray(120);
    var start = Toybox.System.getTimer();
    for (var i = 0; i < 120; i++) {
        window.store(149.99);
    }
    for (var j = 0; j < 120; j++) {
        window.store(0.001);
        var mean = window.getAverage();
        var expected = (149.99d * (119 - j) + 0.001d * (j + 1)) / 120;
        if (mean == null || (expected - mean).abs() > 0.00002d) { return false; }
    }
    var elapsed = Toybox.System.getTimer() - start;
    var stats = Toybox.System.getSystemStats();
    Toybox.System.println("120-sample test ms=" + elapsed + " used=" + stats.usedMemory
        + " free=" + stats.freeMemory);
    var last = window.getAverage();
    return last != null && (last - 0.001).abs() < 0.0000001;
}

// Cross the periodic sum correction with a non-uniform full ring. Use
// repeated replacements to keep this within the simulator callback budget.
(:test)
function correctionAndNextEviction(logger) {
    var window = new LapMaxSpeedView.AveragingBoundedArray(3);
    for (var i = 0; i < 341; i++) {
        window.store(1.0);
        window.store(2.0);
        window.store(3.0);
    }
    window.store(7.0);
    if (window.getAverage() != 4.0) { return false; }
    window.store(8.0);
    return window.getAverage() == 6.0;
}
