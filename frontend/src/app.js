import {
  createIcons, Zap, Box, House, Layers, Plus, Minus, Scan, RotateCcw,
  MousePointer2, SlidersHorizontal, ChartNoAxesCombined, Sun, Plug, Scale, ShieldCheck,
  Sofa, CookingPot, BedDouble, Bath, CarFront, Armchair, Wind, Leaf, Refrigerator,
  Tv, Microwave, WashingMachine, Monitor, Fan, Lightbulb, Snowflake, Droplets,
  Info, Move, RotateCw, Trash2, FilePlus, FolderOpen, Download, BatteryCharging, Cloud, X
} from 'lucide'
import {
  demo, readProject, rooms, renewables, variants, devices, units, regionCurrencies, deviceDefaults, storage, batteryLimit
} from './catalog.js'
import { translations } from './i18n.js'
import { createScene } from './scene.js'
import { createCloudProjects } from './cloud-projects.js'
import './style.css'

const icons = {
  Zap, Box, House, Layers, Plus, Minus, Scan, RotateCcw, MousePointer2,
  SlidersHorizontal, ChartNoAxesCombined, Sun, Plug, Scale, ShieldCheck, Sofa,
  CookingPot, BedDouble, Bath, CarFront, Armchair, Wind, Leaf, Refrigerator, Tv,
  Microwave, WashingMachine, Monitor, Fan, Lightbulb, Snowflake, Droplets, Info,
  Move, RotateCw, Trash2, FilePlus, FolderOpen, Download, BatteryCharging, Cloud, X
}
const $ = selector => document.querySelector(selector)
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char])
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value))
const roomTiles = [[-.25, .25], [.25, .25], [-.25, -.25], [.25, -.25]]
const projectKey = 'energy-home-project-v1'
const themeKey = 'energy-home-theme'
const languageKey = 'energy-home-language'
const themes = ['auto', 'light', 'dark']
const deviceModelLabels = ['lowModel', 'standardModel', 'highModel']
const unitChoices = Object.keys(units).map(unit => [unit, unit])
const importLimit = 1024 * 1024

function loadPreference(key, choices, fallback) {
  try {
    const value = localStorage.getItem(key)
    if (choices.includes(value)) return value
  } catch {}
  return fallback
}

let language = loadPreference(languageKey, Object.keys(translations), 'es')
let theme = loadPreference(themeKey, themes, 'auto')
let project = demo()
let storageAvailable = true
try {
  project = readProject(JSON.parse(localStorage.getItem(projectKey))) ?? project
} catch {}
let tab = 'build'
let interior = false
let floor = 0
let selected = null
let pending = null
let moving = false
let message = ['guide']
let simulation = null
let simulationState = 'loading'
let request

const tr = key => translations[language][key] ?? key
const locale = () => language === 'en' ? 'en-US' : 'es-PE'
const catalog = { ...rooms, ...renewables, ...devices, ...storage }
const itemName = item => item.name || tr(item.kind)
function category(kind) {
  if (kind === 'battery') return 'battery'
  if (Object.hasOwn(rooms, kind)) return 'room'
  return Object.hasOwn(renewables, kind) ? 'generator' : 'device'
}
const objects = () => [...project.rooms, ...project.generators, ...project.batteries, ...project.appliances]
const object = () => objects().find(item => item.id === selected)
const currentRoom = () => project.rooms.find(room => room.id === (object()?.roomId ?? selected))
const num = (value, digits = 2, maximumFractionDigits = digits) =>
  new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits }).format(value)
const energy = value => {
  const converted = value * units[project.unit]
  const digits = project.unit === 'MWh' ? 4 : 2
  const nearZero = Math.abs(converted) < .5 * 10 ** -digits
  return num(nearZero ? 0 : converted, digits)
}
const energyWithUnit = value => `${energy(value)} ${project.unit}`
const money = value => new Intl.NumberFormat(locale(), {
  style: 'currency', currency: project.tariff.currency, currencyDisplay: 'code'
}).format(value)

const viewport = $('#viewport')
let scene
try {
  scene = createScene(viewport, pick, drop)
} catch {
  viewport.classList.add('no-webgl')
  viewport.querySelectorAll('.scene-tools button').forEach(button => { button.disabled = true })
  message = ['webglHint']
}

