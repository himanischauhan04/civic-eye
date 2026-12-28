"""Where should the map open? A pure function, so it is easy to test without a database.

Idea: look at where the newest reports are, ignore the few that are far from the rest, and add a little margin.
"Far from the rest" is handled with percentiles: we use the 10th to 90th percentile of the longitudes and of the
latitudes instead of the minimum and maximum. One report in another country then cannot stretch the box
over half the world, while ordinary spread inside a city is kept. With fewer than 10 reports we do not trim at
all (with so few, a far one may be the only other data we have), so the box covers every one of them.
"""

SAMPLE_SIZE = 200  # how many of the newest reports to look at
LOW, HIGH = 0.10, 0.90  # percentiles that bound the box
TRIM_FROM = 10  # below this many reports nobody is "an outlier": the box simply covers all of them
PADDING = 0.15  # extra room on each side, as a share of the box size
MIN_SPAN = 0.01  # degrees (about 1.1 km): the box is never smaller than this, so one report is not zoomed to a dot


def percentile(sorted_values, fraction):
    """Linear interpolation between neighbours (the same method as NumPy's default)."""
    if len(sorted_values) == 1:
        return sorted_values[0]
    position = fraction * (len(sorted_values) - 1)
    below = int(position)
    above = min(below + 1, len(sorted_values) - 1)
    return sorted_values[below] + (sorted_values[above] - sorted_values[below]) * (position - below)


def _axis(values, limit):
    ordered = sorted(values)
    if len(ordered) < TRIM_FROM:
        low, high = ordered[0], ordered[-1]
    else:
        low, high = percentile(ordered, LOW), percentile(ordered, HIGH)
    centre = (low + high) / 2
    half = max((high - low) / 2 * (1 + PADDING), MIN_SPAN / 2)
    return max(-limit, centre - half), min(limit, centre + half)


def extent_box(points):
    """points = [(longitude, latitude), ...]. Returns (west, south, east, north), or None if there are no points."""
    if not points:
        return None
    west, east = _axis([p[0] for p in points], 180)
    south, north = _axis([p[1] for p in points], 90)
    return round(west, 6), round(south, 6), round(east, 6), round(north, 6)
