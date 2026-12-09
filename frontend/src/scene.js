import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const wood = '#a26842', dark = '#283a41', glass = '#719aab'
const sceneThemes = {
  light: {
    sky: '#e3edf1', landscape: '#d6e2e7', lawn: '#8fa989',
    ambient: '#f5fbff', groundLight: '#9ba9a3', ambientIntensity: 2.1,
    sunlight: '#fff4e6', sunIntensity: 2.2
  },
  dark: {
    sky: '#1b3043', landscape: '#283e50', lawn: '#527460',
    ambient: '#cbdff1', groundLight: '#7f939c', ambientIntensity: 1.78,
    sunlight: '#edf4ff', sunIntensity: 1.64
  }
}
const materials = new Map()
function material(color) {
  if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({color, roughness:.78}))
  return materials.get(color)
}

export function createScene(host, onPick, onPlace) {
  const scene = new T.Scene()
  scene.background = new T.Color(sceneThemes.light.sky)
  scene.fog = new T.Fog(sceneThemes.light.sky, 40, 85)
  const camera = new T.PerspectiveCamera(40,1,.1,150)
  const renderer = new T.WebGLRenderer({antialias:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.35
  host.prepend(renderer.domElement)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.minDistance = 7
  controls.maxDistance = 60
  controls.maxPolarAngle = Math.PI * .49
  const ambient = new T.HemisphereLight()
  scene.add(ambient)
  const sun = new T.DirectionalLight()
  sun.position.set(-10,19,11)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-24,right:24,top:24,bottom:-24,far:65})
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.0004
  scene.add(sun)
  const world = new T.Group()
  const base = new T.Group()
  scene.add(world,base)
  const boxGeo = new T.BoxGeometry(1,1,1)
  const sphere = new T.IcosahedronGeometry(1,1)
  const cylinder = new T.CylinderGeometry(1,1,1,24)
  const washerRim = new T.TorusGeometry(.20,.035,8,24)
  const bladePath = new T.CatmullRomCurve3([
    new T.Vector3(0,.18,0),
    new T.Vector3(.63,.50,-.25),
    new T.Vector3(.91,1.42,0),
    new T.Vector3(.61,2.35,.29),
    new T.Vector3(0,2.70,0)
  ])
  const verticalBlade = new T.TubeGeometry(bladePath,24,.088,8)
  const panelGlass = new T.MeshStandardMaterial({
    color:'#55b5bc', roughness:.28, transparent:true, opacity:.44, depthWrite:false
  })
  const landscape = new T.MeshStandardMaterial()
  const lawn = new T.MeshStandardMaterial()
  const rotors = []
  let rotorAngle = 0
  let model, interior=false, floor=0, focusHeight=1.25
  const ray = new T.Raycaster()
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const systemDark = matchMedia('(prefers-color-scheme: dark)')

  function applySceneTheme() {
    const theme = document.documentElement.dataset.theme
    const night = theme === 'dark' || ((!theme || theme === 'auto') && systemDark.matches)
    const palette = night ? sceneThemes.dark : sceneThemes.light
    scene.background.set(palette.sky)
    scene.fog.color.set(palette.sky)
    ambient.color.set(palette.ambient)
    ambient.groundColor.set(palette.groundLight)
    ambient.intensity = palette.ambientIntensity
    sun.color.set(palette.sunlight)
    sun.intensity = palette.sunIntensity
    landscape.color.set(palette.landscape)
    lawn.color.set(palette.lawn)
  }
  applySceneTheme()
  new MutationObserver(applySceneTheme).observe(document.documentElement,{
    attributes:true,
    attributeFilter:['data-theme']
  })
  systemDark.addEventListener('change',applySceneTheme)
  const applyMotionSetting = () => { controls.enableDamping = !reducedMotion.matches }
  applyMotionSetting()
  reducedMotion.addEventListener('change',applyMotionSetting)

  function mesh(parent, geo, color, x,y,z, sx,sy,sz, id) {
    const obj = new T.Mesh(geo,typeof color === 'string' ? material(color) : color)
    obj.position.set(x,y,z)
    obj.scale.set(sx,sy,sz)
    obj.castShadow=true
    obj.receiveShadow=true
    if (id) obj.userData.id=id
    parent.add(obj)
    return obj
  }
  const box = (p,c,x,y,z,w,h,d,id) => mesh(p,boxGeo,c,x,y,z,w,h,d,id)
  const round = (p,c,x,y,z,r,h,id) => mesh(p,cylinder,c,x,y,z,r,h,r,id)
  box(base,landscape,0,-.44,0,120,.2,120).castShadow=false
  function tree(x,z,size) {
    round(world,'#785d43',x,size*.47,z,.11*size,.94*size)
    for (const [dx,dy,dz,s] of [[0,1.35,0,.72],[-.4,1.04,.14,.51],[.37,1.06,-.1,.57],[.1,1.75,-.1,.52]]) {
      mesh(world,sphere, dy>1.4?'#6f8d74':'#52745f',x+dx*size,dy*size,z+dz*size,s*size,s*size,s*size)
    }
  }
  function solar(g,item) {
    const cells = new T.Group()
    g.add(cells)
    const {id,variant} = item
    if (variant === 'semi') {
      box(cells,panelGlass,0,0,0,1.64,.048,1.30,id).castShadow=false
      for (const side of [-1,1]) {
        box(cells,'#b9d9d9',side*.83,0,0,.050,.062,1.38,id)
        box(cells,'#b9d9d9',0,0,side*.665,1.71,.062,.050,id)
      }
      for (let column=-2;column<=2;column++) {
        box(cells,'#185468',column*.30,.032,0,.14,.018,1.19,id)
      }
      return
    }
    const bifacial = variant === 'bifacial'
    cells.rotation.x = bifacial ? -.16 : 0
    const frame = bifacial ? '#c5d4df' : '#283f50'
    const surface = bifacial ? '#244d91' : '#122f4c'
    const grid = bifacial ? '#9bb6dd' : '#6089a9'
    box(cells,frame,0,0,0,1.72,.10,1.38,id)
    box(cells,surface,0,.062,0,1.64,.029,1.30,id)
    if (bifacial) {
      box(cells,'#456a9c',0,-.056,0,1.61,.018,1.27,id)
      for (const x of [-.60,.60]) box(g,frame,x,-.042,-.45,.08,.22,.15,id)
    }
    for(let a=-3;a<=3;a++) box(cells,grid,a*.22,.078,0,.012,.009,1.26,id)
    for(let a=-2;a<=2;a++) box(cells,grid,0,.078,a*.23,1.59,.009,.012,id)
  }
  function wind(g,item) {
    const {id} = item
    round(g,'#dbdfd9',0,.12,0,.68,.24,id)
    if (item.variant === 'vertical') {
      round(g,'#f0f4ef',0,.79,0,.13,1.36,id)
      round(g,'#598782',0,1.28,0,.25,.32,id)
      const rotor = new T.Group()
      rotor.position.y = 1.31
      rotor.rotation.y = rotorAngle
      g.add(rotor)
      rotors.push({rotor,axis:'y'})
      round(rotor,'#d5e6e5',0,1.38,0,.081,2.77,id)
      const colors = ['#5da8ad','#87c4bc','#c3e0db']
      for (let index=0;index<colors.length;index++) {
        const pivot = new T.Group()
        pivot.rotation.y = index * 2 * Math.PI / colors.length
        rotor.add(pivot)
        mesh(pivot,verticalBlade,colors[index],0,0,0,1,1,1,id)
        box(pivot,'#85a6a4',.43,1.42,0,.86,.048,.048,id)
      }
      return
    }
    round(g,'#f0f4ef',0,2.5,0,.12,5,item.id)
    box(g,'#f5f7ee',0,5,0,.37,.35,.69,item.id)
    const rotor = new T.Group()
    rotor.position.set(0,5,.45)
    rotor.rotation.z = rotorAngle
    g.add(rotor)
    rotors.push({rotor,axis:'z'})
    for(const angle of [0,2*Math.PI/3,4*Math.PI/3]){
      const pivot = new T.Group()
      pivot.rotation.z=angle
      rotor.add(pivot)
      mesh(pivot,sphere,'#f5f7ef',0,.91,0,.15,1.05,.067,item.id)
    }
    mesh(rotor,sphere,'#d6e2dc',0,0,.06,.23,.23,.24,item.id)
  }
  function gas(g,item) {
    box(g,'#b9c5b5',0,.08,0,2.15,.16,1.95,item.id)
    round(g,'#407760',-.2,.58,0,.72,.95,item.id)
    mesh(g,sphere,'#5c9370',-.2,1.01,0,.72,.46,.72,item.id)
    box(g,'#a8be85',.72,.38,.06,.48,.55,.56,item.id)
    round(g,'#d8ad55',.35,1.26,0,.055,.36,item.id)
  }
  function battery(g,item) {
    const {id}=item
    box(g,'#687b87',0,.07,0,1.5,.14,1.02,id)
    box(g,'#d2dedf',0,.76,0,1.26,1.28,.76,id)
    box(g,'#314752',0,.80,.39,1.12,1.05,.07,id)
    box(g,'#a8c3c6',-.23,1.47,0,.24,.14,.24,id)
    box(g,'#a8c3c6',.23,1.47,0,.24,.14,.24,id)
    box(g,'#79c8a8',0,.95,.43,.61,.30,.028,id)
    box(g,'#79c8a8',.33,.95,.43,.09,.13,.026,id)
    box(g,'#254a4b',0,.95,.45,.51,.20,.021,id)
    box(g,'#a3dfbe',-.13,.95,.47,.10,.028,.018,id)
    box(g,'#a3dfbe',-.13,.95,.47,.028,.10,.018,id)
    box(g,'#a3dfbe',.13,.95,.47,.10,.028,.018,id)
  }
  function device(g,item) {
    const {kind,id}=item
    if (kind==='bulb') {
      round(g,'#b2b5a7',0,.13,0,.12,.14,id)
      mesh(g,sphere,'#ffdc64',0,.30,0,.17,.19,.17,id)
      return
    }
    if (kind==='fan') {
      round(g,'#47596a',0,.074,0,.23,.10,id)
      round(g,'#d0dbe0',0,.42,0,.036,.69,id)
      mesh(g,washerRim,'#d8e9e8',0,.80,0,1.23,1.23,1,id)
      for (const angle of [0,2*Math.PI/3,4*Math.PI/3]) {
        const pivot = new T.Group()
        pivot.position.y = .80
        pivot.rotation.z = angle
        g.add(pivot)
        const blade = mesh(pivot,sphere,'#437b95',0,.10,0,.066,.12,.040,id)
        blade.rotation.z = .30
      }
      mesh(g,sphere,'#8daebd',0,.80,.03,.07,.07,.05,id)
      return
    }
    if (kind==='pump') {
      box(g,'#9cb5bd',0,.06,0,.66,.12,.49,id)
      round(g,'#388672',-.10,.24,0,.19,.31,id)
      round(g,'#a9c0bd',-.10,.47,0,.072,.18,id)
      box(g,'#335c68',.20,.22,0,.22,.25,.33,id)
      return
    }
    const sizes={
      fridge:[.65,1.55,.62],tv:[.95,.57,.12],washer:[.64,.78,.62],
      ac:[.84,.37,.24],computer:[.67,.46,.10],microwave:[.64,.36,.45]
    }
    const [w,h,d]=sizes[kind]??[.54,.47,.45]
    const screen = kind==='tv' || kind==='computer'
    const y = screen ? .20 : .05
    box(g,screen?'#243243':'#d9e2e7',0,h/2+y,0,w,h,d,id)
    if (screen) {
      box(g,'#497e96',0,h/2+y+.02,d/2,w*.91,h*.82,.025,id)
      box(g,'#334351',0,.13,0,.058,.16,.058,id)
      box(g,'#334351',0,.056,0,w*.48,.040,.22,id)
    } else if (kind==='washer') {
      mesh(g,washerRim,'#94a9b5',0,.41,d/2+.022,1,1,1,id)
      mesh(g,sphere,'#344e62',0,.41,d/2+.018,.17,.17,.052,id)
      box(g,'#688599',-.15,.73,d/2+.01,.15,.058,.03,id)
    } else if (kind==='fridge') {
      box(g,'#839aa7',0,1.04,d/2,.64,.029,.022,id)
      for (const handle of [.90,1.18]) {
        box(g,'#6b8797',.21,handle,d/2+.031,.039,.17,.06,id)
      }
    } else if (kind==='microwave') {
      box(g,'#29465a',-.07,.24,d/2,.43,.23,.029,id)
      box(g,'#6f9aa9',-.07,.24,d/2+.017,.34,.15,.02,id)
      mesh(g,sphere,'#426575',.23,.18,d/2+.02,.044,.044,.029,id)
    } else {
      box(g,'#557a91',0,h*.66+y,d/2,w*.70,h*.22,.025,id)
    }
  }
  function sceneFocus() {
    return interior ? floor*2.75+.86 : 1.25+((model?.floors??1)-1)*1.10
  }
  function update(state, inside, activeFloor, selected) {
    model=state
    interior=inside
    floor=activeFloor
    const nextHeight = sceneFocus()
    camera.position.y += nextHeight - focusHeight
    controls.target.y += nextHeight - focusHeight
    focusHeight = nextHeight
    controls.update()
    const {width:w,depth:d,floors}=state
    world.clear()
    rotors.length=0
    const lotW=w+12,lotD=d+7
    box(world,'#79877a',0,-.24,0,lotW,.28,lotD)
    box(world,lawn,0,-.10,0,lotW,.16,lotD)
    box(world,'#c0b6a4',0,.008,0,w+1.05,.1,d+1)
    box(world,'#c9c3b2',w*.24,.015,d/2+1.95,w*.34,.095,3.05)
    for(let i=0;i<4;i++) box(world,'#ded6bf',-w*.27,.025,d/2+.7+i*.63,.83,.09,.47)
    tree(-w/2-3,d/2-1,1.13)
    tree(w/2+3.8,d/2-.10,1.32)
    tree(-w/2-2.9,-d/2-.65,.91)
    tree(w/2+3.5,-d/2-.9,.84)
    for(let i=0;i<8;i++){
      const x = (i-3.5)*(.40+w*.017)
      mesh(world,sphere,i%2?'#688776':'#4e6c5d',x,.21,-d/2-1.2,.37,.35,.33)
    }
    for(let level=0;level<(inside?floor+1:floors);level++){
      const y=level*2.75, cut=inside && level===floor
      box(world,dark,0,y+.06,0,w,.24,d)
      box(world,'#ece1ca',0,y+.205,0,w-.14,.07,d-.14)
      if(cut) continue
      box(world,state.wall,-w/2+.12,y+1.48,0,.24,2.6,d)
      box(world,state.wall,0,y+1.48,-d/2+.12,w,2.6,.24)
      box(world,state.wall,w/2-.12,y+1.48,0,.24,2.6,d)
      box(world,state.wall,0,y+2.55,d/2-.12,w,.46,.24)
      box(world,state.wall,-w*.45,y+1.32,d/2-.12,w*.1,2.4,.24)
      box(world,wood,w*.444,y+1.31,d/2-.12,w*.112,2.4,.30)
      box(world,wood,-w*.027,y+1.31,d/2-.12,w*.105,2.4,.31)
      for(const cx of [-w*.24,w*.21]){
        box(world,dark,cx,y+1.35,d/2-.03,w*.34,2.24,.15)
        box(world,glass,cx,y+1.36,d/2+.055,w*.323,2.08,.04)
        box(world,'#8db1b8',cx-w*.068,y+1.36,d/2+.081,w*.049,2.08,.012)
        box(world,dark,cx,y+1.36,d/2+.10,.067,2.1,.053)
      }
      box(world,dark,w/2+.01,y+1.49,-d*.12,.09,1.4,d*.50)
      box(world,glass,w/2+.067,y+1.49,-d*.12,.04,1.22,d*.47)
      for(const offset of [-.26,.02]) box(world,dark,w/2+.085,y+1.49,d*offset,.044,1.25,.063)
      for(let i=0;i<5;i++) box(world,'#845a42',w*.407+i*w*.017,y+1.32,d/2+.05,.042,2.35,.068)
    }
    const roof=floors*2.75+.18
    if(!inside){
      box(world,dark,0,roof-.11,0,w+.46,.27,d+.46)
      box(world,'#627375',0,roof+.035,0,w+.13,.11,d+.13)
      for(const side of [-1,1]){
        box(world,'#34464d',w/2*side,roof+.11,0,.14,.18,d+.17)
        box(world,'#34464d',0,roof+.11,d/2*side,w+.17,.18,.14)
      }
    }
    const colors={living:'#ddd7a9',kitchen:'#b2d1c2',bed:'#c2c8dd',bath:'#a6cbd9',garage:'#c5c8c2',terrace:'#d7b592'}
    if(inside){
      for(const room of state.rooms.filter(room=>room.floor===floor)){
        const g=new T.Group()
        g.position.set(room.x*w,floor*2.75+.25,room.z*d)
        g.rotation.y=room.rotation
        world.add(g)
        // Keep a rotated rectangular room within the same floor module.
        const rightAngle = Math.abs(Math.sin(g.rotation.y)) > .5
        const roomW = rightAngle ? d : w
        const roomD = rightAngle ? w : d
        box(g, selected===room.id?'#82c8a4':(colors[room.kind]??'#d4dace'),0,.04,0,roomW*.43,.08,roomD*.43,room.id)
        box(g,state.wall,0,.50,-roomD*.204,roomW*.43,.95,.10,room.id)
        box(g,state.wall,-roomW*.205,.50,0,.1,.95,roomD*.42,room.id)
        if(['living','bed','kitchen'].includes(room.kind)){
          box(g,room.kind==='bed'?'#637b90':'#9c755e',-roomW*.09,.28,-roomD*.12,roomW*.16,.41,roomD*.12,room.id)
          box(g,'#eee7d4',-roomW*.09,.51,-roomD*.12,roomW*.143,.08,roomD*.106,room.id)
        }
      }
      for(const item of state.appliances.filter(item=>state.rooms.some(room=>room.id===item.roomId && room.floor===floor))){
        const g=new T.Group()
        g.position.set(item.x*w,floor*2.75+.31,item.z*d)
        g.rotation.y=item.rotation
        world.add(g)
        device(g,item)
        if(selected===item.id) box(g,'#35a778',0,.015,0,1.05,.05,.78,item.id)
      }
    }
    for(const item of [...state.generators,...state.batteries]){
      if(inside && item.kind==='solar') continue
      const g=new T.Group()
      g.position.set(item.x*w,item.kind==='solar'?roof+.14:.03,item.z*d)
      g.rotation.y=item.rotation
      world.add(g)
      if(item.kind==='solar') solar(g,item)
      if(item.kind==='wind') wind(g,item)
      if(item.kind==='gas') gas(g,item)
      if(item.kind==='battery') battery(g,item)
      if(selected===item.id) box(g,'#39b882',0,-.025,0,item.kind==='gas'?2.2:1.85,.05,1.53,item.id)
    }
  }
  function reset(){
    const size=Math.max(model?.width??10,model?.depth??8)
    focusHeight = sceneFocus()
    controls.target.set(0,focusHeight,0)
    camera.position.set(size*1.25,focusHeight+size*.95,size*1.54)
    controls.update()
  }
  function hit(event){
    const bounds=renderer.domElement.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return false
    camera.updateMatrixWorld()
    ray.setFromCamera(new T.Vector2((event.clientX-bounds.left)/bounds.width*2-1,1-(event.clientY-bounds.top)/bounds.height*2),camera)
    return true
  }
  function point(event,kind) {
    if (!model || !hit(event)) return null
    const y=kind==='solar'?model.floors*2.75+.30:interior && !['wind','gas','battery'].includes(kind)?floor*2.75+.31:0
    const p=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-y),new T.Vector3())
    return p && {x:p.x/model.width,z:p.z/model.depth}
  }
  let origin
  renderer.domElement.addEventListener('pointerdown',event=>{
    origin=event.isPrimary && event.button===0 ? {id:event.pointerId,x:event.clientX,y:event.clientY} : null
  })
  renderer.domElement.addEventListener('pointermove',event=>{
    if(origin && Math.hypot(event.clientX-origin.x,event.clientY-origin.y)>6) origin=null
  })
  renderer.domElement.addEventListener('pointercancel',()=>{origin=null})
  renderer.domElement.addEventListener('pointerup',event=>{
    const start=origin
    origin=null
    if(!start || start.id!==event.pointerId || Math.hypot(event.clientX-start.x,event.clientY-start.y)>6 || !hit(event))return
    world.updateMatrixWorld(true)
    const object=ray.intersectObjects(world.children,true)[0]?.object
    onPick(object?.userData.id,event)
  })
  host.addEventListener('dragover',event=>event.preventDefault())
  host.addEventListener('drop',event=>{event.preventDefault();onPlace(event.dataTransfer.getData('text/plain'),event)})
  new ResizeObserver(()=>{
    const {clientWidth:w,clientHeight:h}=host
    if(!w || !h)return
    renderer.setSize(w,h)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
  }).observe(host)
  let previousFrame
  renderer.setAnimationLoop(time=>{
    const elapsed = Math.min((time - (previousFrame ?? time)) / 1000,.1)
    previousFrame = time
    const speed = model?.environment.wind ?? 0
    if (!reducedMotion.matches && speed>=3 && speed<25) {
      rotorAngle = (rotorAngle-elapsed*Math.min(speed*.66,13.2)) % (Math.PI*2)
      for(const {rotor,axis} of rotors) rotor.rotation[axis]=rotorAngle
    }
    controls.update()
    renderer.render(scene,camera)
  })
  reset()
  return {update,point,reset,zoom(factor){camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);controls.update()},
    top(){
      const size = Math.max((model?.depth??8)+7,((model?.width??10)+12)/camera.aspect)
      controls.target.set(0,focusHeight,0)
      camera.position.copy(controls.target).add(new T.Vector3(0,Math.min(60,size*1.5),.01))
      controls.update()
    }}
}
