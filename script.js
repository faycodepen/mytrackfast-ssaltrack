// app.js - main logic for TrackFast demo (Option A: Simple Real-World Pricing)

// ----------------------- ROUTES (preset illustrative values) -----------------------
// distance_km: sea distance / approximate great-circle km used for illustrative pricing
// portFee: destination port charge (USD)
// truckPerKm: inland trucking cost per km (USD)
// seaDays: approximate transit days (used for simulation speed)
const ROUTES = {
  'surabaya_singapore': { distance_km: 1200, portFee: 250, truckPerKm: 0.35, seaDays: 3 },
  'surabaya_kuala_lumpur': { distance_km: 1400, portFee: 300, truckPerKm: 0.4, seaDays: 4 },
  'surabaya_bangkok': { distance_km: 2600, portFee: 320, truckPerKm: 0.38, seaDays: 5 },
  'surabaya_tokyo': { distance_km: 5400, portFee: 450, truckPerKm: 0.45, seaDays: 12 },
  'surabaya_seoul': { distance_km: 5000, portFee: 430, truckPerKm: 0.44, seaDays: 11 },
  'surabaya_hong_kong': { distance_km: 3500, portFee: 380, truckPerKm: 0.40, seaDays: 7 },
  'surabaya_dubai': { distance_km: 7000, portFee: 500, truckPerKm: 0.50, seaDays: 14 },
  'surabaya_doha': { distance_km: 6800, portFee: 520, truckPerKm: 0.5, seaDays: 13 },
  'surabaya_riyadh': { distance_km: 7600, portFee: 540, truckPerKm: 0.52, seaDays: 15 },
  'surabaya_rotterdam': { distance_km: 11800, portFee: 700, truckPerKm: 0.6, seaDays: 28 },
  'surabaya_los_angeles': { distance_km: 14000, portFee: 750, truckPerKm: 0.65, seaDays: 32 },
  'surabaya_new_york': { distance_km: 16000, portFee: 780, truckPerKm: 0.70, seaDays: 36 },
  // fallback routes for common combos
  'jakarta_singapore': { distance_km: 900, portFee: 230, truckPerKm: 0.33, seaDays: 2 },
  'surabaya_kuala_lumpur': { distance_km: 1400, portFee: 300, truckPerKm: 0.4, seaDays: 4 }
};

// ----------------------- PRICING (base rates & surcharges) -----------------------
const PRICING = {
  // container base (per container) - approximate / illustrative USD
  container: { "20": 700, "40": 1200, "40hc": 1400 },

  // LCL / LTL baseline per CBM
  ltl_per_cbm: 90, // USD per cbm

  // air per kg base (USD)
  air_per_kg: 6.5,

  // small cargo courier per kg base (USD)
  small_per_kg: 12,

  // fees & surcharges (percentages or fixed)
  BAF_percent: 0.08,     // Bunker Adjustment Factor (8%)
  CAF_percent: 0.04,     // Currency Adjustment Factor (4%)
  doc_fee: 45,           // documentation fee USD
  fuel_surcharge_air_percent: 0.12, // 12% fuel surcharge for air
  security_fee_air: 5,   // security fee per AWB (USD)
  remote_area_threshold_km: 8000, // threshold distance to apply remote surcharge (example)
  remote_area_surcharge: 35 // flat USD for remote destinations (courier)
};

// ----------------------- helpers -----------------------
function money(n){
  // ensure two decimals formatting in USD
  return '$' + (Math.round(n*100)/100).toLocaleString();
}

function getRouteKey(from, to){
  return (from + "_" + to).toLowerCase();
}

// DOM refs
const cargoType = document.getElementById('cargoType');
const containerSizeWrap = document.getElementById('containerSizeWrap');
const weightWrap = document.getElementById('weightWrap');
const addBtn = document.getElementById('addBtn');
const extrasList = document.getElementById('extrasList');
const estimateBtn = document.getElementById('estimateBtn');
const startTrackBtn = document.getElementById('startTrack');
const resetBtn = document.getElementById('reset');
const routeChip = document.getElementById('routeChip');

let extras = [];

