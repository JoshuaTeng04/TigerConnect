// Run: node --test tests/frontend_timer.test.cjs
// Executes the unmodified app.js with a small DOM stub, fake clock and mocked fetch.
// This tests application logic; it does not claim browser rendering or Webex receipt.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../frontend/js/app.js'), 'utf8');

function harness(demo = true) {
  let now = 1000000, nextId = 0;
  const nodes = new Map(), intervals = new Map(), frames = new Map(), messages = [], modals = [];
  function element() {
    const classes = new Set();
    return {value: '', dataset: {}, style: {}, disabled: false, textContent: '', innerHTML: '',
      children: [], listeners: {}, parentElement: {style: {}, appendChild() {}, contains() {return true;}},
      classList: {add(...xs) {xs.forEach(x=>classes.add(x));}, remove(...xs) {xs.forEach(x=>classes.delete(x));},
        toggle(x, on) {on ? classes.add(x) : classes.delete(x);}, contains(x) {return classes.has(x);}},
      addEventListener(name, fn) {this.listeners[name] = fn;}, appendChild(x) {this.children.push(x);},
      focus() {}, scrollIntoView() {}};
  }
  const context = vm.createContext({URLSearchParams, Date: {now: ()=>now},
    window: {location: {search: demo ? '?demo' : ''}, innerWidth: 1366},
    document: {getElementById(id) {if(!nodes.has(id)) nodes.set(id,element()); return nodes.get(id);},
      createElement: element, addEventListener() {}},
    setInterval(fn, ms) {const id=++nextId; intervals.set(id,{fn,ms}); return id;},
    clearInterval(id) {intervals.delete(id);},
    requestAnimationFrame(fn) {const id=++nextId; frames.set(id,fn); return id;},
    cancelAnimationFrame(id) {frames.delete(id);}, setTimeout() {return ++nextId;}, clearTimeout() {},
    fetch: async (url, options) => {messages.push(JSON.parse(options.body)); return {ok:true};},
    Swal: {DismissReason: {cancel:'cancel'}, fire(options) {modals.push(options); return Promise.resolve({});},
      close() {}, showLoading() {}}});
  vm.runInContext(source, context);
  const run = code => vm.runInContext(code, context);
  run(`activeRouteData = {origin:'UST',destination:'UP Diliman',vehicleType:'car',
    totalDistanceKm:6,totalDurationSec:3600,totalDurationMin:60,steps:[
    {maneuver:'Head north',distanceKm:2,durationSec:600,durationMin:10},
    {maneuver:'Turn right',distanceKm:4,durationSec:1200,durationMin:20}]};`);
  return {run,context,nodes,intervals,frames,messages,modals,
    advance(sec) {now += sec*1000/(demo?60:1);},
    tick() {const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn());}};
}

