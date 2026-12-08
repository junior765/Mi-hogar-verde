export const rooms = {
  living: { icon: 'sofa' }, kitchen: { icon: 'cooking-pot' }, bed: { icon: 'bed-double' },
  bath: { icon: 'bath' }, garage: { icon: 'car-front' }, terrace: { icon: 'armchair' }
}

export const renewables = {
  solar: { icon: 'sun', variant: 'mono', watts: 450, performance: 82 },
  wind: { icon: 'wind', variant: 'horizontal', watts: 800 },
  gas: { icon: 'leaf', volume: 1, methane: 60, efficiency: 30 }
}

export const storage = {
  battery: { icon: 'battery-charging', capacity: 5, power: 2.5, efficiency: 90, count: 1 }
}
export const batteryLimit = 20

export const variants = { solar: ['mono', 'bifacial', 'semi'], wind: ['horizontal', 'vertical'] }

export const devices = {
  fridge: { icon: 'refrigerator', hours: 16, start: 0, models: [80, 120, 180] },
  tv: { icon: 'tv', hours: 4, start: 18, models: [45, 90, 150] },
  microwave: { icon: 'microwave', hours: .25, start: 12, models: [1000, 1200, 1500] },
  washer: { icon: 'washing-machine', hours: 1, start: 10, models: [300, 500, 900] },
  computer: { icon: 'monitor', hours: 6, start: 9, models: [65, 150, 350] },
  fan: { icon: 'fan', hours: 8, start: 21, models: [40, 65, 90] },
  bulb: { icon: 'lightbulb', hours: 5, start: 18, models: [6, 10, 15] },
  ac: { icon: 'snowflake', hours: 5, start: 14, models: [700, 1000, 1500] },
  pump: { icon: 'droplets', hours: 1, start: 7, models: [350, 600, 1100] },
  custom: { icon: 'plug', hours: 1, start: 12, models: [] }
}

export const units = { kWh: 1, Wh: 1000, MWh: .001, MJ: 3.6, BTU: 3600000 / 1055.05585262 }
export const regionCurrencies = { PE: 'PEN', US: 'USD', MX: 'MXN', CO: 'COP', CL: 'CLP', AR: 'ARS',
  BO: 'BOB', EC: 'USD', ES: 'EUR', BR: 'BRL', CA: 'CAD', GB: 'GBP' }

export function deviceDefaults(kind, model = devices[kind].models.length ? 1 : null) {
  const { hours, start, models } = devices[kind]
  return { kind, hours, start, model, watts: models[model] ?? 100 }
}

export function demo() {
  return {
    width: 10, depth: 8, floors: 1, wall: '#f3e8d8', environment: { sun: 4.8, wind: 4.5 },
    tariff: { region: 'PE', currency: 'PEN', rate: 0, configured: false }, unit: 'kWh',
    rooms: Object.keys(rooms).slice(0, 4).map((kind, index) => ({
      id: 'room' + index, kind, floor: 0, x: index % 2 ? .25 : -.25, z: index < 2 ? .25 : -.25, rotation: 0
    })),
    generators: [
      ...[[-.28, -.20], [-.05, -.20], [.18, -.20], [-.28, .09], [-.05, .09], [.18, .09]]
        .map(([x, z], index) => ({ ...renewables.solar, kind: 'solar', id: 'pv' + index, count: 1, x, z, rotation: 0 })),
      { ...renewables.wind, kind: 'wind', id: 'wind', count: 1, x: .79, z: -.38, rotation: 0 },
      { ...renewables.gas, kind: 'gas', id: 'gas', count: 1, x: -.77, z: -.29, rotation: 0 }
    ],
    batteries: [],
    appliances: [
      { ...deviceDefaults('fridge'), id: 'fridge', roomId: 'room1', x: .37, z: .12, count: 1, rotation: 0 },
      { ...deviceDefaults('tv'), id: 'tv', roomId: 'room0', x: -.28, z: .07, count: 1, rotation: 0 },
      { ...deviceDefaults('bulb'), id: 'led', roomId: 'room2', x: -.24, z: -.21, count: 4, rotation: 0 }
    ]
  }
}

// Keeps projects from the original browser-only version readable.
const originalNames = {
  living: 'Sala', kitchen: 'Cocina', bed: 'Dormitorio', bath: 'Baño', garage: 'Garaje', terrace: 'Terraza',
  solar: 'Panel solar', wind: 'Aerogenerador', gas: 'Biodigestor', fridge: 'Refrigeradora', tv: 'Televisor',
  microwave: 'Microondas', washer: 'Lavadora', computer: 'Computadora', fan: 'Ventilador', bulb: 'Foco LED',
  ac: 'Aire acondicionado', pump: 'Bomba de agua', custom: 'Equipo manual'
}
const range = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

