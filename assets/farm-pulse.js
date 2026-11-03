/* Farm Pulse Telegram section: the component's script, copied from
   telegram-farm-pulse.html with two site patches (farm-pulse/extract.py): a page may
   supply its own catalogue, and the API mode's wording can be set with setText()
   (assets/farm-pulse-live.js). One instance, initialised once. */
/* FARM PULSE COMPONENT
 * Data values/messages below are captured examples, including source anomalies.
 * API: window.JPiOTFarmPulse.setDataProvider(async ({systemId,sensorId,signal}) =>
 *   ({value:'27.6',unit:'°C',status:'...',suggestion:'...',updated:'2026-09-22 11:57:59',tone:'green'}));
 * Fetch through YOUR SERVER, never embed Telegram bot tokens. Provider receives AbortSignal.
 * setDataProvider(null) returns to screenshot demo. No provider is connected by default.
 */
(()=>{'use strict';
const root=document.getElementById('jp-farm-pulse');if(!root)return;
/* SITE PATCH (farm-pulse/extract.py): a page may carry its own catalogue as JSON in the section,
   in a script element of type application/json marked data-fp-data, holding
   {"text":{...},"systems":[...]}. Without one, everything below behaves exactly as supplied. */
const fpData=(()=>{const n=root.querySelector('script[data-fp-data]');if(!n)return null;try{return JSON.parse(n.textContent)}catch(e){return null}})();
const fpText=Object.assign({mode:'Screenshot demo',date:'22 Sep 2026',welcome:'Explore the Farm Pulse bot. Tap Start to browse the systems and captured sensor readings.',mainNote:'This preview uses captured readings, not live farm data.',sensorsNote:'Captured readings · 22 September 2026',browse:'Screenshot demo · Browse the captured bot flow.',reloaded:'Screenshot data reloaded. Values and capture time stay unchanged.',apiLive:'API data',apiReady:'API configured · screenshot fallback',apiDate:'Source timestamp below',apiBrowse:'API configured. Select a sensor to request its reading.',apiUpdated:'Reading updated from the connected data provider.'},fpData&&fpData.text);
const low='Increase nutrient solution concentration to support plant growth.';
const good='Monitor readings regularly and adjust farm practices as needed.';
const warm='Soil/solution temperature is generally favorable for root activity.';
const alk='Use an appropriate soil amendment to lower pH, based on a soil test.';
const systems=fpData&&Array.isArray(fpData.systems)?fpData.systems:[
['chemistry','🌡️','EC PH TEMP','Advanced Chemistry & Climate Control',[
['ph1','PH1','MAIN TANK_PH','8.60','pH','Too alkaline for many crops',alk,'11:42:59','red'],
['temp1','TEMP1','MAIN TANK_TEMP1','27.4','°C','Generally favorable temperature',warm,'11:46:59','green'],
['ph2','PH2','MIXING TANK_PH2','0.00','pH','Too acidic for many crops','Apply agricultural lime (dolomite) to raise pH to optimal 6.0-7.0 range.','11:43:59','red'],
['temp2','TEMP2','MIXING TANK_TEMP2','0.0','°C','Too cold for many crops','Use mulching to insulate soil and protect root temperature.','11:46:59','blue'],
['ph3','PH3','INJECTOR_PH3','80.00','pH','Low concentration for many crops',low,'11:44:59','amber'],
['temp3','TEMP3','TEMP3','14.00','°C','Low concentration for many crops',low,'11:46:59','amber'],
['ec1','EC1','MIXING TANK_EC1','298.00','μS/cm','Low concentration for many crops',low,'11:45:59','amber'],
['ec2','EC2','INJECTOR_EC2','12403.00','μS/cm','High concentration - monitor closely','Flush growing media with plain water to reduce salt buildup.','11:47:59','red']]],
['water','💧','Water Level','Comprehensive Water Level Monitoring',[
['main','Main Tank','WL_MAIN TANK','0.00','L','Very low, refill soon','Refill water tank urgently to ensure uninterrupted irrigation supply.','11:48:59','red'],
['mixing','Mixing Tank','WL_MIXING TANK','51.00','L','Low water level','Schedule water refill soon to avoid irrigation interruption.','11:48:59','amber'],
['ab','A/B Supply','WL_AB','0.00','','Good condition',good,'11:48:59','green']]],
['pressure','📊','Pressure','Plot-Specific Pressure Monitoring',[
['plot-a','Plot A','CILI','0.00','PSI','Very low pressure','Check pump operation and clear any pipe blockages to restore pressure.','11:49:59','red'],
['plot-b','Plot B','ROCK MELON','268.00','PSI','Very high pressure','Reduce pressure using pressure regulator to avoid drip emitter damage.','11:50:59','red']]],
['npk','🌱','NPK','Moisture, pH, EC, temperature, and nutrient measurements',[
['moisture','Moisture 1','MOISTURE1','0.0','%','Too dry, needs water','Irrigate according to crop requirements; plants may be under water stress.','11:51:59','red'],
['ph','pH','PH','9.00','pH','Too alkaline for many crops',alk,'11:52:59','red'],
['ec','EC','EC','0.00','μS/cm','Low concentration for many crops',low,'11:51:59','amber'],
['temperature','Temperature','TEMP','26.9','°C','Generally favorable temperature',warm,'11:52:59','green'],
['potassium','Potassium','POTOSIUM','0','ppm','Very low potassium','Apply potassium fertilizer (e.g., potassium sulfate) to improve fruit quality.','11:51:59','red'],
['nitrogen','Nitrogen','NITROGEN','0','ppm','Very low nitrogen','Apply nitrogen-rich fertilizer (e.g., urea or ammonium nitrate) to boost vegetative growth.','11:52:59','red'],
['phosphorus','Phosphorus','PHOSPORUS','0.00','ppm','Very low phosphorus','Apply phosphorus fertilizer (e.g., TSP or DAP) to boost flowering and root development.','11:52:59','red']]],
['meter','⚡','Meter','Electrical measurements',[
['voltage','Voltage','VOLTAGE','250.01','','Good condition',good,'11:53:59','green'],
['current','Current','CURENT','1.04','','Good condition',good,'11:54:59','green']]],
['weight','⚖','Weight','Weight measurement',[
['weight','Weight','WEIGHT','-0.15','Kg','Please place plant on the weight','Please place plant on the weight','11:55:59','neutral']]],
['weather','🌤','Weather','Comprehensive Weather Monitoring',[
['co2','CO2','CO2','510.00','ppm','High CO2, good for growth','CO2 levels support healthy photosynthesis.','11:55:59','green'],
['temperature','Temperature','TEMP','27.6','°C','Generally favorable temperature',warm,'11:57:59','green'],
['humidity','Humidity','HUMIDITY','81.80','','Good condition',good,'11:56:59','green'],
['light','Light','LIGHT','125.00','','Good condition',good,'11:57:59','green'],
['wind','Wind','WIND','0.00','m/s','Very calm, good for pollination','Consider fans for air circulation to prevent fungal buildup.','11:56:59','green'],
['direction','Direction','DIRECTION','225.00','°','South wind, warmer air',low,'11:57:59','neutral'],
['rain','Rain','rain','0.00','mm','No rain, irrigation needed','Activate drip irrigation system to maintain soil moisture.','11:56:59','blue'],
['ozone','Ozone','ozone','508.00','','Good condition',good,'11:58:59','green']]]
].map(([id,icon,label,description,rows])=>({id,icon,label,description,sensors:rows.map(([id,label,name,value,unit,status,suggestion,time,tone])=>({id,label,name,value,unit,status,suggestion,updated:'2026-09-22 '+time,tone}))}));
const chat=root.querySelector('#fp-chat'),notice=root.querySelector('#fp-notice');
const tones={red:'#f3a49b',amber:'#e9c389',green:'#abd4a9',blue:'#a0c9ef',neutral:'#bbcad2'};
let state={view:'start',system:null,sensor:null},provider=null,controller=null,revision=0,lastReading=null,lastFromAPI=false;
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}
function button(label,action,id,full=false){const b=el('button','fp-key'+(full?' fp-full':''),label);b.type='button';b.dataset.fpAction=action;if(id)b.dataset.id=id;return b}
function cancel(){revision++;if(controller)controller.abort();controller=null}
function setNotice(text){notice.textContent=text}
function mode(live=false){root.querySelector('#fp-mode').textContent=live?fpText.apiLive:provider?fpText.apiReady:fpText.mode;root.querySelector('#fp-date').textContent=live?fpText.apiDate:fpText.date}
function render(focus=true){chat.replaceChildren();mode(state.view==='reading'&&lastFromAPI);root.querySelectorAll('.fp-steps li').forEach((n,i)=>{n.removeAttribute('aria-current');if(i===({main:0,sensors:1,reading:2}[state.view]))n.setAttribute('aria-current','step')});
if(state.view==='start'){const w=el('div','fp-welcome');w.append(el('div','fp-welcome-icon','🌱'),el('h3','','Meet your farm’s\nconversation starter.'),el('p','',fpText.welcome));const b=button('START','start');b.className='fp-start';w.append(b);chat.append(w);return}
const sys=systems.find(s=>s.id===state.system),sensor=sys?.sensors.find(s=>s.id===state.sensor);
// Inline keyboard callbacks edit the bot response; they do not send chat messages.
chat.append(el('div','fp-user','/start'));
const msg=el('div','fp-message'),heading=el('h3','',state.view==='main'?'🌾 FARM PULSE':state.view==='sensors'?sys.icon+' FARM PULSE / '+sys.label:'🔎 '+sensor.name);heading.tabIndex=-1;msg.append(heading);
const keys=el('div','fp-keyboard');
if(state.view==='main'){msg.append(el('p','fp-tagline','✨ Your farm. Your data. Your next decision.'),el('p','','Monitor every important signal in one simple dashboard. Choose a system below to view live readings and practical insights.'),el('hr'),el('p','fp-tagline','📡 LIVE MONITORING CENTER'),el('p','','👇 Select a system to get started'),el('p','fp-message-note',fpText.mainNote));systems.forEach((s,i)=>keys.append(button(s.icon+' '+s.label,'system',s.id,systems.length%2===1&&i===systems.length-1)))}
else if(state.view==='sensors'){msg.append(el('p','fp-tagline',sys.description),el('p','','Choose a sensor for its latest reading.'),el('p','fp-message-note',provider?'Open a sensor to request a reading.':fpText.sensorsNote));sys.sensors.forEach((s,i)=>keys.append(button(s.label,'sensor',s.id,sys.sensors.length%2===1&&i===sys.sensors.length-1)));keys.append(button('⌂ Main Menu','main',null,true))}
else{const r=lastReading||sensor;msg.className+=' fp-reading';const dots={red:'🔴',amber:'🟠',green:'🟢',blue:'🔵',neutral:'⚪'};
msg.append(el('div','fp-reading-row','💡 Current Value: '+r.value+(r.unit?' '+r.unit:'')),el('div','fp-reading-row','📁 System: '+sys.label.toUpperCase()),el('div','fp-reading-row',(dots[r.tone]||dots.neutral)+' Status: '+r.status),el('div','fp-reading-row','💬 Suggestion: '+r.suggestion),el('div','fp-reading-row','🕒 Updated: '+r.updated));
keys.append(button('🔄 Refresh','refresh',null,true),button('⬅ Back to Sensors','back',null,true),button('🏠 Main Menu','main',null,true))}
chat.append(msg,keys);if(focus)heading.focus({preventScroll:true});}
function navigate(view,system=null,sensor=null){cancel();state={view,system,sensor};lastReading=null;lastFromAPI=false;render();setNotice(view==='start'?'Interactive preview · No messages are sent to Telegram.':provider?fpText.apiBrowse:fpText.browse);if(view==='reading'&&provider)refresh()}
async function refresh(){if(state.view!=='reading')return;if(!provider){setNotice(fpText.reloaded);return}cancel();const token=revision;controller=new AbortController();const refreshButton=chat.querySelector('[data-fp-action="refresh"]');refreshButton.disabled=true;refreshButton.textContent='Refreshing…';setNotice('Requesting the latest reading…');const activeController=controller;const timeout=setTimeout(()=>activeController.abort(),15000);
try{const r=await provider({systemId:state.system,sensorId:state.sensor,signal:controller.signal});if(token!==revision)return;if(!r||!['value','unit','status','suggestion','updated'].every(k=>typeof r[k]==='string'&&r[k].length<3000))throw Error('Invalid data');lastReading={...r,tone:tones[r.tone]?r.tone:'neutral'};lastFromAPI=true;render(false);setNotice(fpText.apiUpdated)}
catch(e){if(token!==revision)return;setNotice('Could not update the reading. The displayed data and its timestamp have been retained.');}
finally{clearTimeout(timeout);if(token===revision){const b=chat.querySelector('[data-fp-action="refresh"]');if(b){b.disabled=false;b.textContent='🔄 Refresh'}}}}
root.addEventListener('click',e=>{const b=e.target.closest('[data-fp-action]');if(!b||!root.contains(b))return;const a=b.dataset.fpAction;
if(a==='start'||a==='main')navigate('main');else if(a==='reset')navigate('start');else if(a==='system')navigate('sensors',b.dataset.id);else if(a==='sensor')navigate('reading',state.system,b.dataset.id);else if(a==='back')navigate('sensors',state.system);else if(a==='weight')navigate('sensors','weight');else if(a==='refresh')refresh();
if(a==='start'||a==='weight'){if(matchMedia('(max-width:680px)').matches)root.querySelector('.fp-shell').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'})}});
window.JPiOTFarmPulse={setDataProvider(fn){if(fn!==null&&typeof fn!=='function')throw TypeError('Provider must be a function or null');cancel();provider=fn;navigate('main')},getSensorCatalog(){return systems.map(s=>({id:s.id,label:s.label,sensors:s.sensors.map(r=>({id:r.id,label:r.label,name:r.name}))}))},reset(){navigate('start')},setText(t){Object.assign(fpText,t||{});mode(state.view==='reading'&&lastFromAPI)}};
render(false);
})();
