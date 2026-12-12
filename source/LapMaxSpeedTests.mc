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