export function readProject(saved) {
  if (!saved || !Array.isArray(saved.rooms) || !Array.isArray(saved.generators) ||
      !Array.isArray(saved.appliances) || !saved.environment ||
      (saved.batteries !== undefined && !Array.isArray(saved.batteries))) return null
  const floors = Math.round(range(saved.floors, 1, 4, 1))
  const region = Object.hasOwn(regionCurrencies, saved.tariff?.region) ? saved.tariff.region : 'PE'
  const unit = Object.hasOwn(units, saved.unit) ? saved.unit : 'kWh'
  const ids = new Set()
  function placed(list, catalog, limit) {
    return list.filter(item => {
      if (!item || !Object.hasOwn(catalog, item.kind) || typeof item.id !== 'string' ||
          !/^[\w-]{1,80}$/.test(item.id) || ids.has(item.id)) return false
      ids.add(item.id)
      return true
    }).slice(0, limit).map(item => ({
      ...item,
      name: typeof item.name === 'string' && item.name !== originalNames[item.kind] ? item.name.trim().slice(0, 60) : '',
      x: range(item.x, -2, 2, 0), z: range(item.z, -2, 2, 0), rotation: range(item.rotation, 0, 2 * Math.PI, 0)
    }))
  }
  const validRooms = placed(saved.rooms, rooms, 16).map(({ id, name, kind, x, z, floor, rotation }) =>
    ({ id, name, kind, x, z, floor: Math.round(range(floor, 0, floors - 1, 0)), rotation }))
  const validGenerators = placed(saved.generators, renewables, 100).map(item => {
    const { id, name, kind, x, z, rotation } = item
    const generator = { id, name, kind, x, z, rotation, count: Math.round(range(item.count, 1, 100, 1)) }
    const defaults = renewables[kind]
    const manualUnit = item.manual?.unit
    if (Object.hasOwn(units, manualUnit) && Number.isFinite(item.manual?.value)) {
      generator.manual = { unit: manualUnit, value: range(item.manual.value, 0, 1e9, 0) }
    }
    if (kind === 'gas') {
      return { ...generator, volume: range(item.volume, 0, 1000, defaults.volume),
        methane: range(item.methane, 0, 100, defaults.methane),
        efficiency: range(item.efficiency, 0, 100, defaults.efficiency) }
    }
    generator.variant = variants[kind].includes(item.variant) ? item.variant : defaults.variant
    generator.watts = range(item.watts, 0, 1e5, defaults.watts)
    if (kind === 'solar') generator.performance = range(item.performance, 0, 100, defaults.performance)
    return generator
  })
  const validBatteries = placed(saved.batteries ?? [], storage, batteryLimit).map(item => {
    const { id, name, kind, x, z, rotation } = item
    const defaults = storage[kind]
    return { id, name, kind, x, z, rotation,
      capacity: range(item.capacity, 0, 1000, defaults.capacity),
      power: range(item.power, 0, 100, defaults.power),
      efficiency: range(item.efficiency, 1, 100, defaults.efficiency),
      count: Math.round(range(item.count, 1, 100, defaults.count)) }
  })
  const roomIds = new Set(validRooms.map(room => room.id))
  const validDevices = placed(saved.appliances, devices, 100).filter(item => roomIds.has(item.roomId)).map(item => {
    const { id, name, kind, x, z, rotation, roomId } = item
    const defaults = deviceDefaults(kind)
    const watts = range(item.watts, 0, 1e5, defaults.watts)
    const model = devices[kind].models.indexOf(watts)
    return { id, name, kind, x, z, rotation, roomId, watts, model: item.model === null || model < 0 ? null : model,
      count: Math.round(range(item.count, 1, 100, 1)), hours: range(item.hours, 0, 24, defaults.hours),
      start: Math.round(range(item.start, 0, 23, defaults.start)) }
  })
  return {
    width: range(saved.width, 6, 18, 10), depth: range(saved.depth, 6, 18, 8), floors,
    wall: /^#[\da-f]{6}$/i.test(saved.wall) ? saved.wall : '#f3e8d8',
    rooms: validRooms, generators: validGenerators, batteries: validBatteries, appliances: validDevices, unit,
    environment: { sun: range(saved.environment.sun, 0, 12, 4.8), wind: range(saved.environment.wind, 0, 60, 4.5) },
    tariff: { region, currency: regionCurrencies[region], rate: range(saved.tariff?.rate, 0, 1e6, 0),
      configured: saved.tariff?.configured === true }
  }
}