test('demo scale is 60 and normal interval is 15 minutes',()=>{
  const h=harness(); assert.equal(h.run('TIME_SCALE'),60); assert.equal(h.run('PROGRESS_INTERVAL_MS'),15000);
  assert.equal(harness(false).run('PROGRESS_INTERVAL_MS'),900000);
});
test('zero elapsed time starts at first step with all distance',()=>{
  const h=harness();h.run('startProgressUpdates(3600,0)');
  assert.equal(h.run('estimateTripProgress().remainingKm'),6);
  assert.equal(h.run('estimateTripProgress().remainingSec'),3600);
});
test('exactly 15 minutes interpolates distance and emits progress',()=>{
  const h=harness();h.run('startProgressUpdates(3600,0)');h.advance(900);h.run('sendProgressUpdate()');
  assert.equal(h.messages[0].event,'progress');assert.equal(h.messages[0].remaining_seconds,2700);
  assert.equal(h.messages[0].remaining_distance_km,4.5);assert.equal(h.messages[0].step_number,1);
});
test('multiple 15 minute callbacks produce expected checkpoints',()=>{
  const h=harness();h.run('startProgressUpdates(3600,0)');
  for(let i=0;i<3;i++){h.advance(900);h.run('sendProgressUpdate()');}
  assert.deepEqual(h.messages.map(m=>m.step_number),[1,2,2]);
  assert.deepEqual(h.messages.map(m=>m.remaining_seconds),[2700,1800,900]);
});
test('trip under 15 minutes has no overdue progress notification',()=>{
  const h=harness();h.run('startProgressUpdates(600,0)');h.advance(900);h.run('sendProgressUpdate()');
  assert.equal(h.messages.length,0);assert.equal(h.intervals.size,0);
});
test('exact ETA opens arrival question and stops progress',()=>{
  const h=harness();h.run('startProgressUpdates(3600,0);startEtaCountdown(3600000)');
  h.advance(3600);h.tick();assert.equal(h.modals.at(-1).title,'ETA Reached!');
  assert.equal(h.nodes.get('overviewTime').textContent,'00:00:00');assert.equal(h.intervals.size,0);
});
test('exact route-step boundary advances to next step',()=>{
  const h=harness();h.run('startProgressUpdates(3600,0)');h.advance(1200);
  assert.equal(h.run('estimateTripProgress().stepIndex'),1);assert.equal(h.run('estimateTripProgress().remainingKm'),4);
});
test('zero-duration first step does not divide by zero',()=>{
  const h=harness();h.run('activeRouteData.steps[0].durationSec=0;startProgressUpdates(3600,0)');
  assert.equal(h.run('estimateTripProgress().stepIndex'),1);
  assert.equal(h.run('Number.isFinite(estimateTripProgress().remainingKm)'),true);
});
for(const [index,seconds,km] of [[0,3600,6],[1,2400,4]]){
  test(`delay checkpoint ${index+1} scales remaining step seconds by traffic factor`,async()=>{
    const h=harness();h.run('isSelectingLocation=true');await h.run(`handleStepSelected(${index})`);
    assert.equal(h.messages[0].remaining_seconds,seconds);assert.equal(h.messages[0].remaining_distance_km,km);
    assert.equal(h.messages[0].event,'delay');assert.equal(h.intervals.size,1);
  });
}
test('repeated delay recalibration replaces timers instead of accumulating them',async()=>{
  const h=harness();for(const index of [0,1,0]){h.run('isSelectingLocation=true');await h.run(`handleStepSelected(${index})`);}
  assert.equal(h.intervals.size,1);assert.equal(h.frames.size,1);assert.equal(h.messages.length,3);
});
test('arrival confirmation stops future progress',async()=>{
  const h=harness();h.context.Swal.fire=options=>{h.modals.push(options);return Promise.resolve({isConfirmed:true});};
  h.run('startProgressUpdates(3600,0);handleEtaExpired()');
  await new Promise(resolve=>setImmediate(resolve));h.advance(900);h.run('sendProgressUpdate()');
  assert.deepEqual(h.messages.map(m=>m.event),['arrival']);assert.equal(h.intervals.size,0);
  assert.equal(h.run('isTripCompleted'),true);
});
test('reset cancels countdown and progress timers',()=>{
  const h=harness();h.run('startProgressUpdates(3600,0);startEtaCountdown(3600000);resetApplication()');
  assert.equal(h.intervals.size,0);assert.equal(h.frames.size,0);assert.equal(h.run('activeRouteData'),null);
});
test('duplicate checkpoint click ignored after first selection',async()=>{
  const h=harness();h.run('isSelectingLocation=true');await h.run('handleStepSelected(1)');await h.run('handleStepSelected(1)');
  assert.equal(h.messages.length,1);
});
test('no active route prevents progress and notification',async()=>{
  const h=harness();h.run('activeRouteData=null;sendProgressUpdate()');
  assert.equal(await h.run('sendWebexUpdate("progress")'),false);assert.equal(h.messages.length,0);
});
test('negative countdown values display zero',()=>assert.equal(harness().run('formatCountdownMs(-1000)'),'00:00:00'));
test('distance conversion uses 0.621371',()=>assert.equal(harness().run('formatDistance(10,"mi")'),'6.21 mi'));
test('empty destination and identical locations rejected before fetch',async()=>{
  const h=harness();await h.run('handleStartRoute()');assert.equal(h.modals.at(-1).title,'Missing Destination');
  h.nodes.get('destinationLocation').value='University of Santo Tomas';await h.run('handleStartRoute()');
  assert.equal(h.modals.at(-1).title,'Invalid Route');assert.equal(h.messages.length,0);
});
test('empty custom origin rejected before fetch',async()=>{
  const h=harness();h.run('isCustomStartMode=true');await h.run('handleStartRoute()');
  assert.equal(h.modals.at(-1).title,'Missing Starting Location');assert.equal(h.messages.length,0);
});
test('failed departure does not start tracking',async()=>{
  const h=harness();h.context.fetch=async()=>({ok:false});
  h.context.Swal.fire=options=>{h.modals.push(options);return Promise.resolve({isConfirmed:true});};
  h.nodes.get('confirmRouteBtn').listeners.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.modals.at(-1).title,'Webex Update Failed');assert.equal(h.intervals.size,0);
});
test('ETA display should stay zero after changing units at expired ETA', {todo:'DEF-03: re-render resets expired ETA to original duration'},()=>{
  const h=harness();h.run('startEtaCountdown(3600000)');h.advance(3600);h.tick();h.run('setUnit("mi")');
  assert.equal(h.nodes.get('overviewTime').textContent,'00:00:00');
});
test('arrival failure must not claim successful room delivery',async()=>{
  const h=harness();h.context.fetch=async()=>({ok:false});
  h.context.Swal.fire=options=>{h.modals.push(options);return Promise.resolve({isConfirmed:true});};
  h.run('handleEtaExpired()');await new Promise(resolve=>setImmediate(resolve));
  assert.doesNotMatch(h.nodes.get('actionHelperText').innerHTML,/Final status update sent/);
  assert.match(h.nodes.get('actionHelperText').textContent,/Webex update failed/);
  assert.match(h.nodes.get('actionHelperText').textContent,/Arrival confirmed/);
});
test('overview total should agree with provider route total before departure',()=>{
  const h=harness();h.run('activeRouteData.totalDistanceKm=6.2;renderRouteSummary()');
  assert.equal(h.nodes.get('overviewDistance').textContent,'6.2 km');
});
test('completed departure hides confirmation and locks route controls',async()=>{
  const h=harness();h.context.Swal.fire=options=>{h.modals.push(options);return Promise.resolve({isConfirmed:true});};
  h.nodes.get('confirmRouteBtn').listeners.click();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.nodes.get('confirmRouteBtn').classList.contains('d-none'),true);
  assert.equal(h.nodes.get('startRouteBtn').disabled,true);assert.equal(h.intervals.size,1);
});
test('checkpoint actions outside selection mode are ignored',async()=>{
  const h=harness();await h.run('handleStepSelected(-1)');assert.equal(h.messages.length,0);
  assert.equal(h.intervals.size,0);
});
test('arrival success is reported only after Webex responds',async()=>{
  const h=harness();let finish;
  h.context.fetch=()=>new Promise(resolve=>{finish=resolve;});
  h.context.Swal.fire=options=>{h.modals.push(options);return Promise.resolve({isConfirmed:true});};
  h.run('handleEtaExpired()');await new Promise(resolve=>setImmediate(resolve));
  assert.match(h.nodes.get('actionHelperText').innerHTML,/Sending the final status/);
  assert.doesNotMatch(h.nodes.get('actionHelperText').innerHTML,/Final status update sent/);
  finish({ok:true});await new Promise(resolve=>setImmediate(resolve));
  assert.match(h.nodes.get('actionHelperText').textContent,/Final status update sent/);
});
test('provider total also drives miles before departure',()=>{
  const h=harness();h.run('activeRouteData.totalDistanceKm=6.2;setUnit("mi")');
  assert.equal(h.nodes.get('overviewDistance').textContent,'3.85 mi');
});
test('checkpoint zero uses remaining steps, not provider total',async()=>{
  const h=harness();h.run('activeRouteData.totalDistanceKm=6.2;isSelectingLocation=true');
  await h.run('handleStepSelected(0)');
  assert.equal(h.nodes.get('overviewDistance').textContent,'6.0 km');
  assert.equal(h.messages[0].remaining_distance_km,6);
});
test('later checkpoint display agrees with delay notification',async()=>{
  const h=harness();h.run('isSelectingLocation=true');await h.run('handleStepSelected(1)');
  assert.equal(h.nodes.get('overviewDistance').textContent,'4.0 km');
  assert.equal(h.messages[0].remaining_distance_km,4);
});
test('reset clears manual checkpoint distance state',async()=>{
  const h=harness();h.run('isSelectingLocation=true');await h.run('handleStepSelected(1)');
  h.run('resetApplication()');assert.equal(h.run('hasManualCheckpoint'),false);
});
test('ETA prompt blocks outside click and Escape; delay mode preserves zero on unit change',()=>{
  const h=harness();h.run('startEtaCountdown(3600000)');h.advance(3600);h.tick();
  assert.equal(h.modals.at(-1).allowOutsideClick,false);assert.equal(h.modals.at(-1).allowEscapeKey,false);
  h.run('enableLocationSelectionMode();setUnit("mi")');
  assert.equal(h.nodes.get('overviewTime').textContent,'00:00:00');
});
