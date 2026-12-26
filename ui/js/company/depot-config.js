// A construction catalogue shared by the purchase list and the 3D module's inspector.
import { html, tr, Btn, Icon, useState, setUi } from './kit.js';
import { actMore } from './more.js';

const PARKS = [
  ['straight', 'Straight parking', false, false],
  ['diagonal', 'Diagonal parking', true, false],
  ['parts-straight', 'Straight parts yard', false, true],
  ['parts-diagonal', 'Diagonal parts yard', true, true],
];
const STYLES = [
  ['standard','Standard building','cladding'],
  ['industrial','Industrial building','cladding'],
  ['modern','Modern building','plaster'],
  ['traditional','Traditional building','brick'],
];
const FINISHES = [['cladding','Steel cladding'],['brick','Brick'],['plaster','Plaster']];
const COLOURS = [['wall','Walls','#e9ebef'],['roof','Roofs','#b7bec9'],['trim','Trims','#2a75f7'],['door','Doors','#8c95a3']];
const SURFACES = [['asphalt','Asphalt'],['concrete','Concrete'],['gravel','Gravel']];
export const customArea = area => ['parking','offices','workshop','wash','fuel'].includes(area);

function Form({area,row,module,globalLook,place}) {
  const parking=area==='parking', edit=!!module;
  const [zone,setZone]=useState(()=>module?.zone || {module:0,name:'',diagonal:false,parts:false,surface:'asphalt'});
  const [design,setDesign]=useState(()=>module?.design || {module:module?.id||0,name:'',style:'standard',look:{finish:globalLook?.finish||'cladding',wall:globalLook?.wall||null,roof:globalLook?.roof||null,trim:globalLook?.trim||null,door:globalLook?.door||null}});
  const [busy,setBusy]=useState(false);
  const patch=p=>parking?setZone(z=>({...z,...p})):setDesign(d=>({...d,...p}));
  const lookPatch=p=>setDesign(d=>({...d,look:{...d.look,...p}}));
  const parkType=PARKS.find(([, ,diag,parts])=>diag===zone.diagonal&&parts===zone.parts)?.[0];
  const selectStyle=(style,finish)=>setDesign(d=>({...d,style,look:{...d.look,finish}}));
  const go=async()=>{
    if(busy)return;
    const spec=parking?{zone}:{design};
    if(!edit&&place){setUi('depot',{catalog:null,view:'3d',placing:{area,...spec,cost:row.cost},selected:null,moving:false});return;}
    setBusy(true);
    try {
      const r=edit?await actMore(parking?'depot_configure_parking':'depot_configure_building',parking?zone:{design}):await actMore('depot_build',{area,...spec});
      if(r?.ok)setUi('depot',{catalog:null});
    } finally {setBusy(false);}
  };
  return html`<div class="dp-config-form" data-area=${area}>
    <div class="dp-config-header"><b>${edit?tr('Customize module'):tr('Choose construction type')} · ${row?.label||module?.title}</b><button type="button" class="dp-config-close" aria-label=${tr('Cancel')} onClick=${()=>setUi('depot',{catalog:null})}>×</button></div>
    <div class="dp-choice-grid">
      ${parking?PARKS.map(([id,label,diagonal,parts])=>html`<button key=${id} type="button" class=${'dp-choice '+(parkType===id?'on':'')} aria-pressed=${parkType===id} onClick=${()=>patch({diagonal,parts})}>
        <div class=${'dp-parking-sample '+(diagonal?'diagonal ':'')+(parts?'parts':'')}><i/><i/><i/><i/><i/></div><b>${tr(label)}</b></button>`):STYLES.map(([id,label,finish])=>html`<button key=${id} type="button" class=${'dp-choice '+(design.style===id?'on':'')} aria-pressed=${design.style===id} onClick=${()=>selectStyle(id,finish)}>
        <div class=${'dp-building-sample '+id}><i/><i/><i/></div><b>${tr(label)}</b></button>`)}
    </div>
    <label>${tr(parking?'Parking name':'Building name')}<input class="co-field" maxlength="40" value=${parking?zone.name:design.name} onInput=${e=>patch({name:e.currentTarget.value})}/></label>
    ${parking?html`<label>${tr('Parking surface')}<select class="co-field" value=${zone.surface} onChange=${e=>patch({surface:e.currentTarget.value})}>${SURFACES.map(([k,l])=>html`<option value=${k}>${tr(l)}</option>`)}</select></label>`:html`
      <label>${tr('Walls of')}<select class="co-field" value=${design.look.finish} onChange=${e=>lookPatch({finish:e.currentTarget.value})}>${FINISHES.map(([k,l])=>html`<option value=${k}>${tr(l)}</option>`)}</select></label>
      <div class="dp-config-colours">${COLOURS.map(([k,l,def])=>html`<label>${tr(l)}<span><input type="color" aria-label=${tr(l)} value=${design.look[k]||globalLook?.[k]||def} onChange=${e=>lookPatch({[k]:e.currentTarget.value})}/><button type="button" title=${tr('Default')} onClick=${()=>lookPatch({[k]:null})}>↶</button></span></label>`)}</div>
      <small>${tr('Building designs change appearance, not capacity or operating costs.')}</small>`}
    <div class="dp-config-footer"><span>${edit?tr('Free'):row.cost}</span><${Btn} kind="primary" icon=${edit?'check_circle':'add'} disabled=${busy} label=${tr(edit?'Save customization':place?'Place in 3D':'Build on first free spot')} onClick=${go}/></div>
  </div>`;
}

export function DepotCatalog({rows,modules,look,place,catalog}) {
  const items=rows.filter(r=>customArea(r.key)&&r.place&&r.cost&&!r.locked&&!r.works);
  const existing=modules.filter(m=>customArea(m.area)&&!m.building);
  const chosen=typeof catalog?.module==='number'?existing.find(m=>m.id===catalog.module):null;
  const row=chosen?rows.find(r=>r.key===chosen.area):items.find(r=>r.key===catalog?.area);
  return html`<div class="dp-catalog">
    <div class="dp-config-header"><b>${tr('Construction catalogue')}</b></div>
    <div class="dp-catalog-areas">${items.map(a=>html`<button type="button" class=${'dp-area '+(!chosen&&row?.key===a.key?'on':'')} onClick=${()=>setUi('depot',{catalog:{area:a.key},placing:null,moving:false})}><${Icon} name=${a.icon} size=${18}/><span><b>${a.label}</b><small>${a.cost}</small></span></button>`)}${!items.length&&html`<span class="t-soft">${tr('No new construction available.')}</span>`}</div>
    <label class="dp-config-existing">${tr('Customize existing module')}<select class="co-field" value=${chosen?.id||''} onChange=${e=>{const id=Number(e.currentTarget.value);setUi('depot',{catalog:id?{module:id}:null,placing:null,moving:false});}}><option value="">${tr('Choose module')}</option>${existing.map(m=>html`<option value=${m.id}>${m.zone?.name||m.design?.name||m.title} · #${m.id}</option>`)}</select></label>
    ${row&&html`<${Form} key=${chosen?'module-'+chosen.id:'build-'+row.key} area=${row.key} row=${row} module=${chosen} globalLook=${look} place=${place}/>`}
  </div>`;
}
