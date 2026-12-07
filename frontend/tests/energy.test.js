import { test } from 'node:test'
import assert from 'node:assert/strict'
import { simulate } from '../src/energy.js'
import { demo } from '../src/catalog.js'

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual+' ≠ '+expected)
const run = (appliances=[], generators=[], environment={sun:5,wind:12}) => simulate({appliances,generators,environment})

test('schedules fractional hours across midnight and accounts for quantity',()=>{
  const output = run([{watts:1200,count:2,hours:2.25,start:23}])
  close(output.demand,5.4)
  close(output.rows[23].demand,2.4)
  close(output.rows[0].demand,2.4)
  close(output.rows[1].demand,.6)
  close(output.peak,2.4)
})

test('PV follows the normalized daylight profile and applies derating',()=>{
  const output=run([],[{kind:'solar',watts:400,count:2,performance:80}])
  close(output.solar,3.2)
  close(output.rows[20].solar,0)
  assert.ok(output.rows[12].solar>output.rows[7].solar)
})

test('wind follows cut-in, rated, and shutdown thresholds',()=>{
  const generator=[{kind:'wind',watts:1000,count:1}]
  close(run([],generator).turbine,24)
  close(run([],generator,{wind:2}).turbine,0)
  close(run([],generator,{wind:25}).turbine,0)
  assert.ok(run([],generator,{wind:7}).turbine<24)
})

test('biogas converts methane volume into electricity with generator efficiency',()=>{
  const output=run([],[{kind:'gas',volume:2,methane:60,efficiency:30,count:1}])
  close(output.biogas,2*.6*9.97*.3)
  close(output.rows[3].biogas,output.biogas/24)
})

test('a daily surplus can coexist with full grid dependence',()=>{
  const output=run([{watts:1000,count:1,hours:1,start:21}],[{kind:'solar',watts:1000,count:1,performance:100}])
  close(output.balance,4)
  close(output.grid,1)
  close(output.excess,5)
  close(output.independence,0)
})

test('empty model and negative physical inputs produce zero flows',()=>{
  assert.equal(run().independence,null)
  close(run([{watts:-1000,count:1,hours:1,start:0}]).demand,0)
  close(run([],[{kind:'gas',volume:-1,methane:60,efficiency:30,count:1}]).generation,0)
})

test('missing simulation collections use an empty model',()=>{
  const output=simulate()
  close(output.demand,0)
  close(output.generation,0)
  assert.equal(output.independence,null)
  assert.equal(output.rows.length,24)
})

test('demo model conserves energy across generation, demand, purchase and excess',()=>{
  const output=simulate(demo())
  assert.equal(output.rows.length,24)
  for (const row of output.rows) close(row.generation+row.grid,row.demand+row.excess)
  close(output.generation,output.solar+output.turbine+output.biogas)
  assert.ok(output.independence>0 && output.independence<100)
})