// render extras UI
function renderExtras(){
  extrasList.innerHTML = '';
  extras.forEach((e, idx)=>{
    const el = document.createElement('div');
    el.className = 'line';
    el.style.marginTop='6px';
    el.innerHTML = `<div>${e.label}</div><div>${money(e.value)} <button data-idx="${idx}" class="secondary">x</button></div>`;
    extrasList.appendChild(el);
  });
  extrasList.querySelectorAll('button').forEach(b=>b.addEventListener('click', ev=>{
    extras.splice(+ev.target.dataset.idx,1);
    renderExtras();
  }));
}

// show/hide weight / container
cargoType.addEventListener('change', ev=>{
  const v = ev.target.value;
  if(v==='container'){
    containerSizeWrap.style.display='block';
    weightWrap.style.display='none';
    document.getElementById('weight').value = '';
  } else {
    containerSizeWrap.style.display='none';
    weightWrap.style.display='block';
    // set sensible default weights per cargo type
    if(v==='air') document.getElementById('weight').value = '100';
    if(v==='ltl') document.getElementById('weight').value = '1000';
    if(v==='small') document.getElementById('weight').value = '5';
  }
  updateRouteChip();
});

// add extra
addBtn.addEventListener('click', ev=>{
  ev.preventDefault();
  const label = document.getElementById('addLabel').value.trim();
  const val = parseFloat(document.getElementById('addValue').value) || 0;
  if(label && val>0){extras.push({label,value:val});renderExtras();document.getElementById('addLabel').value='';document.getElementById('addValue').value='';}
});

// update chip text
function updateRouteChip(){
  const from = document.getElementById('from').selectedOptions[0].textContent;
  const to = document.getElementById('to').selectedOptions[0].textContent;
  routeChip.textContent = `${from} → ${to}`;
}
document.getElementById('from').addEventListener('change', updateRouteChip);
document.getElementById('to').addEventListener('change', updateRouteChip);

// ----------------------- Main estimate logic (Option A: Simple Real-World) -----------------------
function estimate(){
  const from = document.getElementById('from').value;
  const to = document.getElementById('to').value;
  const key = getRouteKey(from,to);

  const route = ROUTES[key] || { distance_km: 1000, portFee: 300, truckPerKm: 0.4, seaDays: 4 };

  const cargo = cargoType.value;
  let freight=0, trucking=0, port=route.portFee, insurance=0, extrasTotal=0;

  // extras
  extrasTotal = extras.reduce((s,e)=>s+e.value,0);

  // apply per cargo logic
  if(cargo==='container'){
    // base + BAF + CAF + doc fee + port + inland trucking
    const size = document.getElementById('containerSize').value;
    const base = PRICING.container[size] || PRICING.container['20'];
    const baf = base * PRICING.BAF_percent;
    const caf = base * PRICING.CAF_percent;
    const doc = PRICING.doc_fee;
    freight = base + baf + caf + doc;
    // trucking: pickup + delivery (short distance + min land)
    trucking = (50 + Math.min(route.distance_km,300)) * route.truckPerKm;
    insurance = freight * 0.005; // 0.5% of freight value
  } else if(cargo==='ltl'){
    // using weight to compute CBM approximation
    const w = parseFloat(document.getElementById('weight').value) || 1000;
    const cbm = (w/1000) * 1.2; // crude cbm guess
    const base = cbm * PRICING.ltl_per_cbm;
    const baf = base * PRICING.BAF_percent;
    const caf = base * PRICING.CAF_percent;
    freight = base + baf + caf + PRICING.doc_fee;
    trucking = (30 + Math.min(route.distance_km,200)) * route.truckPerKm;
    insurance = freight * 0.008;
  } else if(cargo==='air'){
    // air freight: per-kg * kg + fuel surcharge + security + doc
    const kg = parseFloat(document.getElementById('weight').value) || 100;
    // NOTE: in real world, chargeable weight = max(actual kg, volumetric kg)
    const volumetric = Math.ceil((kg * 6000) / 6000); // example placeholder: kg -> vol factor 6000
    const chargeable = Math.max(kg, volumetric);
    const base = chargeable * PRICING.air_per_kg;
    const fuel = base * PRICING.fuel_surcharge_air_percent;
    const sec = PRICING.security_fee_air;
    freight = base + fuel + sec + PRICING.doc_fee;
    trucking = 20 * route.truckPerKm;
    insurance = freight * 0.01;
  } else if(cargo==='small'){
    // Small cargo / courier (DHL-like)
    // use volumetric weight for courier: (L*W*H)/5000 -> but we only have weight field so approximate
    const kg = parseFloat(document.getElementById('weight').value) || 5;
    // compute base freight and apply remote area surcharge if distance large
    const base = kg * PRICING.small_per_kg;
    const fuel = base * 0.06; // fuel surcharge ~6% for courier
    freight = base + fuel + PRICING.doc_fee;
    trucking = 8 * route.truckPerKm;
    insurance = freight * 0.015;
    if(route.distance_km > PRICING.remote_area_threshold_km) freight += PRICING.remote_area_surcharge;
  }

  // incoterm effects
  const inc = document.getElementById('incoterm').value;
  if(inc==='CIF') freight += port * 0.5;
  if(inc==='CNF') freight += port * 0.3;

  // service speed surcharge (express)
  const service = document.getElementById('service').value;
  if(service==='express') {
    // express increases freight + trucking modestly
    freight *= 1.20;
    trucking *= 1.1;
  }

  const total = Math.round((freight + trucking + port + insurance + extrasTotal) * 100) / 100;

  // render
  document.getElementById('freightVal').textContent = money(freight);
  document.getElementById('truckVal').textContent = money(trucking);
  document.getElementById('portVal').textContent = money(port);
  document.getElementById('insVal').textContent = money(insurance);
  document.getElementById('extrasVal').textContent = money(extrasTotal);
  document.getElementById('totalVal').textContent = money(total);

  // return some useful info
  return { total, route, freightBreakdown: { freight, trucking, port, insurance, extrasTotal } };
}