function store(key, value) {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function persist() {
  storageAvailable = store(projectKey, JSON.stringify(project))
  $('#saved').textContent = tr(storageAvailable ? 'saved' : 'notSaved')
}

function translatePage() {
  document.documentElement.lang = language === 'en' ? 'en-US' : 'es'
  document.querySelectorAll('[data-text]').forEach(element => { element.textContent = tr(element.dataset.text) })
  document.querySelectorAll('[data-label]').forEach(element => {
    const label = tr(element.dataset.label)
    element.setAttribute('aria-label', label)
    element.title = label
  })
  $('#metrics').setAttribute('aria-label', tr('metrics'))
  $('#tabs').setAttribute('aria-label', tr('tools'))
  $('#language').setAttribute('aria-label', tr('language'))
  $('#theme').setAttribute('aria-label', tr('theme'))
  $('#language').value = language
  $('#theme').innerHTML = options(themes.map(key => [key, tr(key)]), theme)
  $('#scene-label').textContent = tr(scene ? 'sceneBadge' : 'webglBadge')
  $('#saved').textContent = tr(storageAvailable ? 'saved' : 'notSaved')
  status(...message)
  cloudProjects.translate()
}

function status(key = scene ? 'guide' : 'webglHint', name) {
  message = [key, name]
  $('#hint').textContent = name ? `${name} · ${tr(key)}` : tr(key)
}

function options(choices, selectedValue) {
  return choices.map(([value, label]) =>
    `<option value="${escape(value)}"${String(value) === String(selectedValue) ? ' selected' : ''}>${escape(label)}</option>`
  ).join('')
}

function selectField(label, name, value, choices) {
  return `<label class="field"><span>${label}</span><select data-field="${name}">${options(choices, value)}</select></label>`
}

function numberField(label, name, value, min, max, step = 'any') {
  return `<label class="field"><span>${label}</span><input data-field="${name}" type="number" value="${value}"
     min="${min}" max="${max}" step="${step}" inputmode="decimal"></label>`
}

function itemCard(kind, detail, variant) {
  const key = variant ? `${kind}:${variant}` : kind
  return `<button class="item${pending === key ? ' armed' : ''}" draggable="true" data-add="${key}"
      aria-pressed="${pending === key}">
    <span class="item-icon ${kind}">${icon(catalog[kind].icon)}</span>
    <span><b>${tr(kind)}</b><small>${detail}</small></span>${icon('plus')}
  </button>`
}

function renderLibrary() {
  const tabs = [['build', 'house'], ['energy', 'zap'], ['devices', 'plug']]
  $('#tabs').innerHTML = tabs.map(([id, graphic]) =>
    `<button data-tab="${id}" class="${tab === id ? 'active' : ''}" aria-pressed="${tab === id}">
      ${icon(graphic)}${tr(id)}
    </button>`
  ).join('')
  if (tab === 'build') {
    $('#library').innerHTML = `<div class="library-label">${tr('configuration')}</div>
      <div class="floor-step"><span>${icon('layers')} ${tr('floors')}</span>
      <div><button data-level="-1" aria-label="${tr('removeFloor')}" ${project.floors === 1 ? 'disabled' : ''}>−</button>
      <b>${project.floors}</b>
      <button data-level="1" aria-label="${tr('addFloor')}" ${project.floors === 4 ? 'disabled' : ''}>+</button></div></div>
      <div class="library-label space">${tr('rooms')}</div>
      <div class="items">${Object.keys(rooms).map(kind => itemCard(kind, tr('module'))).join('')}</div>`
  }
  if (tab === 'energy') {
    const cards = Object.entries(variants).flatMap(([kind, values]) =>
      values.map(value => itemCard(kind, tr(value), value))
    )
    $('#library').innerHTML = `<div class="library-label">${tr('renewables')}</div>
      <div class="items">${cards.join('')}${itemCard('gas', tr('gasDetail'))}</div>
      <div class="library-label space">${tr('storage')}</div>
      <div class="items">${itemCard('battery', `${num(storage.battery.capacity, 0, 2)} kWh · ${num(storage.battery.power, 0, 2)} kW`)}</div>
      <div class="library-label space">${tr('conditions')}</div>
      ${numberField(tr('sunHours'), 'env.sun', project.environment.sun, 0, 12)}
      ${numberField(tr('windSpeed'), 'env.wind', project.environment.wind, 0, 60)}`
  }
  if (tab === 'devices') {
    $('#library').innerHTML = `<div class="library-label">${tr('catalog')}</div>
      <p class="library-note">${tr('catalogNote')}</p>
      <div class="items">${Object.keys(devices).map(kind => {
        const { watts, hours } = deviceDefaults(kind)
        const detail = kind === 'custom' ? tr('manualModel') : `${num(watts, 0)} W · ${num(hours, 0, 2)} ${tr('hoursDay')}`
        return itemCard(kind, detail)
      }).join('')}</div>`
  }
}

function renderInspector() {
  const item = object()
  const choices = [['', tr('home')], ...objects().map(entry => {
    const room = project.rooms.find(room => room.id === (entry.roomId ?? entry.id))
    const description = room ? `${tr('floor')} ${room.floor + 1}` :
      tr(entry.variant ?? (entry.kind === 'battery' ? 'storage' : 'renewables'))
    return [entry.id, `${itemName(entry)} · ${description}`]
  })]
  const chooser = selectField(tr('placed'), 'selected', selected ?? '', choices)
  if (!item) {
    $('#inspector').innerHTML = `${chooser}<div class="divider"></div>
      <div class="selected-title"><span class="item-icon">${icon('house')}</span>
      <div><b>${tr('home')}</b><small>${tr('general')}</small></div></div>
      <div class="library-label space">${tr('dimensions')}</div>
      <div class="form-row">${numberField(tr('width'), 'width', project.width, 6, 18)}
      ${numberField(tr('depth'), 'depth', project.depth, 6, 18)}</div>
      <label class="field color"><span>${tr('wall')}</span><input data-field="wall" type="color" value="${project.wall}"></label>
      <div class="help">${icon('info')}<span>${tr('inspectorHelp')}</span></div>`
    return
  }
  const type = category(item.kind)
  const subtitle = {
    room: `${tr('floor')} ${item.floor + 1}`,
    device: currentRoom() ? itemName(currentRoom()) : '',
    generator: tr('renewables'),
    battery: tr('storage')
  }[type]
  let fields = `<label class="field"><span>${tr('name')}</span>
    <input data-field="name" maxlength="60" value="${escape(itemName(item))}"></label>`
  if (type === 'room') {
    const inventory = project.appliances.filter(device => device.roomId === item.id)
    const consumption = inventory.reduce((sum, device) => sum + device.watts * device.hours * device.count / 1000, 0)
    fields += `<div class="room-energy"><span>${tr('dailyDemand')}</span><b>${energyWithUnit(consumption)}</b></div>
      <div class="library-label space">${tr('deviceRoom')}</div>
      ${inventory.length ? inventory.map(device =>
        `<button class="inventory" data-select="${device.id}">${icon(devices[device.kind].icon)}${escape(itemName(device))}</button>`
      ).join('') : `<p class="library-note">${tr('noDevices')}</p>`}
      <button class="secondary" data-tab="devices">${icon('plus')} ${tr('openCatalog')}</button>`
  }
  if (type === 'device') {
    const models = devices[item.kind].models
    if (models.length) {
      const choices = models.map((rating, index) => [index, `${tr(deviceModelLabels[index])} · ${num(rating, 0)} W`])
      choices.push(['', tr('manualModel')])
      fields += selectField(tr('model'), 'model', item.model ?? '', choices)
    }
    fields += numberField(tr('watts'), 'watts', item.watts, 0, 1e5)
    fields += numberField(tr('count'), 'count', item.count, 1, 100, 1)
    fields += numberField(tr('hours'), 'hours', item.hours, 0, 24)
    fields += numberField(tr('start'), 'start', item.start, 0, 23, 1)
    fields += `<div class="room-energy"><span>${tr('dailyDemand')}</span>
      <b>${energyWithUnit(item.watts * item.hours * item.count / 1000)}</b></div>`
  }
  if (type === 'battery') {
    fields += numberField(tr('batteryCapacity'), 'capacity', item.capacity, 0, 1000)
    fields += numberField(tr('batteryPower'), 'power', item.power, 0, 100)
    fields += numberField(tr('batteryEfficiency'), 'efficiency', item.efficiency, 1, 100)
    fields += numberField(tr('count'), 'count', item.count, 1, 100, 1)
    fields += `<div class="room-energy"><span>${tr('storageCapacity')}</span><b>${energyWithUnit(item.capacity * item.count)}</b></div>`
  }
  if (type === 'generator') {
    if (variants[item.kind]) {
      const label = item.kind === 'solar' ? 'panelType' : 'rotorType'
      fields += selectField(tr(label), 'variant', item.variant, variants[item.kind].map(variant => [variant, tr(variant)]))
    }
    fields += numberField(tr('count'), 'count', item.count, 1, 100, 1)
    fields += selectField(tr('genMode'), 'mode', item.manual ? 'manual' : 'auto', [
      ['auto', tr('autoGeneration')], ['manual', tr('manualGeneration')]
    ])
    if (item.manual) {
      fields += selectField(tr('genUnit'), 'manual.unit', item.manual.unit, unitChoices)
      fields += numberField(`${tr('manualValue')} (${item.manual.unit})`, 'manual.value', item.manual.value, 0, 1e9)
      fields += `<p class="library-note">${tr(item.kind === 'solar' ? 'daylightProfile' : 'flatProfile')}</p>`
    } else if (item.kind === 'gas') {
      fields += numberField(tr('volume'), 'volume', item.volume, 0, 1000)
      fields += numberField(tr('methane'), 'methane', item.methane, 0, 100)
      fields += numberField(tr('efficiency'), 'efficiency', item.efficiency, 0, 100)
    } else {
      fields += numberField(tr(item.kind === 'solar' ? 'solarWatts' : 'watts'), 'watts', item.watts, 0, 1e5)
      if (item.kind === 'solar') fields += numberField(tr('performance'), 'performance', item.performance, 0, 100)
    }
  }
  const photoName = item.kind === 'gas' ? 'gas' : `${item.kind}-${item.variant}`
  const reference = type === 'generator' ? `<img class="source-reference" src="/references/${photoName}.webp"
    alt="${tr(item.kind)}${item.variant ? ` · ${tr(item.variant)}` : ''}" loading="lazy">` : ''
  $('#inspector').innerHTML = `${chooser}<div class="divider"></div>
    <div class="selected-title"><span class="item-icon ${item.kind}">${icon(catalog[item.kind].icon)}</span>
    <div><b>${escape(itemName(item))}</b><small>${escape(subtitle)}</small></div></div>
    ${reference}${fields}
    <div class="object-actions">
      <button data-action="move" aria-label="${tr('move')}" title="${tr('move')}" ${scene ? '' : 'disabled'}>${icon('move')}</button>
      <button data-action="rotate" aria-label="${tr('rotate')}" title="${tr('rotate')}">${icon('rotate-cw')}</button>
      <button class="delete" data-action="remove" aria-label="${tr('remove')}" title="${tr('remove')}">${icon('trash-2')}</button>
    </div>`
}

function renderAnalysisSettings() {
  const regionNames = new Intl.DisplayNames([locale()], { type: 'region' })
  const regionChoices = Object.entries(regionCurrencies).map(([region, currency]) => [region, `${regionNames.of(region)} (${currency})`])
  const tariffLabel = `${tr('tariff')} (${project.tariff.currency}/kWh)`
  $('#analysis-settings').innerHTML = `<div class="settings-grid">
      ${selectField(tr('displayUnit'), 'unit', project.unit, unitChoices)}
      ${selectField(tr('region'), 'region', project.tariff.region, regionChoices)}
      ${numberField(tariffLabel, 'tariff', project.tariff.configured ? project.tariff.rate : '', 0, 1e6)}
    </div><small class="rate-note">${tr('tariffNote')}</small>`
}

const hourLabel = hour => `${String(hour).padStart(2, '0')}:00`
const timeAxis = '<div class="axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>'
const storageFlows = [
  ['charged', 'storageCharged'], ['discharged', 'storageDischarged'], ['stored', 'storageStored'], ['losses', 'storageLosses']
]

function renderStorage(data, showDetails) {
  const stats = [['capacity', 'storageCapacity'], ...storageFlows.map(([key, label]) =>
    [key, key === 'stored' ? 'storageEnd' : label])]
  return `<section class="storage-results" aria-labelledby="storage-title">
    <h3 id="storage-title">${icon('battery-charging')}${tr('storage')}</h3>
    <p class="library-note">${tr('storageNote')}</p>
    <dl class="storage-summary">${stats.map(([key, label]) =>
      `<div><dt>${tr(label)}</dt><dd>${energyWithUnit(data.storage[key])}</dd></div>`
    ).join('')}</dl>
    <p class="storage-chart-label">${tr('storageChart')}</p>
    <div class="bars storage-bars" aria-hidden="true">${data.rows.map(({ storage: { stored } }) =>
      `<div class="bar-group"><div style="height:${data.storage.capacity ? stored / data.storage.capacity * 100 : 0}%"></div></div>`
    ).join('')}</div>
    ${timeAxis}
    <details id="storage-details"${showDetails ? ' open' : ''}>
      <summary>${tr('storageHourly')}</summary>
      <div class="storage-table" role="region" aria-label="${tr('storageHourly')}" tabindex="0">
        <table>
          <thead><tr><th scope="col">${tr('hour')}</th>${storageFlows.map(([, label]) =>
            `<th scope="col">${tr(label)}</th>`
          ).join('')}</tr></thead>
          <tbody>${data.rows.map(row => `<tr><th scope="row">${hourLabel(row.hour)}</th>${storageFlows.map(([key]) =>
            `<td>${energyWithUnit(row.storage[key])}</td>`
          ).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </details>
  </section>`
}

function renderEnergy() {
  const data = simulation
  const result = data && (Math.abs(data.balance) < 1e-8 ? 'equilibrium' : data.balance > 0 ? 'surplus' : 'deficit')
  const balanceSign = data && data.balance * units[project.unit] >= (project.unit === 'MWh' ? .00005 : .005) ? '+' : ''
  const balance = data ? `${balanceSign}${energy(data.balance)}` : '—'
  const cards = [
    ['sun', 'generation', 'dailyGeneration', data ? energy(data.generation) : '—', project.unit, 'generationSources'],
    ['plug', 'demand', 'dailyDemand', data ? energy(data.demand) : '—', project.unit, 'installedDevices'],
    ['scale', 'balance', 'dailyBalance', balance, project.unit, result],
    ['shield-check', 'independence', 'independence', data?.independence != null ? num(data.independence, 0) : '—', '%', 'coverage']
  ]
  $('#metrics').innerHTML = cards.map(([graphic, color, label, value, unit, caption]) =>
    `<article class="metric"><span class="metric-icon ${color}">${icon(graphic)}</span>
      <div><h2>${tr(label)}</h2><div class="metric-value">${value} <small>${unit}</small></div>
      ${caption ? `<p>${tr(caption)}</p>` : ''}</div></article>`
  ).join('')
  $('#chart').setAttribute('aria-busy', String(simulationState === 'loading'))
  if (!data) {
    $('#chart').innerHTML = simulationState === 'error'
      ? `<p class="simulation-status" role="status">${tr('calcError')}
        <button type="button" class="button-secondary" id="retry">${tr('retry')}</button></p>`
      : `<p class="simulation-status" role="status">${tr('loading')}</p>`
    return
  }
  const maximum = Math.max(.01, ...data.rows.flatMap(row => [row.demand, row.generation]))
  const stats = [
    ['grid', energyWithUnit(data.grid)], ['excess', energyWithUnit(data.excess)],
    ['peak', `${num(data.peak)} kW`], ['monthlyBalance', energyWithUnit(data.balance * 30)],
    ['dailyCost', project.tariff.configured ? (simulationState === 'ready' ? money(data.costDaily) : '—') : tr('enterTariff')],
    ['monthlyCost', project.tariff.configured ? (simulationState === 'ready' ? money(data.costMonthly) : '—') : tr('enterTariff')]
  ]
  const sourceTotals = [['solar', data.solar], ['wind', data.turbine], ['gas', data.biogas]]
  const pendingStatus = simulationState === 'loading' ? `<p class="simulation-status" role="status">${tr('loading')}</p>` : ''
  const showDetails = $('#storage-details')?.open
  $('#chart').innerHTML = `${pendingStatus}<div class="chart-summary">${stats.map(([label, value]) =>
    `<div><small>${tr(label)}</small><b>${value}</b></div>`
  ).join('')}</div>
    <div class="source-summary">${sourceTotals.map(([label, value]) =>
      `<span>${tr(label)} <b>${energyWithUnit(value)}</b></span>`
    ).join('')}</div>
    <div class="bars" role="group" aria-label="${tr('hourlyGraph')}">
      ${data.rows.map(row => {
        const hour = hourLabel(row.hour)
        const label = `${hour} · ${tr('generation')} ${energyWithUnit(row.generation)} · ${tr('demand')} ${energyWithUnit(row.demand)}`
        return `<div class="bar-group" tabindex="0" aria-label="${label}" title="${label}">
          <div style="height:${row.generation / maximum * 100}%"></div>
          <div style="height:${row.demand / maximum * 100}%"></div>
        </div>`
      }).join('')}
    </div>
    ${timeAxis}
    <div class="legend"><span>${tr('generation')}</span><span>${tr('demand')}</span></div>
    ${project.batteries.length && data.storage ? renderStorage(data, showDetails) : ''}`
}

async function refreshSimulation() {
  request?.abort()
  const controller = new AbortController()
  request = controller
  simulationState = 'loading'
  renderEnergy()
  createIcons({ icons })
  const timeout = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch('api/simulate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(project), signal: controller.signal
    })
    if (!response.ok) throw new Error('Simulation request failed')
    const data = await response.json()
    if (request !== controller) return
    if (!Array.isArray(data.rows) || data.rows.length !== 24) throw new Error('Invalid simulation response')
    simulation = data
    simulationState = 'ready'
  } catch {
    if (request !== controller) return
    simulation = null
    simulationState = 'error'
  } finally {
    clearTimeout(timeout)
    if (request === controller) {
      renderEnergy()
      createIcons({ icons })
    }
  }
}

function render({ energyChanged = false, modelChanged = true, settingsChanged = false } = {}) {
  const activeElement = document.activeElement
  const key = ['field', 'tab', 'add', 'action', 'level'].find(key => activeElement?.dataset[key] != null)
  const equivalent = key ? `[data-${key}="${CSS.escape(activeElement.dataset[key])}"]` : activeElement?.id === 'floor' ? '#floor' : null
  const libraryScroll = $('#library').scrollTop
  const inspectorScroll = $('#inspector').scrollTop
  renderLibrary()
  renderInspector()
  if (settingsChanged) renderAnalysisSettings()
  if (energyChanged) renderEnergy()
  $('#scene-meta').textContent = `${num(project.width, 0, 2)} × ${num(project.depth, 0, 2)} m · ${project.floors} ${tr(project.floors === 1 ? 'floorSmall' : 'floorsSmall')}`
  $('#outside').setAttribute('aria-pressed', String(!interior))
  $('#inside').setAttribute('aria-pressed', String(interior))
  const floors = Array.from({ length: project.floors }, (_, index) => [index, `${tr('floor')} ${index + 1}`])
  $('#floor-control').innerHTML = `<select aria-label="${tr('visibleFloor')}" id="floor">${options(floors, floor)}</select>`
  viewport.classList.toggle('placing', !!pending || moving)
  if (modelChanged) scene?.update(project, interior, floor, selected)
  createIcons({ icons })
  $('#library').scrollTop = libraryScroll
  $('#inspector').scrollTop = inspectorScroll
  if (equivalent && !activeElement.isConnected) $(equivalent)?.focus({ preventScroll: true })
}

function commit({ calculate = true, modelChanged = true, settingsChanged = false } = {}) {
  persist()
  render({ energyChanged: !calculate && settingsChanged, modelChanged, settingsChanged })
  if (calculate) refreshSimulation()
}

function setView(inside) {
  interior = inside
  pending = null
  moving = false
  const item = object()
  const type = item && category(item.kind)
  if (item && (inside && item.kind === 'solar' || !inside && (type === 'room' || type === 'device'))) selected = null
  status()
  render()
}

function arm(key) {
  const [kind] = key.split(':')
  const type = category(kind)
  if ((type === 'device' && project.appliances.length >= 100) ||
      (type === 'generator' && project.generators.length >= 100) ||
      (type === 'battery' && project.batteries.length >= batteryLimit)) {
    status('tooMany')
    return false
  }
  if (type === 'device' && currentRoom()?.floor !== floor) {
    const room = project.rooms.find(room => room.floor === floor)
    if (!room) { status('needRoom'); return false }
    selected = room.id
  }
  if (type === 'room' && project.rooms.filter(room => room.floor === floor).length >= roomTiles.length) {
    status('roomMax')
    return false
  }
  pending = key
  moving = false
  interior = type === 'room' || type === 'device'
  status(type === 'battery' ? 'placeBattery' : 'place')
  render()
  return true
}

function position(kind, point, room) {
  const type = category(kind)
  if (type === 'room') {
    const free = roomTiles.filter(([x, z]) => !project.rooms.some(entry =>
      entry.id !== room?.id && entry.floor === floor && entry.x === x && entry.z === z))
    if (!free.length) return null
    if (point) {
      const distance = ([x, z]) => Math.hypot(x - point.x, z - point.z)
      free.sort((a, b) => distance(a) - distance(b))
    }
    return { x: free[0][0], z: free[0][1] }
  }
  if (type === 'device') {
    if (!room) return null
    return {
      x: clamp(point?.x ?? room.x, room.x - .17, room.x + .17),
      z: clamp(point?.z ?? room.z, room.z - .17, room.z + .17)
    }
  }
  if (kind === 'solar') {
    return { x: clamp(point?.x ?? 0, -.5 + .9 / project.width, .5 - .9 / project.width),
      z: clamp(point?.z ?? .32, -.5 + .8 / project.depth, .5 - .8 / project.depth) }
  }
  const margin = .5 + 1.1 / project.width
  const x = point?.x ?? (kind === 'wind' || kind === 'battery' ? .78 : -.78)
  return { x: Math.sign(x || 1) * clamp(Math.abs(x), margin, .5 + 5.5 / project.width),
    z: clamp(point?.z ?? (kind === 'battery' ? .42 : .15), -.5 - 2.6 / project.depth, .5 + 2.6 / project.depth) }
}

function place(key, event) {
  const [kind, variant] = key.split(':')
  const type = category(kind)
  const point = event && scene?.point(event, kind)
  const targetRoom = type === 'device' && point && project.rooms.find(room =>
    room.floor === floor && Math.abs(room.x - point.x) <= .22 && Math.abs(room.z - point.z) <= .22)
  const room = targetRoom || currentRoom()
  const coordinates = position(kind, point, type === 'device' ? room : null)
  if (!coordinates) return
  // randomUUID is available on HTTPS and localhost. A fallback also supports local network previews.
  const id = globalThis.crypto?.randomUUID?.() ?? `item-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const item = { kind, name: '', ...coordinates, id, rotation: 0 }
  if (type === 'room') project.rooms.push({ ...item, floor })
  else if (type === 'device') project.appliances.push({ ...item, ...deviceDefaults(kind), roomId: room.id, count: 1 })
  else if (type === 'battery') project.batteries.push({ ...storage.battery, ...item })
  else project.generators.push({ ...renewables[kind], ...item, ...(variant ? { variant } : {}), count: 1 })
  selected = id
  pending = null
  commit({ calculate: type !== 'room' })
  status('added', itemName(item))
}

function drop(key, event) {
  const [kind, variant, extra] = key.split(':')
  if (!Object.hasOwn(catalog, kind) || extra || (variant && !variants[kind]?.includes(variant))) return
  if (arm(key)) place(key, event)
}

function choose(id) {
  selected = id || null
  $('#inspector').scrollTop = 0
  pending = null
  moving = false
  const item = object()
  if (item) {
    const room = currentRoom()
    interior = !!room
    if (room) floor = room.floor
  }
  status()
  render()
}

function pick(id, event) {
  if (pending) { place(pending, event); return }
  if (moving && object()) {
    const item = object()
    const point = scene.point(event, item.kind)
    const coordinates = position(item.kind, point, currentRoom())
    if (!coordinates) return
    if (category(item.kind) === 'room') {
      for (const device of project.appliances.filter(device => device.roomId === item.id)) {
        device.x += coordinates.x - item.x
        device.z += coordinates.z - item.z
      }
    }
    Object.assign(item, coordinates)
    moving = false
    commit({ calculate: false })
    status('moved', itemName(item))
    return
  }
  if (id !== selected) $('#inspector').scrollTop = 0
  selected = id ?? null
  render()
}

document.addEventListener('click', event => {
  const target = event.target.closest('button')
  if (!target) return
  const { tab: next, add, level, action, select } = target.dataset
  if (target.id === 'retry') refreshSimulation()
  if (next) {
    tab = next
    $('#library').scrollTop = 0
    pending = null
    moving = false
    status()
    render({ modelChanged: false })
  }
  if (add && arm(add) && (event.detail === 0 || !scene)) place(add)
  if (select) choose(select)
  if (level) {
    const maxFloor = Math.max(-1, ...project.rooms.map(room => room.floor))
    const nextFloor = project.floors + Number(level)
    if (nextFloor <= maxFloor) { status('floorOccupied'); return }
    project.floors = clamp(nextFloor, 1, 4)
    floor = Number(level) > 0 ? project.floors - 1 : Math.min(floor, project.floors - 1)
    if (Number(level) > 0) { interior = true; selected = null }
    pending = null
    moving = false
    status()
    commit({ calculate: false })
  }
  if (!action || !object()) return
  const item = object()
  if (action === 'move') {
    pending = null
    moving = true
    status('moveHere')
    render({ modelChanged: false })
  } else if (action === 'rotate') {
    item.rotation = (item.rotation + Math.PI / 2) % (Math.PI * 2)
    commit({ calculate: false })
  } else if (action === 'remove') {
    project.appliances = project.appliances.filter(device => device.id !== item.id && device.roomId !== item.id)
    project.rooms = project.rooms.filter(room => room.id !== item.id)
    project.generators = project.generators.filter(generator => generator.id !== item.id)
    project.batteries = project.batteries.filter(battery => battery.id !== item.id)
    selected = null
    moving = false
    status('removed', itemName(item))
    commit()
  }
})

document.addEventListener('dragstart', event => {
  const card = event.target.closest('[data-add]')
  if (card) event.dataTransfer.setData('text/plain', card.dataset.add)
})

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('#cloud-projects').open) {
    pending = null
    moving = false
    status()
    render({ modelChanged: false })
  }
})

