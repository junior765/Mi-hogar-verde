"""Hourly household energy model in kWh for a representative day."""

import math


UNIT_TO_KWH = {
    "Wh": 0.001,
    "kWh": 1.0,
    "MWh": 1000.0,
    "MJ": 1 / 3.6,
    "BTU": 0.00029307107,
}

HOURS = range(24)
DAYLIGHT = tuple(
    math.sin(math.pi * (hour - 5.5) / 12) if 6 <= hour < 18 else 0.0
    for hour in HOURS
)
DAYLIGHT_TOTAL = sum(DAYLIGHT)
DAYLIGHT_PROFILE = tuple(weight / DAYLIGHT_TOTAL for weight in DAYLIGHT)


def _bounded(value, maximum):
    if not isinstance(value, (int, float, str)) or isinstance(value, bool):
        return 0.0
    try:
        value = float(value)
    except (ValueError, OverflowError):
        return 0.0
    return max(0.0, min(maximum, value)) if math.isfinite(value) else 0.0


def _object(value):
    return value if isinstance(value, dict) else {}


def _items(value):
    if isinstance(value, list):
        yield from (item for item in value if isinstance(item, dict))


def _power_kw(item, count):
    return _bounded(item.get("watts"), 100_000) * count / 1000


def _demand_hours(appliances):
    demand = [0.0] * 24
    for item in _items(appliances):
        power = _power_kw(item, _bounded(item.get("count"), 100))
        duration = _bounded(item.get("hours"), 24)
        start = int(_bounded(item.get("start"), 23))
        for hour in HOURS:
            elapsed = (hour - start) % 24
            demand[hour] += power * max(0.0, min(1.0, duration - elapsed))
    return demand


def _daily_generation(generators, environment):
    sun = _bounded(environment.get("sun"), 12)
    wind = _bounded(environment.get("wind"), 60)
    wind_fraction = 0.0
    if 3 <= wind < 25:
        wind_fraction = min(1.0, (wind**3 - 3**3) / (12**3 - 3**3))

    daily = {"solar": 0.0, "wind": 0.0, "gas": 0.0}
    for item in _items(generators):
        kind = item.get("kind")
        if not isinstance(kind, str) or kind not in daily:
            continue
        count = _bounded(item.get("count"), 100)
        manual = _object(item.get("manual"))
        unit = manual.get("unit")
        if "value" in manual and isinstance(unit, str) and unit in UNIT_TO_KWH:
            amount = _bounded(manual["value"], 1_000_000_000)
            daily[kind] += amount * UNIT_TO_KWH[unit] * count
        elif kind == "solar":
            performance = _bounded(item.get("performance"), 100) / 100
            daily[kind] += _power_kw(item, count) * sun * performance
        elif kind == "wind":
            daily[kind] += _power_kw(item, count) * wind_fraction * 24
        else:
            volume = _bounded(item.get("volume"), 1000)
            methane = _bounded(item.get("methane"), 100) / 100
            efficiency = _bounded(item.get("efficiency"), 100) / 100
            daily[kind] += volume * methane * 9.97 * efficiency * count
    return daily


def simulate(project=None):
    """Calculate hourly flows and totals from one project without mutating it."""
    project = _object(project)
    demand_hours = _demand_hours(project.get("appliances"))
    daily = _daily_generation(
        project.get("generators"), _object(project.get("environment"))
    )
    turbine = daily["wind"] / 24
    biogas = daily["gas"] / 24

    rows = []
    for hour, demand, daylight in zip(HOURS, demand_hours, DAYLIGHT_PROFILE):
        solar = daily["solar"] * daylight
        generation = solar + turbine + biogas
        rows.append({
            "hour": hour,
            "demand": demand,
            "solar": solar,
            "turbine": turbine,
            "biogas": biogas,
            "generation": generation,
            "grid": max(0.0, demand - generation),
            "excess": max(0.0, generation - demand),
        })

    totals = {
        name: sum(row[name] for row in rows)
        for name in ("demand", "solar", "turbine", "biogas", "generation", "grid", "excess")
    }
    demand = totals["demand"]
    rate = _bounded(_object(project.get("tariff")).get("rate"), 1_000_000)
    cost_daily = totals["grid"] * rate
    return {
        "rows": rows,
        **totals,
        "balance": totals["generation"] - demand,
        "independence": 100 * (1 - totals["grid"] / demand) if demand else None,
        "peak": max(demand_hours),
        "costDaily": cost_daily,
        "costMonthly": cost_daily * 30,
    }