// estimate button
estimateBtn.addEventListener('click', ()=>{
  estimate();
});

// reset
resetBtn.addEventListener('click', ()=>{
  document.getElementById('from').value='surabaya';
  document.getElementById('to').value='singapore';
  document.getElementById('cargoType').value='container';
  document.getElementById('containerSize').value='20';
  document.getElementById('weight').value='';
  document.getElementById('incoterm').value='FOB';
  document.getElementById('payment').value='TT';
  document.getElementById('service').value='standard';
  extras=[];
  renderExtras();
  document.getElementById('freightVal').textContent='-';
  document.getElementById('truckVal').textContent='-';
  document.getElementById('portVal').textContent='-';
  document.getElementById('insVal').textContent='-';
  document.getElementById('extrasVal').textContent='-';
  document.getElementById('totalVal').textContent='-';
  stopSim();
  updateRouteChip();
});

// ----------------------- simple simulation for tracking -----------------------
let simInterval=null; let simProgress=0; let simEvents=[];

function startSim(){
  const est = estimate();
  const route = est.route;
  simProgress = 0;
  simEvents = [
    {t:0,text:'Order received'},
    {t:10,text:'Picked up by truck'},
    {t:30,text:'Arrived at origin port'},
    {t:40,text:'Loaded on vessel / flight'},
    {t:80,text:'In transit'},
    {t:95,text:'Arrived at destination port/airport'},
    {t:98,text:'Customs clearance'},
    {t:100,text:'Delivered / Ready for pickup'}
  ];

  document.getElementById('events').innerHTML='';
  document.getElementById('statusText').textContent='Tracking started — simulated progress';
  document.getElementById('progressBar').style.width='0%';

  const totalMs = Math.max(12000, (route.seaDays||4)*2000);
  const tick = 500; // update every 0.5s
  const steps = totalMs / tick;
  let step = 0;

  stopSim();
  simInterval = setInterval(()=>{
    step++;
    simProgress = Math.min(100, Math.round((step/steps)*100));
    document.getElementById('progressBar').style.width = simProgress + '%';
    simEvents.forEach(ev=>{
      if(simProgress >= ev.t && !document.querySelector('[data-event="'+ev.text+'"]')){
        const div = document.createElement('div'); div.className = 'line'; div.setAttribute('data-event',ev.text);
        const tm = new Date().toLocaleTimeString();
        div.innerHTML = `<div>${ev.text}</div><div class="small muted">${tm}</div>`;
        document.getElementById('events').appendChild(div);
      }
    });
    if(simProgress>=100) stopSim();
  }, tick);
}
function stopSim(){ if(simInterval){clearInterval(simInterval); simInterval=null; document.getElementById('statusText').textContent='No active tracking'} }
startTrackBtn.addEventListener('click', ()=>{ startSim(); });

// initial setup
renderExtras();
updateRouteChip();