document.addEventListener('change', event => {
  const input = event.target
  const field = input.dataset.field
  if (input.id === 'floor') {
    floor = Number(input.value)
    selected = null
    setView(true)
    return
  }
  if (!field) return
  const isNumber = input.type === 'number'
  if (isNumber && field !== 'tariff' && !Number.isFinite(input.valueAsNumber)) {
    render()
    return
  }
  const value = isNumber ? clamp(
    ['count', 'start'].includes(field) ? Math.round(input.valueAsNumber) : input.valueAsNumber || 0,
    Number(input.min), Number(input.max)
  ) : input.value
  if (field === 'selected') { choose(value); return }
  if (field === 'unit') {
    project.unit = value
    commit({ calculate: false, modelChanged: false, settingsChanged: true })
  } else if (field === 'region') {
    project.tariff = { region: value, currency: regionCurrencies[value], rate: 0, configured: false }
    commit({ modelChanged: false, settingsChanged: true })
  } else if (field === 'tariff') {
    Object.assign(project.tariff, { rate: value, configured: input.value !== '' })
    commit({ modelChanged: false, settingsChanged: true })
  } else if (field.startsWith('env.')) {
    project.environment[field.slice(4)] = value
    commit({ modelChanged: false })
  } else if (['width', 'depth', 'wall'].includes(field)) {
    project[field] = value
    commit({ calculate: false })
  } else if (object()) {
    const item = object()
    if (field === 'mode') {
      if (value === 'manual') item.manual = { value: 0, unit: project.unit }
      else delete item.manual
    } else if (field.startsWith('manual.')) {
      item.manual[field.slice(7)] = value
    } else if (field === 'model') {
      item.model = value === '' ? null : Number(value)
      if (item.model !== null) item.watts = devices[item.kind].models[item.model]
    } else {
      item[field] = field === 'name' ? value.trim().slice(0, 60) : value
      if (field === 'watts' && category(item.kind) === 'device') item.model = null
    }
    const visualOnly = ['name', 'variant'].includes(field)
    commit({ calculate: !visualOnly, modelChanged: field === 'variant' })
  }
})

