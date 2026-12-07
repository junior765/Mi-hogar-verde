const bounded = (value, max = Infinity) => Math.max(0, Math.min(max, Number(value) || 0))

export function simulate(options = {}) {
  const { appliances = [], generators = [], environment = {} } = options || {}
  const applianceList = Array.isArray(appliances) ? appliances : []
  const generatorList = Array.isArray(generators) ? generators : []
  const env = environment || {}
  const daylight = Array.from({ length: 24 }, (_, hour) => (
    hour >= 6 && hour < 18 ? Math.sin(Math.PI * (hour - 5.5) / 12) : 0
  ))
  const daylightSum = daylight.reduce((sum, weight) => sum + weight, 0)
  const wind = bounded(env.wind, 60)
  const rows = daylight.map((weight, hour) => {
    let demand = 0, solar = 0, turbine = 0, biogas = 0
    for (const item of applianceList) {
      if (!item) continue
      const elapsed = (hour - bounded(item.start, 23) + 24) % 24
      demand += bounded(item.watts) * bounded(item.count) * bounded(item.hours - elapsed, 1) / 1000
    }
    for (const item of generatorList) {
      if (!item) continue
      const kw = bounded(item.watts) * bounded(item.count) / 1000
      if (item.kind === 'solar') {
        solar += kw * bounded(env.sun, 12) * bounded(item.performance / 100, 1) * weight / daylightSum
      }
      if (item.kind === 'wind' && wind >= 3 && wind < 25) {
        turbine += kw * bounded((wind ** 3 - 3 ** 3) / (12 ** 3 - 3 ** 3), 1)
      }
      if (item.kind === 'gas') {
        biogas += bounded(item.volume) * bounded(item.methane / 100, 1) * 9.97 * bounded(item.efficiency / 100, 1) * bounded(item.count) / 24
      }
    }
    const generation = solar + turbine + biogas
    return { hour, demand, solar, turbine, biogas, generation,
      grid: Math.max(0, demand - generation), excess: Math.max(0, generation - demand) }
  })
  const total = Object.fromEntries(['demand','solar','turbine','biogas','generation','grid','excess']
    .map(key => [key, rows.reduce((sum, row) => sum + row[key], 0)]))
  return { rows, ...total, balance: total.generation - total.demand,
    independence: total.demand ? 100 * (1 - total.grid / total.demand) : null,
    peak: Math.max(...rows.map(row => row.demand)) }
}
