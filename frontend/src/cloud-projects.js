const errorMessages = {
  cloud_disabled: 'cloudUnavailable',
  database_unavailable: 'cloudUnavailable',
  invalid_email: 'cloudInvalidEmail',
  invalid_password: 'cloudInvalidPassword',
  invalid_name: 'cloudInvalidName',
  invalid_project: 'cloudInvalidProject',
  invalid_credentials: 'cloudInvalidCredentials',
  authentication_required: 'cloudSessionExpired',
  project_not_found: 'cloudProjectMissing',
  email_in_use: 'cloudEmailInUse',
  revision_conflict: 'cloudConflict',
  project_too_large: 'cloudTooLarge'
}

async function fetchJson(path, signal, method = 'GET', data) {
  const options = { method, signal, cache: 'no-store' }
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(data)
  }
  const response = await fetch(`api/${path}`, options)
  const result = await response.json()
  if (signal.aborted) throw signal.reason
  if (!response.ok) throw new Error(result?.error)
  return result
}

export function createCloudProjects({ tr, locale, getProject, readProject, canReplace, openProject }) {
  const $ = id => document.getElementById(id)
  const dialog = $('cloud-projects')
  const auth = $('cloud-auth-form')
  const email = $('cloud-email')
  const password = $('cloud-password')
  const name = $('cloud-project-name')
  const list = $('cloud-project-list')
  const signOut = $('cloud-sign-out')
  const retry = $('cloud-reload')
  let user = null
  let linked = null
  let records = null
  let registering = false
  let view = ''
  let notice = ''
  let active

  function renderControls() {
    const busy = !!active
    auth.hidden = view !== 'auth'
    $('cloud-account').hidden = view !== 'account'
    $('cloud-auth-fields').disabled = busy
    $('cloud-save-fields').disabled = busy
    signOut.disabled = busy
    list.querySelectorAll('button').forEach(button => { button.disabled = busy })
  }

  function showNotice(key = '') {
    notice = key
    $('cloud-status').textContent = key ? tr(key) : ''
    retry.hidden = !['cloudUnavailable', 'cloudRequestError'].includes(key)
  }

  function renderLinked() {
    $('cloud-save-update').hidden = !linked
    $('cloud-current').textContent = linked ? `${tr('cloudCurrent')} · ${linked.name}` : tr('cloudUnsaved')
  }

  function setLinked(record) {
    linked = record ? { id: record.id, name: record.name, revision: record.revision } : null
    name.value = record?.name ?? ''
    renderLinked()
  }

  function renderAuth() {
    $('cloud-auth-submit').textContent = tr(registering ? 'cloudRegister' : 'cloudSignIn')
    $('cloud-auth-switch').textContent = tr(registering ? 'cloudSignIn' : 'cloudRegister')
    password.autocomplete = registering ? 'new-password' : 'current-password'
    if (registering) password.minLength = 8
    else password.removeAttribute('minlength')
  }

  function renderList() {
    const formatter = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' })
    const items = (records ?? []).map(record => {
      const item = document.createElement('li')
      const summary = document.createElement('div')
      const title = document.createElement('b')
      const time = document.createElement('time')
      const open = document.createElement('button')
      title.textContent = record.name
      time.dateTime = record.updatedAt
      const updated = new Date(record.updatedAt)
      if (Number.isFinite(updated.getTime())) time.textContent = formatter.format(updated)
      open.type = 'button'
      open.className = 'button-secondary'
      open.dataset.cloudProject = record.id
      open.textContent = tr('cloudOpen')
      open.setAttribute('aria-label', `${tr('cloudOpen')} ${record.name}`)
      open.disabled = !!active
      summary.append(title, time)
      item.append(summary, open)
      return item
    })
    list.replaceChildren(...items)
    $('cloud-empty').hidden = records?.length !== 0
  }

  function setUser(next) {
    if (next?.email !== user?.email) setLinked(null)
    user = next
    records = null
    view = user ? 'account' : 'auth'
    $('cloud-account-email').textContent = user?.email ?? ''
    registering = false
    password.value = ''
    renderAuth()
    renderList()
    renderControls()
  }

  async function run(action) {
    if (active) return
    const controller = new AbortController()
    active = controller
    const timeout = setTimeout(() => controller.abort(), 20000)
    showNotice('cloudLoading')
    renderControls()
    const request = async (path, method, data) => {
      const result = await fetchJson(path, controller.signal, method, data)
      if (active !== controller || !dialog.open) throw controller.signal.reason
      return result
    }
    try {
      await action(request)
      if (active === controller && notice === 'cloudLoading') showNotice()
    } catch (error) {
      if (active !== controller || !dialog.open) return
      if (error.message === 'authentication_required') setUser(null)
      const message = Object.hasOwn(errorMessages, error.message) ? errorMessages[error.message] : 'cloudRequestError'
      showNotice(message)
    } finally {
      clearTimeout(timeout)
      if (active === controller) {
        active = null
        renderControls()
      }
    }
  }

  async function loadProjects(request) {
    const result = await request('proyectos')
    records = result.projects
    renderList()
  }

  function loadAccount() {
    view = ''
    return run(async request => {
      const account = await request('cuenta')
      if (!account.enabled) {
        setUser(null)
        view = ''
        showNotice('cloudUnavailable')
        renderControls()
        return
      }
      setUser(account.user)
      if (user) await loadProjects(request)
    })
  }

  $('open-cloud-projects').onclick = () => {
    active?.abort()
    active = null
    dialog.showModal()
    loadAccount()
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    active?.abort()
    active = null
    password.value = ''
  })
  retry.onclick = loadAccount

  $('cloud-auth-switch').onclick = () => {
    registering = !registering
    password.value = ''
    showNotice()
    renderAuth()
    email.focus()
  }

  auth.onsubmit = async event => {
    event.preventDefault()
    const credentials = { email: email.value.trim(), password: password.value }
    password.value = ''
    await run(async request => {
      const result = await request(registering ? 'registro' : 'sesion', 'POST', credentials)
      setUser(result.user)
      await loadProjects(request)
    })
    if (dialog.open) (user ? name : password).focus()
  }

  signOut.onclick = async () => {
    await run(async request => {
      const result = await request('salir', 'POST', {})
      setUser(result.user)
      email.value = ''
    })
    if (dialog.open && !user) email.focus()
  }

  $('cloud-save-form').onsubmit = async event => {
    event.preventDefault()
    const title = name.value.trim()
    if (!title) {
      showNotice('cloudInvalidName')
      name.focus()
      return
    }
    const update = linked && event.submitter?.value === 'update'
    const data = { name: title, project: getProject() }
    const path = update ? `proyectos/${encodeURIComponent(linked.id)}` : 'proyectos'
    if (update) data.revision = linked.revision
    await run(async request => {
      const result = await request(path, update ? 'PUT' : 'POST', data)
      setLinked(result.project)
      records = [result.project, ...(records ?? []).filter(record => record.id !== result.project.id)]
      renderList()
      showNotice('cloudSaved')
    })
    if (dialog.open) name.focus()
  }

  list.onclick = event => {
    const button = event.target.closest('[data-cloud-project]')
    if (!button || !canReplace()) return
    run(async request => {
      const result = await request(`proyectos/${encodeURIComponent(button.dataset.cloudProject)}`)
      const project = readProject(result.project.data)
      if (!project) throw new Error('invalid_project')
      openProject(project, 'cloudOpened', result.project)
      dialog.close()
    })
  }

  function translate() {
    renderAuth()
    renderLinked()
    renderList()
    showNotice(notice)
  }

  return { setLinked, translate }
}