$('#outside').onclick = () => setView(false)
$('#inside').onclick = () => setView(true)
$('#zoomIn').onclick = () => scene?.zoom(.83)
$('#zoomOut').onclick = () => scene?.zoom(1.2)
$('#top').onclick = () => scene?.top()
$('#reset').onclick = () => scene?.reset()

function openProject(next, messageKey, linked = null) {
  cloudProjects.setLinked(linked)
  project = next
  selected = null
  pending = null
  moving = false
  floor = 0
  interior = false
  tab = 'build'
  simulation = null
  status(messageKey)
  commit({ settingsChanged: true })
  scene?.reset()
}

function compatibleProject(original) {
  const imported = readProject(original)
  if (!imported || ['rooms', 'generators', 'appliances', 'batteries'].some(key =>
    imported[key].length !== (original[key]?.length ?? 0))) return null
  return imported
}

const canReplace = () => !objects().length || window.confirm(tr('replaceProject'))
const cloudProjects = createCloudProjects({
  tr, locale, getProject: () => project, readProject: compatibleProject, canReplace, openProject
})

$('#new-project').onclick = () => {
  if (!canReplace()) return
  const empty = { ...demo(), rooms: [], generators: [], appliances: [], unit: project.unit, tariff: { ...project.tariff } }
  openProject(empty, 'blankProject')
}
$('#export-project').onclick = () => {
  const blob = new Blob([JSON.stringify({ version: 1, project }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'energy-home-3d.json'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
$('#import-project').onclick = () => $('#project-file').click()
$('#project-file').onchange = async event => {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  try {
    if (file.size > importLimit) throw new Error('Project file too large')
    const data = JSON.parse(await file.text())
    const original = data?.version === 1 ? data.project : data
    const imported = compatibleProject(original)
    if (!imported) throw new Error('Invalid project format')
    if (canReplace()) openProject(imported, 'imported')
  } catch {
    status('importError')
  }
}

$('#theme').onchange = event => {
  theme = event.target.value
  document.documentElement.dataset.theme = theme
  store(themeKey, theme)
}
$('#language').onchange = event => {
  language = event.target.value
  store(languageKey, language)
  translatePage()
  render({ energyChanged: true, modelChanged: false, settingsChanged: true })
}

document.documentElement.dataset.theme = theme
translatePage()
render({ energyChanged: true, settingsChanged: true })
refreshSimulation()
