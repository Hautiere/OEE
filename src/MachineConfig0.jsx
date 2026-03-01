import { useState, useEffect, useCallback } from "react";

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ══════════════════════════════════════════════════════════════════════════════
const SK = "machine_config_v4";
const MACHINE_TYPES = ["Tour CNC","Centre d'usinage","Presse hydraulique","Robot soudure","Convoyeur","Four industriel","Compresseur","Pompe","Malaxeur","Ligne d'assemblage","Contrôle vision","Laser découpe","Perceuse","Fraiseuse","Rectifieuse","Extrudeuse","Injecteur plastique","Autre"];
const MACHINE_FUNCTIONS = ["Usinage","Assemblage","Soudage","Contrôle qualité","Manutention","Traitement thermique","Conditionnement","Test & validation","Marquage / traçabilité","Nettoyage / dégraissage","Production énergie","Autre"];

const STATUSES = {
  running:  { label:"En production", color:"#00e676" },
  idle:     { label:"En attente",    color:"#ffd600" },
  down:     { label:"En panne",      color:"#ff1744" },
  maint:    { label:"Maintenance",   color:"#ff9100" },
  inactive: { label:"Hors service",  color:"#4a5568" },
};
const EVENT_TYPES = {
  running: { label:"Production",  color:"#00e676" },
  idle:    { label:"Attente",     color:"#ffd600" },
  down:    { label:"Panne",       color:"#ff1744" },
  maint:   { label:"Maintenance", color:"#ff9100" },
};

const uid   = () => Math.random().toString(36).slice(2,10);
const trsC  = v => v>=0.85?"#00e676":v>=0.65?"#ff9100":"#ff1744";
const pct   = v => `${Math.round(v*100)}%`;
const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
const fmtDur = min => min>=60?`${Math.floor(min/60)}h${min%60?String(min%60).padStart(2,'0'):''}`:min+'min';

// ── Theme tokens ──────────────────────────────────────────────────────────────
const THEME = {
  dark: {
    app:"#070b14", header:"#0a0e1a", sidebar:"#0a0e1a",
    card:"#0d1117", cardBorder:"#1a2030", cardBg2:"#070b14",
    text:"#e2e8f0", textMuted:"#4a5568", textFaint:"#2d3748",
    input:"#0d1117", inputBorder:"#1a2030",
    treeHover:"#0d1320", treeSel:"#1a2d4a", treeSelBorder:"#4299e1",
    headerBorder:"#1a2030", sidebarBorder:"#1a2030",
    tabActive:"#63b3ed", tabBorder:"#4299e1",
  },
  light: {
    app:"#f0f4f8", header:"#ffffff", sidebar:"#ffffff",
    card:"#ffffff", cardBorder:"#e2e8f0", cardBg2:"#f7f9fc",
    text:"#1a202c", textMuted:"#718096", textFaint:"#a0aec0",
    input:"#f7f9fc", inputBorder:"#cbd5e0",
    treeHover:"#edf2f7", treeSel:"#ebf4ff", treeSelBorder:"#4299e1",
    headerBorder:"#e2e8f0", sidebarBorder:"#e2e8f0",
    tabActive:"#3182ce", tabBorder:"#4299e1",
  }
};

// ── Random event generator ────────────────────────────────────────────────────
function genEvents(seed, dayCount=14) {
  const rng = s => { let x=Math.sin(s+seed)*10000; return x-Math.floor(x); };
  const events=[]; const base=new Date(2025,1,1);
  let cursor=0; let i=0; const total=dayCount*480;
  while(cursor<total){
    const r=rng(i++);
    const type=r<0.65?"running":r<0.78?"idle":r<0.90?"down":"maint";
    const minD=type==="running"?60:type==="idle"?15:type==="down"?20:30;
    const maxD=type==="running"?240:type==="idle"?60:type==="down"?120:180;
    const dur=Math.round(minD+rng(i++)*(maxD-minD));
    const start=new Date(base.getTime()+cursor*60000);
    const end=new Date(base.getTime()+Math.min(cursor+dur,total)*60000);
    const goodPct = type==="running" ? Math.round(85+rng(i++)*14) : 0; // quality %
    events.push({id:uid(),type,start:start.toISOString(),end:end.toISOString(),note:"",goodPct});
    cursor+=dur;
  }
  return events;
}

// ── TRS calc ─────────────────────────────────────────────────────────────────
function calcWeeklyTRS(events,plannedMaint,weekOverrides) {
  if(!events?.length) return [];
  const weeks={};
  events.forEach(e=>{
    const d=new Date(e.start);
    const ws=new Date(d); ws.setDate(d.getDate()-d.getDay()+1);
    const wk=ws.toISOString().slice(0,10);
    if(!weeks[wk])weeks[wk]={running:0,idle:0,down:0,maint:0,goodMins:0,totalMins:0};
    const mins=(new Date(e.end)-new Date(e.start))/60000;
    weeks[wk][e.type]=(weeks[wk][e.type]||0)+mins;
    if(e.type==="running"){
      weeks[wk].totalMins+=mins;
      weeks[wk].goodMins+=mins*(e.goodPct||90)/100;
    }
  });
  (plannedMaint||[]).forEach(pm=>{
    const d=new Date(pm.date); d.setDate(d.getDate()-d.getDay()+1);
    const wk=d.toISOString().slice(0,10);
    if(!weeks[wk])weeks[wk]={running:0,idle:0,down:0,maint:0,goodMins:0,totalMins:0};
    weeks[wk].maint=(weeks[wk].maint||0)+Number(pm.durationMin||0);
    weeks[wk].running=Math.max(0,(weeks[wk].running||0)-Number(pm.durationMin||0));
  });
  return Object.entries(weeks).sort((a,b)=>a[0].localeCompare(b[0])).map(([date,w])=>{
    const total=(w.running||0)+(w.idle||0)+(w.down||0)+(w.maint||0);
    if(!total)return null;
    const ov=(weekOverrides||{})[date]||{};
    const available=total-(w.down||0)-(w.maint||0);
    const A=ov.A??clamp(available/total,0,1);
    const P=ov.P??clamp(0.70+(w.running/Math.max(available,1)-0.7)*0.5,0,1);
    const Q=ov.Q??clamp(w.totalMins>0?w.goodMins/w.totalMins:0.88,0,1);
    return{date,A,P,Q,TRS:A*P*Q,mins:w};
  }).filter(Boolean);
}

// ── Demo data ─────────────────────────────────────────────────────────────────
function mkM(id,name,type,fn,status,sn,maker,year,cad,notes,tags,seed){
  return{id,name,type,function:fn,status,serialNumber:sn,manufacturer:maker,yearInstalled:year,cadenceRef:cad,notes,tags,events:genEvents(seed,14),plannedMaint:[],weekOverrides:{}};
}
const DEMO={sites:[
  {id:"S1",name:"Site Lyon — Confluence",buildings:[
    {id:"B1",name:"Bâtiment A — Production",workshops:[
      {id:"W1",name:"Atelier Usinage",machines:[
        mkM("M1","Tour CNC Fanuc 300i","Tour CNC","Usinage","running","FCN-2019-0442","Fanuc","2019",30,"Outil n°4 à remplacer T2.",["CNC","priorité haute"],42),
        mkM("M2","Centre UGV 5 axes DMG","Centre d'usinage","Usinage","idle","DMG-2021-1187","DMG Mori","2021",25,"Attente commande série B.",["5 axes"],17),
        mkM("M3","Fraiseuse Maho 700","Fraiseuse","Usinage","running","MAH-2016-0088","Maho","2016",20,"Surveiller vibrations broche.",["ancienne"],91),
      ]},
      {id:"W2",name:"Atelier Assemblage",machines:[
        mkM("M4","Robot ABB IRB 2600","Robot soudure","Soudage","running","ABB-2020-0091","ABB","2020",0,"Calibration OK janv. 2025.",["robot","MIG"],55),
        mkM("M5","Presse hydraulique 200T","Presse hydraulique","Assemblage","maint","PRH-2015-0012","Schuler","2015",40,"Maintenance huile.",["critique"],33),
      ]},
    ]},
    {id:"B2",name:"Bâtiment B — Logistique",workshops:[
      {id:"W3",name:"Zone réception",machines:[
        mkM("M6","Convoyeur Knapp","Convoyeur","Manutention","running","CON-2018-0003","Knapp","2018",0,"Courroie remplacée 15/01.",["continu"],77),
      ]},
    ]},
  ]},
  {id:"S2",name:"Site Grenoble — Alpexpo",buildings:[
    {id:"B3",name:"Hall Principal",workshops:[
      {id:"W4",name:"Atelier Électronique",machines:[
        mkM("M7","Ligne SMT Juki","Ligne d'assemblage","Assemblage","running","SMT-2022-0301","Juki","2022",120,"Rebut < 0.3%.",["SMT","PCB"],64),
        mkM("M8","AOI Cognex IS7402","Contrôle vision","Contrôle qualité","running","COG-2022-0045","Cognex","2022",0,"Liée SMT.",["vision"],28),
        mkM("M9","Four refusion Heller","Four industriel","Traitement thermique","idle","HEL-2021-0119","Heller","2021",0,"Pause entre lots.",["refusion"],83),
      ]},
      {id:"W5",name:"Injection Plastique",machines:[
        mkM("M10","Arburg 720S","Injecteur plastique","Assemblage","running","ARB-2019-0207","Arburg","2019",60,"Moule #12. PA66.",["injection"],11),
        mkM("M11","KraussMaffei 150T","Injecteur plastique","Assemblage","down","KM-2017-0088","KraussMaffei","2017",45,"⚠️ PANNE — Vérin éjection.",["urgent"],6),
      ]},
    ]},
  ]},
  {id:"S3",name:"Site Bordeaux — Mérignac",buildings:[
    {id:"B4",name:"Usine Principale",workshops:[
      {id:"W6",name:"Atelier Découpe",machines:[
        mkM("M12","Laser CO₂ Trumpf 5000","Laser découpe","Usinage","running","TRU-2023-0551","Trumpf","2023",0,"TRS > 85%.",["laser","neuf"],99),
      ]},
    ]},
  ]},
]};

// ══════════════════════════════════════════════════════════════════════════════
// MINI CALENDAR PICKER (corr1)
// ══════════════════════════════════════════════════════════════════════════════
function CalendarPicker({ value, onChange, t }) {
  const [open, setOpen] = useState(false);
  const today = new Date();
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() });

  const parsed = value ? new Date(value) : null;

  const daysInMonth = (y,m) => new Date(y,m+1,0).getDate();
  const firstDay   = (y,m) => new Date(y,m,1).getDay();

  const select = (d) => {
    const iso = `${view.year}-${String(view.month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    onChange(iso); setOpen(false);
  };
  const prevM = () => setView(v => v.month===0?{year:v.year-1,month:11}:{...v,month:v.month-1});
  const nextM = () => setView(v => v.month===11?{year:v.year+1,month:0}:{...v,month:v.month+1});

  const MONTHS = ["Jan","Fév","Mar","Avr","Mai","Jun","Jul","Aoû","Sep","Oct","Nov","Déc"];
  const days = daysInMonth(view.year,view.month);
  const blank = (firstDay(view.year,view.month)+6)%7; // Monday first

  const displayVal = parsed
    ? parsed.toLocaleDateString("fr-FR",{day:"2-digit",month:"2-digit",year:"numeric"})
    : "Sélectionner une date";

  return (
    <div style={{ position:"relative" }}>
      <button onClick={()=>setOpen(o=>!o)}
        style={{ display:"flex",alignItems:"center",gap:8,width:"100%",background:t.input,color:value?t.text:t.textMuted,border:`1px solid ${t.inputBorder}`,borderRadius:6,padding:"8px 10px",fontSize:12,cursor:"pointer",fontFamily:"inherit",textAlign:"left" }}>
        <span style={{ fontSize:16 }}>📅</span>
        <span>{displayVal}</span>
        {value && <span onClick={e=>{e.stopPropagation();onChange("");}} style={{ marginLeft:"auto",color:t.textMuted,fontSize:14,lineHeight:1 }}>×</span>}
      </button>

      {open && (
        <div style={{ position:"absolute",top:"calc(100% + 4px)",left:0,zIndex:200,background:t.card,border:`1px solid ${t.cardBorder}`,borderRadius:10,padding:12,boxShadow:"0 8px 32px #00000044",minWidth:240 }}>
          {/* Header */}
          <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8 }}>
            <button onClick={prevM} style={{ background:"none",border:"none",color:t.textMuted,cursor:"pointer",fontSize:16,padding:"2px 6px" }}>‹</button>
            <span style={{ fontSize:11,fontWeight:700,color:t.text }}>{MONTHS[view.month]} {view.year}</span>
            <button onClick={nextM} style={{ background:"none",border:"none",color:t.textMuted,cursor:"pointer",fontSize:16,padding:"2px 6px" }}>›</button>
          </div>
          {/* Day headers */}
          <div style={{ display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2,marginBottom:4 }}>
            {["L","M","M","J","V","S","D"].map((d,i)=>(
              <div key={i} style={{ textAlign:"center",fontSize:8,color:t.textMuted,fontWeight:700,padding:"2px 0" }}>{d}</div>
            ))}
          </div>
          {/* Days grid */}
          <div style={{ display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2 }}>
            {Array(blank).fill(null).map((_,i)=><div key={"b"+i}/>)}
            {Array.from({length:days},(_,i)=>i+1).map(d=>{
              const iso=`${view.year}-${String(view.month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
              const isToday=today.getDate()===d&&today.getMonth()===view.month&&today.getFullYear()===view.year;
              const isSel=value===iso;
              return(
                <button key={d} onClick={()=>select(d)}
                  style={{ textAlign:"center",fontSize:10,padding:"5px 2px",borderRadius:5,cursor:"pointer",fontWeight:isSel||isToday?700:400,
                    background:isSel?"#4299e1":isToday?t.cardBg2:"none",
                    color:isSel?"#fff":isToday?"#4299e1":t.text,
                    border:`1px solid ${isSel?"#4299e1":isToday?"#4299e144":"transparent"}` }}>
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SVG DONUT
// ══════════════════════════════════════════════════════════════════════════════
function Donut({ slices, size=140, thickness=22, label, sublabel, t }) {
  const cx=size/2,cy=size/2,r=(size-thickness)/2,circ=2*Math.PI*r;
  let offset=0;
  const arcs=slices.map((sl,i)=>{
    const len=Math.max(0,sl.value)*circ,gap=circ*0.015;
    const el=<circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={sl.color} strokeWidth={thickness}
      strokeDasharray={`${Math.max(0,len-gap)} ${circ}`} strokeDashoffset={-(offset-circ*0.25)}>
      <title>{sl.title}: {Math.round(sl.value*100)}%</title></circle>;
    offset+=len; return el;
  });
  return(
    <div style={{ position:"relative",width:size,height:size,flexShrink:0 }}>
      <svg width={size} height={size}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={t?.cardBorder||"#1a2030"} strokeWidth={thickness}/>
        {arcs}
      </svg>
      <div style={{ position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",pointerEvents:"none" }}>
        <div style={{ fontSize:size>120?19:13,fontWeight:900,color:t?.text||"#e2e8f0",fontFamily:"monospace",lineHeight:1 }}>{label}</div>
        {sublabel&&<div style={{ fontSize:7,color:t?.textMuted||"#4a5568",marginTop:2,letterSpacing:"0.06em",textAlign:"center",padding:"0 8px" }}>{sublabel}</div>}
      </div>
    </div>
  );
}

// ── Bar chart ─────────────────────────────────────────────────────────────────
function BarChart({ history, width=340, height=70, t }) {
  if(!history?.length) return null;
  const bw=Math.max(4,(width/history.length)-2);
  return(
    <svg width={width} height={height+16} style={{ overflow:"visible" }}>
      {[0.65,0.85].map(v=>{
        const y=height-v*height;
        return <g key={v}>
          <line x1={0} y1={y} x2={width} y2={y} stroke={t.textFaint} strokeWidth={1} strokeDasharray="3,3"/>
          <text x={width-2} y={y-2} fill={t.textFaint} fontSize={7} textAnchor="end">{Math.round(v*100)}%</text>
        </g>;
      })}
      {history.map((h,i)=>{
        const x=i*(bw+2),bh=h.TRS*height;
        return <g key={i}>
          <rect x={x} y={height-bh} width={bw} height={bh} fill={trsC(h.TRS)} opacity={0.85} rx={2}>
            <title>{h.date} TRS:{pct(h.TRS)} A:{pct(h.A)} P:{pct(h.P)} Q:{pct(h.Q)}</title>
          </rect>
          {i%3===0&&<text x={x+bw/2} y={height+13} fill={t.textFaint} fontSize={7} textAnchor="middle">{h.date.slice(5)}</text>}
        </g>;
      })}
    </svg>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// EVENT EDITOR (corr2) — edit individual periods
// ══════════════════════════════════════════════════════════════════════════════
function EventEditor({ events, onUpdate, t }) {
  const [editId, setEditId] = useState(null);
  const [editForm, setEditForm] = useState({});

  const startEdit = (e) => { setEditId(e.id); setEditForm({ type:e.type, start:e.start.slice(0,16), end:e.end.slice(0,16), note:e.note||"", goodPct:e.goodPct??90 }); };
  const save = () => {
    onUpdate(events.map(e => e.id===editId
      ? {...e, type:editForm.type, start:editForm.start+":00", end:editForm.end+":00", note:editForm.note, goodPct:Number(editForm.goodPct)}
      : e
    ));
    setEditId(null);
  };
  const del = (id) => onUpdate(events.filter(e=>e.id!==id));
  const addEvent = () => {
    const last = events[events.length-1];
    const start = last ? last.end.slice(0,16) : "2025-02-01T08:00";
    const end   = (() => { const d=new Date(start); d.setMinutes(d.getMinutes()+60); return d.toISOString().slice(0,16); })();
    const ne = { id:uid(), type:"running", start:start+":00", end:end+":00", note:"", goodPct:90 };
    onUpdate([...events, ne]);
    startEdit(ne);
  };

  const inp2 = { background:t.input, color:t.text, border:`1px solid ${t.inputBorder}`, borderRadius:5, padding:"5px 8px", fontSize:11, fontFamily:"inherit", outline:"none" };

  return (
    <div>
      <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10 }}>
        <span style={{ fontSize:9,fontWeight:700,color:t.textFaint,letterSpacing:"0.15em",textTransform:"uppercase" }}>
          Événements ({events.length})
        </span>
        <button onClick={addEvent} style={{ padding:"4px 10px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:5,cursor:"pointer",fontSize:9,fontWeight:700 }}>+ Événement</button>
      </div>

      <div style={{ display:"flex",flexDirection:"column",gap:4,maxHeight:340,overflowY:"auto" }}>
        {events.map(e=>{
          const col=EVENT_TYPES[e.type]?.color||"#4a5568";
          const dur=Math.round((new Date(e.end)-new Date(e.start))/60000);
          const isEdit=editId===e.id;
          return(
            <div key={e.id} style={{ borderRadius:7,border:`1px solid ${isEdit?"#4299e1":col+"33"}`,background:t.cardBg2,overflow:"hidden" }}>
              {/* Row header */}
              <div style={{ display:"flex",alignItems:"center",gap:8,padding:"6px 10px" }}>
                <div style={{ width:8,height:8,borderRadius:"50%",background:col,flexShrink:0 }}/>
                <span style={{ fontSize:10,fontWeight:700,color:t.text,minWidth:80 }}>{EVENT_TYPES[e.type]?.label}</span>
                <span style={{ fontSize:9,color:t.textMuted,flex:1 }}>{e.start.slice(5,16).replace("T"," ")} · {fmtDur(dur)}</span>
                {e.type==="running"&&<span style={{ fontSize:9,color:"#68d391",fontWeight:700 }}>Q:{e.goodPct||90}%</span>}
                <button onClick={()=>isEdit?setEditId(null):startEdit(e)} style={{ padding:"2px 8px",background:isEdit?"#4299e122":"#1a2030",color:isEdit?"#63b3ed":t.textMuted,border:`1px solid ${isEdit?"#4299e144":t.inputBorder}`,borderRadius:4,cursor:"pointer",fontSize:9 }}>{isEdit?"✓ Fermer":"✏️"}</button>
                <button onClick={()=>del(e.id)} style={{ padding:"2px 6px",background:"none",color:"#fc8181",border:"1px solid #ff174433",borderRadius:4,cursor:"pointer",fontSize:10 }}>×</button>
              </div>

              {/* Edit form */}
              {isEdit&&(
                <div style={{ padding:"10px 12px",borderTop:`1px solid ${t.cardBorder}`,display:"flex",flexDirection:"column",gap:10 }}>
                  <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:8 }}>
                    <div>
                      <div style={{ fontSize:8,color:t.textMuted,marginBottom:3,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Type</div>
                      <select value={editForm.type} onChange={e=>setEditForm(p=>({...p,type:e.target.value}))} style={{...inp2,width:"100%"}}>
                        {Object.entries(EVENT_TYPES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}
                      </select>
                    </div>
                    {editForm.type==="running"&&(
                      <div>
                        <div style={{ fontSize:8,color:t.textMuted,marginBottom:3,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Qualité pièces (%)</div>
                        <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                          <input type="range" min={0} max={100} value={editForm.goodPct} onChange={e=>setEditForm(p=>({...p,goodPct:Number(e.target.value)}))} style={{ flex:1,accentColor:"#68d391" }}/>
                          <span style={{ fontSize:11,fontWeight:700,color:"#68d391",minWidth:32 }}>{editForm.goodPct}%</span>
                        </div>
                      </div>
                    )}
                    <div>
                      <div style={{ fontSize:8,color:t.textMuted,marginBottom:3,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Début</div>
                      <input type="datetime-local" value={editForm.start} onChange={e=>setEditForm(p=>({...p,start:e.target.value}))} style={{...inp2,width:"100%"}}/>
                    </div>
                    <div>
                      <div style={{ fontSize:8,color:t.textMuted,marginBottom:3,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Fin</div>
                      <input type="datetime-local" value={editForm.end} onChange={e=>setEditForm(p=>({...p,end:e.target.value}))} style={{...inp2,width:"100%"}}/>
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize:8,color:t.textMuted,marginBottom:3,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Note</div>
                    <input value={editForm.note} onChange={e=>setEditForm(p=>({...p,note:e.target.value}))} placeholder="Cause, observation…" style={{...inp2,width:"100%"}}/>
                  </div>
                  <button onClick={save} style={{ padding:"7px",background:"#4299e1",color:"#fff",border:"none",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:700 }}>💾 Enregistrer</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TIMELINE
// ══════════════════════════════════════════════════════════════════════════════
function Timeline({ events, plannedMaint, t, days=14 }) {
  const [hover, setHover] = useState(null);
  const W=700, H_ROW=24, GAP=6;
  const base=new Date(2025,1,1);
  const endMs=base.getTime()+days*24*3600000;
  const xOf=ms=>((ms-base.getTime())/(endMs-base.getTime()))*W;
  const dayTicks=Array.from({length:days+1},(_,i)=>{
    const d=new Date(base.getTime()+i*86400000);
    return{x:xOf(d.getTime()),label:d.toLocaleDateString("fr-FR",{day:"2-digit",month:"2-digit"}),isWeek:d.getDay()===1};
  });
  const evts=(events||[]).filter(e=>new Date(e.end)>base&&new Date(e.start)<new Date(endMs));
  const pmEvts=(plannedMaint||[]).map(pm=>({
    id:"pm-"+pm.id,type:"maint",
    start:pm.date+"T"+pm.startTime+":00",
    end:(()=>{const d=new Date(pm.date+"T"+pm.startTime+":00");d.setMinutes(d.getMinutes()+Number(pm.durationMin||60));return d.toISOString();})(),
    note:pm.reason,planned:true,
  }));
  const allEvts=[...evts,...pmEvts].filter(e=>new Date(e.end)>base&&new Date(e.start)<new Date(endMs));
  const bg=t.cardBg2;
  const svgH=H_ROW*2+GAP+20;

  return(
    <div style={{ overflowX:"auto" }}>
      <svg width={W} height={svgH} style={{ fontFamily:"monospace",display:"block" }}>
        <rect width={W} height={svgH} fill={bg} rx={6}/>
        {dayTicks.map((tick,i)=>(
          <g key={i}>
            <line x1={tick.x} y1={0} x2={tick.x} y2={svgH-16} stroke={t.cardBorder} strokeWidth={tick.isWeek?1.5:0.5}/>
            {i%2===0&&<text x={tick.x+2} y={svgH-4} fill={t.textFaint} fontSize={7}>{tick.label}</text>}
          </g>
        ))}
        {allEvts.map(e=>{
          const x1=clamp(xOf(new Date(e.start).getTime()),0,W);
          const x2=clamp(xOf(new Date(e.end).getTime()),0,W);
          const w=Math.max(2,x2-x1);
          const y=e.planned?H_ROW+GAP:0;
          const col=EVENT_TYPES[e.type]?.color||"#4a5568";
          return(
            <g key={e.id} onMouseEnter={()=>setHover(e)} onMouseLeave={()=>setHover(null)}>
              <rect x={x1} y={y} width={w} height={H_ROW} fill={col} opacity={e.planned?0.5:0.8} rx={2}
                stroke={hover?.id===e.id?"#fff":"none"} strokeWidth={1}/>
              {w>24&&<text x={x1+3} y={y+H_ROW/2+4} fill="#000" fontSize={7} fontWeight={700} style={{pointerEvents:"none"}}>
                {EVENT_TYPES[e.type]?.label.slice(0,7)}
              </text>}
            </g>
          );
        })}
        <text x={2} y={H_ROW/2+4} fill={t.textMuted} fontSize={7} fontWeight={700}>RÉEL</text>
        <text x={2} y={H_ROW+GAP+H_ROW/2+4} fill="#ff9100" fontSize={7} fontWeight={700}>PLANIF.</text>
        {hover&&(()=>{
          const hx=clamp(xOf(new Date(hover.start).getTime()),0,W-140);
          const hy=hover.planned?H_ROW+GAP:0;
          const dur=Math.round((new Date(hover.end)-new Date(hover.start))/60000);
          return <g>
            <rect x={hx} y={hy-28} width={150} height={24} fill={t.card} rx={4} stroke={t.cardBorder}/>
            <text x={hx+5} y={hy-18} fill={t.text} fontSize={8}>{EVENT_TYPES[hover.type]?.label} — {fmtDur(dur)}</text>
            <text x={hx+5} y={hy-8}  fill={t.textMuted} fontSize={7}>{hover.start?.slice(0,16).replace("T"," ")}</text>
          </g>;
        })()}
      </svg>
      <div style={{ display:"flex",gap:10,marginTop:6,flexWrap:"wrap" }}>
        {Object.entries(EVENT_TYPES).map(([k,v])=>(
          <span key={k} style={{ display:"flex",alignItems:"center",gap:4,fontSize:9,color:t.textMuted }}>
            <span style={{ width:12,height:8,background:v.color,borderRadius:2,display:"inline-block",opacity:0.8 }}/>
            {v.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TRS PANEL
// ══════════════════════════════════════════════════════════════════════════════
function TRSPanel({ machine, onUpdateWeek, onUpdateEvents, t }) {
  const history = calcWeeklyTRS(machine.events, machine.plannedMaint, machine.weekOverrides);
  const [editIdx, setEditIdx] = useState(null);
  const [tab, setTab] = useState("charts"); // charts | edit

  if(!history.length) return <Card t={t}><Sec t={t}>📊 TRS — Aucune donnée</Sec></Card>;

  const last=history[history.length-1];
  const avg=k=>history.reduce((s,h)=>s+h[k],0)/history.length;
  const avgTRS=avg("TRS"),avgA=avg("A"),avgP=avg("P"),avgQ=avg("Q");
  const trend=history.length>=4?last.TRS-history[history.length-4].TRS:0;

  const lossA=1-last.A,lossP=last.A*(1-last.P),lossQ=last.A*last.P*(1-last.Q),good=last.TRS;
  const mainSlices=[
    {value:good,color:"#00e676",title:"TRS net"},
    {value:lossQ,color:"#ffd600",title:"Pertes Qualité"},
    {value:lossP,color:"#ff9100",title:"Pertes Performance"},
    {value:lossA,color:"#ff1744",title:"Pertes Disponibilité"},
  ].filter(s=>s.value>0.001);

  return(
    <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
      <Card t={t} borderColor={trsC(last.TRS)+"33"}>
        <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12 }}>
          <Sec t={t}>📊 Analyse TRS — {history.length} semaines</Sec>
          <span style={{ fontSize:10,fontWeight:700,color:trend>=0?"#00e676":"#ff1744" }}>{trend>=0?"▲":"▼"} {Math.abs(Math.round(trend*100))} pts</span>
        </div>

        {/* Sub-tabs */}
        <div style={{ display:"flex",gap:2,marginBottom:14,borderBottom:`1px solid ${t.cardBorder}` }}>
          {[["charts","📊 Graphiques"],["edit","✏️ Modifier A·P·Q"]].map(([id,label])=>(
            <button key={id} onClick={()=>setTab(id)}
              style={{ padding:"6px 12px",background:"none",color:tab===id?t.tabActive:t.textMuted,border:"none",borderBottom:`2px solid ${tab===id?t.tabBorder:"transparent"}`,cursor:"pointer",fontSize:10,fontWeight:700 }}>
              {label}
            </button>
          ))}
        </div>

        {tab==="charts"&&(
          <>
            <div style={{ display:"flex",gap:20,alignItems:"flex-start",flexWrap:"wrap",marginBottom:16 }}>
              <div style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:8 }}>
                <Donut slices={mainSlices} size={150} thickness={26} label={pct(last.TRS)} sublabel="dernière semaine" t={t}/>
                <div style={{ display:"flex",gap:8,flexWrap:"wrap",justifyContent:"center" }}>
                  {[["#00e676","TRS net"],["#ffd600","Qualité"],["#ff9100","Perf."],["#ff1744","Dispo."]].map(([c,l])=>(
                    <span key={l} style={{ display:"flex",alignItems:"center",gap:3,fontSize:9,color:t.textMuted }}>
                      <span style={{ width:8,height:8,borderRadius:2,background:c,display:"inline-block" }}/>{l}
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ display:"flex",gap:12,flexWrap:"wrap" }}>
                {[
                  {k:"A",v:last.A,avg:avgA,desc:"Disponibilité",c1:"#4299e1",c2:"#ff1744"},
                  {k:"P",v:last.P,avg:avgP,desc:"Performance",  c1:"#f6ad55",c2:"#ff9100"},
                  {k:"Q",v:last.Q,avg:avgQ,desc:"Qualité",      c1:"#68d391",c2:"#ffd600"},
                ].map(({k,v,avg,desc,c1,c2})=>(
                  <div key={k} style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:4 }}>
                    <Donut slices={[{value:v,color:c1,title:desc},{value:1-v,color:c2,title:"Perte"}]} size={88} thickness={14} label={pct(v)} t={t}/>
                    <div style={{ fontSize:9,fontWeight:700,color:t.textMuted }}>{desc}</div>
                    <div style={{ fontSize:8,color:t.textFaint }}>moy. {pct(avg)}</div>
                  </div>
                ))}
              </div>
              <div style={{ display:"flex",flexDirection:"column",gap:6,minWidth:110 }}>
                {[
                  {label:"TRS moyen",val:pct(avgTRS),color:trsC(avgTRS)},
                  {label:"TRS max",  val:pct(Math.max(...history.map(h=>h.TRS))),color:"#00e676"},
                  {label:"TRS min",  val:pct(Math.min(...history.map(h=>h.TRS))),color:"#ff1744"},
                  {label:"A moyen",  val:pct(avgA),color:"#4299e1"},
                  {label:"P moyen",  val:pct(avgP),color:"#f6ad55"},
                  {label:"Q moyen",  val:pct(avgQ),color:"#68d391"},
                ].map(k=>(
                  <div key={k.label} style={{ background:t.cardBg2,borderRadius:6,padding:"5px 10px" }}>
                    <div style={{ fontSize:12,fontWeight:900,color:k.color,fontFamily:"monospace" }}>{k.val}</div>
                    <div style={{ fontSize:8,color:t.textFaint,marginTop:1 }}>{k.label}</div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <Sec t={t}>Historique hebdomadaire</Sec>
              <div style={{ overflowX:"auto" }}>
                <BarChart history={history} width={Math.max(340,history.length*30)} height={70} t={t}/>
              </div>
            </div>
          </>
        )}

        {tab==="edit"&&(
          <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
            <div style={{ fontSize:9,color:t.textFaint,marginBottom:4 }}>Ajustez A·P·Q pour chaque semaine. Surcharge les valeurs calculées.</div>
            {history.map((h,i)=>(
              <div key={h.date} style={{ background:t.cardBg2,borderRadius:8,padding:"10px 12px",border:`1px solid ${editIdx===i?"#4299e144":t.cardBorder}` }}>
                <div style={{ display:"flex",alignItems:"center",gap:10,marginBottom:editIdx===i?10:0 }}>
                  <div style={{ fontSize:10,fontWeight:700,color:t.textMuted,minWidth:60 }}>{h.date.slice(5)}</div>
                  <div style={{ flex:1,display:"flex",gap:8 }}>
                    {[["A",h.A,"#4299e1"],["P",h.P,"#f6ad55"],["Q",h.Q,"#68d391"]].map(([k,v,c])=>(
                      <span key={k} style={{ fontSize:9,color:c,fontWeight:700 }}>{k}:{pct(v)}</span>
                    ))}
                  </div>
                  <span style={{ fontSize:12,fontWeight:900,color:trsC(h.TRS),fontFamily:"monospace" }}>{pct(h.TRS)}</span>
                  <button onClick={()=>setEditIdx(editIdx===i?null:i)}
                    style={{ padding:"3px 8px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:5,cursor:"pointer",fontSize:9 }}>
                    {editIdx===i?"✓":"✏️"}
                  </button>
                </div>
                {editIdx===i&&(
                  <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
                    {[["A","#4299e1","Disponibilité"],["P","#f6ad55","Performance"],["Q","#68d391","Qualité"]].map(([k,c,desc])=>(
                      <div key={k} style={{ display:"flex",alignItems:"center",gap:10 }}>
                        <div style={{ fontSize:9,color:c,fontWeight:700,minWidth:96 }}>{desc}</div>
                        <input type="range" min={0} max={100} value={Math.round(h[k]*100)}
                          onChange={e=>onUpdateWeek(i,k,Number(e.target.value)/100)}
                          style={{ flex:1,accentColor:c,cursor:"pointer" }}/>
                        <span style={{ fontSize:10,fontWeight:700,color:c,fontFamily:"monospace",minWidth:36 }}>{pct(h[k])}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Event editor */}
      <Card t={t}>
        <Sec t={t}>✏️ Éditer les périodes d'arrêt / marche / qualité</Sec>
        <EventEditor events={machine.events||[]} onUpdate={onUpdateEvents} t={t}/>
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAINTENANCE PLANNER
// ══════════════════════════════════════════════════════════════════════════════
function MaintPlanner({ machine, onUpdate, t }) {
  const [form, setForm] = useState({ date:"", startTime:"08:00", durationMin:60, reason:"Maintenance préventive", type:"maint" });
  const [show, setShow] = useState(false);

  const add=()=>{
    if(!form.date)return;
    onUpdate({plannedMaint:[...(machine.plannedMaint||[]),{...form,id:uid(),durationMin:Number(form.durationMin)}]});
    setShow(false);
    setForm({date:"",startTime:"08:00",durationMin:60,reason:"Maintenance préventive",type:"maint"});
  };
  const del=id=>onUpdate({plannedMaint:(machine.plannedMaint||[]).filter(p=>p.id!==id)});

  const upcoming=(machine.plannedMaint||[]).filter(p=>p.date>=new Date().toISOString().slice(0,10)).sort((a,b)=>a.date.localeCompare(b.date));
  const past=(machine.plannedMaint||[]).filter(p=>p.date<new Date().toISOString().slice(0,10)).sort((a,b)=>b.date.localeCompare(a.date));

  const inp2={background:t.input,color:t.text,border:`1px solid ${t.inputBorder}`,borderRadius:6,padding:"8px 10px",fontSize:12,width:"100%",boxSizing:"border-box",fontFamily:"inherit",outline:"none"};

  return(
    <Card t={t}>
      <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12 }}>
        <Sec t={t}>🗓️ Arrêts planifiés ({(machine.plannedMaint||[]).length})</Sec>
        <button onClick={()=>setShow(s=>!s)}
          style={{ padding:"5px 12px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:9,fontWeight:700 }}>
          {show?"Annuler":"+ Planifier arrêt"}
        </button>
      </div>

      {show&&(
        <div style={{ background:t.cardBg2,borderRadius:8,padding:14,marginBottom:14,border:"1px solid #4299e144",display:"flex",flexDirection:"column",gap:10 }}>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10 }}>
            {/* corr1 — Calendar picker for date */}
            <div>
              <div style={{ fontSize:9,color:t.textMuted,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Date</div>
              <CalendarPicker value={form.date} onChange={d=>setForm(p=>({...p,date:d}))} t={t}/>
            </div>
            <div>
              <div style={{ fontSize:9,color:t.textMuted,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Heure début</div>
              <input type="time" value={form.startTime} onChange={e=>setForm(p=>({...p,startTime:e.target.value}))} style={inp2}/>
            </div>
            <div>
              <div style={{ fontSize:9,color:t.textMuted,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Durée (min)</div>
              <input type="number" min={1} value={form.durationMin} onChange={e=>setForm(p=>({...p,durationMin:e.target.value}))} style={inp2}/>
            </div>
            <div>
              <div style={{ fontSize:9,color:t.textMuted,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Type</div>
              <select value={form.type} onChange={e=>setForm(p=>({...p,type:e.target.value}))} style={inp2}>
                {[["maint","Maintenance préventive"],["down","Arrêt correctif"],["idle","Arrêt production"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <div>
            <div style={{ fontSize:9,color:t.textMuted,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Motif</div>
            <input value={form.reason} onChange={e=>setForm(p=>({...p,reason:e.target.value}))} style={inp2} placeholder="Ex: Révision annuelle…"/>
          </div>
          <button onClick={add} style={{ padding:"9px",background:"#ff9100",color:"#000",border:"none",borderRadius:7,cursor:"pointer",fontSize:11,fontWeight:900 }}>
            ✅ Enregistrer l'arrêt planifié
          </button>
        </div>
      )}

      {upcoming.length>0&&(
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:8,color:"#ff9100",fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",marginBottom:6 }}>À VENIR</div>
          {upcoming.map(pm=><PMRow key={pm.id} pm={pm} onDel={()=>del(pm.id)} t={t}/>)}
        </div>
      )}
      {past.length>0&&(
        <div>
          <div style={{ fontSize:8,color:t.textFaint,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",marginBottom:6 }}>PASSÉS</div>
          {past.map(pm=><PMRow key={pm.id} pm={pm} onDel={()=>del(pm.id)} t={t} past/>)}
        </div>
      )}
      {!(machine.plannedMaint||[]).length&&!show&&(
        <div style={{ textAlign:"center",padding:"16px 0",color:t.textFaint,fontSize:10 }}>Aucun arrêt planifié</div>
      )}
    </Card>
  );
}

function PMRow({ pm, onDel, t, past }) {
  const col=EVENT_TYPES[pm.type]?.color||"#ff9100";
  return(
    <div style={{ display:"flex",alignItems:"center",gap:10,padding:"8px 10px",background:t.cardBg2,borderRadius:7,marginBottom:4,border:`1px solid ${col}33`,opacity:past?0.5:1 }}>
      <div style={{ width:6,height:6,borderRadius:"50%",background:col,flexShrink:0 }}/>
      <div style={{ flex:1 }}>
        <div style={{ fontSize:10,fontWeight:700,color:t.text }}>{pm.reason}</div>
        <div style={{ fontSize:8,color:t.textFaint,marginTop:1 }}>{pm.date} à {pm.startTime} · {fmtDur(Number(pm.durationMin))} · {EVENT_TYPES[pm.type]?.label}</div>
      </div>
      <button onClick={onDel} style={{ padding:"3px 8px",background:"none",color:"#fc8181",border:"1px solid #ff174433",borderRadius:5,cursor:"pointer",fontSize:10 }}>×</button>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MICRO COMPONENTS
// ══════════════════════════════════════════════════════════════════════════════
function Card({ children, t, borderColor }) {
  return <div style={{ background:t.card,border:`1px solid ${borderColor||t.cardBorder}`,borderRadius:10,padding:"16px 20px" }}>{children}</div>;
}
function Sec({ children, t }) {
  return <div style={{ fontSize:9,fontWeight:700,color:t.textFaint,letterSpacing:"0.18em",marginBottom:10,textTransform:"uppercase" }}>{children}</div>;
}
function StatusDot({ status, size=8 }) {
  const s=STATUSES[status]||STATUSES.idle;
  return <span style={{ display:"inline-block",width:size,height:size,borderRadius:"50%",background:s.color,flexShrink:0,boxShadow:status==="running"?`0 0 5px ${s.color}88`:"none" }} title={s.label}/>;
}
function Tag({ label, onRemove, t }) {
  return(
    <span style={{ display:"inline-flex",alignItems:"center",gap:4,background:t.cardBg2,border:`1px solid ${t.cardBorder}`,color:"#63b3ed",fontSize:9,borderRadius:4,padding:"2px 7px",fontWeight:700 }}>
      {label}{onRemove&&<span onClick={onRemove} style={{ cursor:"pointer",color:t.textFaint,fontWeight:900,fontSize:10 }}>×</span>}
    </span>
  );
}
function Field({ label, children, t }) {
  return(
    <div style={{ display:"flex",flexDirection:"column",gap:4 }}>
      <label style={{ fontSize:9,fontWeight:700,color:t.textMuted,letterSpacing:"0.12em",textTransform:"uppercase" }}>{label}</label>
      {children}
    </div>
  );
}

function TreeNode({ label, icon, level, isSelected, isExpanded, hasChildren, badge, onClick, onToggle, children, t }) {
  return(
    <div>
      <div onClick={onClick}
        onMouseEnter={e=>{if(!isSelected)e.currentTarget.style.background=t.treeHover;}}
        onMouseLeave={e=>{if(!isSelected)e.currentTarget.style.background="transparent";}}
        style={{ display:"flex",alignItems:"center",padding:`5px 10px 5px ${10+level*14}px`,cursor:"pointer",userSelect:"none",background:isSelected?t.treeSel:"transparent",borderLeft:`2px solid ${isSelected?t.treeSelBorder:"transparent"}` }}>
        {hasChildren
          ?<span onClick={e=>{e.stopPropagation();onToggle();}} style={{ fontSize:9,color:t.textFaint,marginRight:4,width:12,textAlign:"center",flexShrink:0,display:"inline-block",transition:"transform .15s",transform:isExpanded?"rotate(90deg)":"none" }}>▶</span>
          :<span style={{ width:16,flexShrink:0 }}/>}
        <span style={{ fontSize:12,marginRight:5,flexShrink:0 }}>{icon}</span>
        <span style={{ fontSize:11,fontWeight:isSelected?700:500,color:isSelected?t.text:t.textMuted,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{label}</span>
        {badge&&<span style={{ fontSize:9,color:badge.color,fontWeight:700,marginLeft:4,flexShrink:0 }}>{badge.text}</span>}
      </div>
      {isExpanded&&children}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN APP
// ══════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [data,setData]         = useState(()=>{ try{const s=localStorage.getItem(SK);if(s)return JSON.parse(s);}catch{}return DEMO; });
  const [exp,setExp]           = useState({S1:true,B1:true,W1:true});
  const [sel,setSel]           = useState(null);
  const [tagInput,setTagInput] = useState("");
  const [activeTab,setTab]     = useState("trs");
  const [confirmPending,setCP] = useState(null);
  const [theme,setTheme]       = useState("dark"); // corr3

  useEffect(()=>{ localStorage.setItem(SK,JSON.stringify(data)); },[data]);

  const t = THEME[theme]; // current theme tokens

  // Inline style helper for inputs (depends on theme)
  const inp = { background:t.input, color:t.text, border:`1px solid ${t.inputBorder}`, borderRadius:6, padding:"8px 10px", fontSize:12, width:"100%", boxSizing:"border-box", fontFamily:"inherit", outline:"none" };

  const allMachines=data.sites.flatMap(s=>s.buildings.flatMap(b=>b.workshops.flatMap(w=>w.machines)));

  const findNode=(id,type)=>{
    for(const s of data.sites){
      if(type==="site"&&s.id===id)return s;
      for(const b of s.buildings){
        if(type==="building"&&b.id===id)return b;
        for(const w of b.workshops){
          if(type==="workshop"&&w.id===id)return w;
          for(const m of w.machines)if(type==="machine"&&m.id===id)return m;
        }
      }
    }
  };

  const countM=node=>{
    const flat=n=>n.machines?n.machines:n.workshops?n.workshops.flatMap(flat):n.buildings?n.buildings.flatMap(b=>b.workshops.flatMap(flat)):[];
    const ms=flat(node);
    return{total:ms.length,running:ms.filter(m=>m.status==="running").length,down:ms.filter(m=>m.status==="down"||m.status==="maint").length};
  };

  const updateNode=(type,id,patch)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      const walk=sites=>{for(const s of sites){if(type==="site"&&s.id===id){Object.assign(s,patch);return;}for(const b of s.buildings){if(type==="building"&&b.id===id){Object.assign(b,patch);return;}for(const w of b.workshops){if(type==="workshop"&&w.id===id){Object.assign(w,patch);return;}for(const m of w.machines)if(type==="machine"&&m.id===id){Object.assign(m,patch);return;}}}}};
      walk(next.sites);return next;
    });
  };

  const addNode=(parentType,parentId,childType)=>{
    const id=uid();
    const blank=childType==="building"?{id,name:"Nouveau bâtiment",workshops:[]}
               :childType==="workshop"?{id,name:"Nouvel atelier",machines:[]}
               :childType==="machine"?{id,name:"Nouvelle machine",type:"Autre",function:"Autre",status:"idle",serialNumber:"",manufacturer:"",yearInstalled:"",cadenceRef:0,notes:"",tags:[],events:genEvents(Math.random()*100),plannedMaint:[],weekOverrides:{}}
               :{id,name:"Nouveau site",buildings:[]};
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      if(childType==="site"){next.sites.push(blank);return next;}
      const walk=sites=>{for(const s of sites){if(childType==="building"&&s.id===parentId){s.buildings.push(blank);return;}for(const b of s.buildings){if(childType==="workshop"&&b.id===parentId){b.workshops.push(blank);return;}for(const w of b.workshops)if(childType==="machine"&&w.id===parentId){w.machines.push(blank);return;}}}};
      walk(next.sites);return next;
    });
    setExp(p=>({...p,[parentId]:true}));
    setSel({type:childType,id});
  };

  const doDelete=(type,id)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      if(type==="site"){next.sites=next.sites.filter(s=>s.id!==id);return next;}
      const walk=sites=>{for(const s of sites){if(type==="building")s.buildings=s.buildings.filter(b=>b.id!==id);for(const b of s.buildings){if(type==="workshop")b.workshops=b.workshops.filter(w=>w.id!==id);for(const w of b.workshops)if(type==="machine")w.machines=w.machines.filter(m=>m.id!==id);}};};
      walk(next.sites);return next;
    });
    setSel(null); setCP(null);
  };

  const deleteNode=(type,id)=>setCP({type,id});

  const updateWeek=(machineId,weekIdx,key,val)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      const walk=sites=>{for(const s of sites)for(const b of s.buildings)for(const w of b.workshops)for(const m of w.machines){
        if(m.id!==machineId)continue;
        if(!m.weekOverrides)m.weekOverrides={};
        const hist=calcWeeklyTRS(m.events,m.plannedMaint,m.weekOverrides);
        const wk=hist[weekIdx]?.date; if(!wk)return;
        if(!m.weekOverrides[wk])m.weekOverrides[wk]={};
        m.weekOverrides[wk][key]=val;
      }};
      walk(next.sites);return next;
    });
  };

  const updateEvents=(machineId,newEvents)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      const walk=sites=>{for(const s of sites)for(const b of s.buildings)for(const w of b.workshops)for(const m of w.machines){if(m.id===machineId){m.events=newEvents;return;}}};
      walk(next.sites);return next;
    });
  };

  const selNode=sel?findNode(sel.id,sel.type):null;
  const upd=patch=>{if(sel)updateNode(sel.type,sel.id,patch);};
  const addTag=val=>{if(!val.trim())return;upd({tags:[...(selNode?.tags||[]),val.trim()]});setTagInput("");};
  const removeTag=i=>{const tg=[...(selNode?.tags||[])];tg.splice(i,1);upd({tags:tg});};

  const getHistory=m=>calcWeeklyTRS(m.events,m.plannedMaint,m.weekOverrides);
  const icons={site:"🌐",building:"🏢",workshop:"⚙️"};
  const childTypes={site:"building",building:"workshop",workshop:"machine"};
  const statusSummary=Object.entries(STATUSES).map(([id,s])=>({id,...s,count:allMachines.filter(m=>m.status===id).length}));

  return(
    <div style={{ display:"flex",flexDirection:"column",height:"100vh",background:t.app,color:t.text,fontFamily:"'JetBrains Mono','Courier New',monospace",overflow:"hidden",transition:"background 0.25s,color 0.25s" }}>

      {/* HEADER */}
      <div style={{ background:t.header,borderBottom:`1px solid ${t.headerBorder}`,padding:"0 20px",height:48,display:"flex",alignItems:"center",gap:14,flexShrink:0 }}>
        <div style={{ background:"linear-gradient(135deg,#667eea,#4299e1)",borderRadius:7,width:28,height:28,display:"flex",alignItems:"center",justifyContent:"center",fontSize:14 }}>🏭</div>
        <div>
          <div style={{ fontSize:12,fontWeight:700,letterSpacing:"0.05em",color:t.text }}>Machine Config</div>
          <div style={{ fontSize:8,color:t.textFaint,letterSpacing:"0.15em" }}>INDUSTRIAL ASSET MANAGER · Hautiere Inc.</div>
        </div>
        <div style={{ display:"flex",gap:6,marginLeft:16,flexWrap:"wrap" }}>
          {statusSummary.filter(s=>s.count>0).map(s=>(
            <span key={s.id} style={{ fontSize:9,fontWeight:700,color:s.color,background:s.color+"18",border:`1px solid ${s.color}44`,borderRadius:4,padding:"2px 8px" }}>{s.count} {s.label}</span>
          ))}
        </div>
        <div style={{ marginLeft:"auto",display:"flex",gap:8,alignItems:"center" }}>
          {/* corr3 — Theme toggle in header, right side */}
          <button onClick={()=>setTheme(th=>th==="dark"?"light":"dark")}
            title={theme==="dark"?"Passer en mode clair":"Passer en mode sombre"}
            style={{ padding:"5px 10px",background:t.card,color:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:6,cursor:"pointer",fontSize:14,display:"flex",alignItems:"center",gap:6,transition:"all 0.2s" }}>
            {theme==="dark"?"☀️":"🌙"}
            <span style={{ fontSize:9,fontWeight:700 }}>{theme==="dark"?"Clair":"Sombre"}</span>
          </button>
          <button onClick={()=>addNode(null,null,"site")}
            style={{ padding:"5px 12px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:9,fontWeight:700 }}>
            + SITE
          </button>
        </div>
      </div>

      <div style={{ display:"flex",flex:1,overflow:"hidden" }}>

        {/* SIDEBAR */}
        <div style={{ width:290,background:t.sidebar,borderRight:`1px solid ${t.sidebarBorder}`,display:"flex",flexDirection:"column",overflow:"hidden",flexShrink:0 }}>
          <div style={{ padding:"10px 12px 6px",borderBottom:`1px solid ${t.headerBorder}`,display:"flex",alignItems:"center",justifyContent:"space-between" }}>
            <span style={{ fontSize:8,fontWeight:700,color:t.textFaint,letterSpacing:"0.18em",textTransform:"uppercase" }}>Hiérarchie</span>
            <span style={{ fontSize:9,color:t.textFaint }}>{allMachines.length} machines</span>
          </div>
          <div style={{ flex:1,overflowY:"auto",overflowX:"hidden",padding:"6px 0" }}>
            {data.sites.map(site=>{
              const sc=countM(site);
              return(
                <TreeNode key={site.id} label={site.name} icon="🌐" level={0} isSelected={sel?.id===site.id} isExpanded={!!exp[site.id]} hasChildren={site.buildings.length>0}
                  badge={sc.down>0?{text:`⚠ ${sc.down}`,color:"#ff9100"}:sc.running>0?{text:`${sc.running}▶`,color:"#00e676"}:null}
                  onClick={()=>setSel({type:"site",id:site.id})} onToggle={()=>setExp(p=>({...p,[site.id]:!p[site.id]}))} t={t}>
                  {site.buildings.map(b=>{
                    const bc=countM(b);
                    return(
                      <TreeNode key={b.id} label={b.name} icon="🏢" level={1} isSelected={sel?.id===b.id} isExpanded={!!exp[b.id]} hasChildren={b.workshops.length>0}
                        badge={bc.down>0?{text:`⚠ ${bc.down}`,color:"#ff9100"}:null}
                        onClick={()=>setSel({type:"building",id:b.id})} onToggle={()=>setExp(p=>({...p,[b.id]:!p[b.id]}))} t={t}>
                        {b.workshops.map(w=>{
                          const wc=countM(w);
                          return(
                            <TreeNode key={w.id} label={w.name} icon="⚙️" level={2} isSelected={sel?.id===w.id} isExpanded={!!exp[w.id]} hasChildren={w.machines.length>0}
                              badge={wc.down>0?{text:"⚠",color:"#ff1744"}:null}
                              onClick={()=>setSel({type:"workshop",id:w.id})} onToggle={()=>setExp(p=>({...p,[w.id]:!p[w.id]}))} t={t}>
                              {w.machines.map(m=>{
                                const hist=getHistory(m);
                                const lt=hist.length?hist[hist.length-1].TRS:null;
                                return(
                                  <TreeNode key={m.id} label={m.name} icon={<StatusDot status={m.status}/>} level={3} isSelected={sel?.id===m.id} isExpanded={false} hasChildren={false}
                                    badge={lt!=null?{text:pct(lt),color:trsC(lt)}:null}
                                    onClick={()=>{setSel({type:"machine",id:m.id});setTab("trs");}} onToggle={()=>{}} t={t}/>
                                );
                              })}
                            </TreeNode>
                          );
                        })}
                      </TreeNode>
                    );
                  })}
                </TreeNode>
              );
            })}
          </div>
        </div>

        {/* MAIN */}
        <div style={{ flex:1,overflowY:"auto",padding:"24px 28px",background:t.app }}>
          {!sel&&(
            <div style={{ display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"100%",gap:12,opacity:0.3 }}>
              <div style={{ fontSize:52 }}>🏭</div>
              <div style={{ fontSize:12,color:t.textMuted,letterSpacing:"0.1em" }}>Sélectionnez un nœud dans l'arbre</div>
              <div style={{ fontSize:9,color:t.textFaint }}>3 sites · 12 machines avec historique TRS aléatoire</div>
            </div>
          )}

          {sel&&selNode&&(()=>{
            const levels=["Site","Bâtiment","Atelier","Machine"].slice(0,["site","building","workshop","machine"].indexOf(sel.type)+1);
            return(
              <div style={{ maxWidth:900 }}>
                <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:16,flexWrap:"wrap" }}>
                  {levels.map((l,i)=>(
                    <span key={i} style={{ display:"flex",alignItems:"center",gap:6 }}>
                      {i>0&&<span style={{ color:t.cardBorder }}>›</span>}
                      <span style={{ fontSize:9,color:i===levels.length-1?t.tabActive:t.textFaint,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase" }}>{l}</span>
                    </span>
                  ))}
                </div>

                {/* SITE / BUILDING / WORKSHOP */}
                {sel.type!=="machine"&&(()=>{
                  const ct=childTypes[sel.type];
                  const clabel={site:"Bâtiment",building:"Atelier",workshop:"Machine"}[sel.type];
                  const cnts=countM(selNode);
                  const children=sel.type==="site"?selNode.buildings:sel.type==="building"?selNode.workshops:selNode.machines;
                  return(
                    <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
                      <Card t={t}>
                        <div style={{ display:"flex",alignItems:"center",gap:16 }}>
                          <div style={{ fontSize:32 }}>{icons[sel.type]||"⚙️"}</div>
                          <div style={{ flex:1 }}>
                            <input value={selNode.name} onChange={e=>upd({name:e.target.value})} style={{ background:"none",border:"none",color:t.text,fontSize:17,fontWeight:700,width:"100%",outline:"none",fontFamily:"inherit",padding:0 }}/>
                            <div style={{ fontSize:9,color:t.textFaint,marginTop:4 }}>{cnts.total} machines · {cnts.running} en prod · {cnts.down} anomalie{cnts.down>1?"s":""}</div>
                          </div>
                          <button onClick={()=>deleteNode(sel.type,sel.id)} style={{ padding:"6px 12px",background:"#1a0a0a",color:"#fc8181",border:"1px solid #ff174433",borderRadius:6,cursor:"pointer",fontSize:10 }}>🗑️</button>
                        </div>
                      </Card>
                      <Card t={t}>
                        <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12 }}>
                          <Sec t={t}>{clabel}s</Sec>
                          <button onClick={()=>addNode(sel.type,sel.id,ct)} style={{ padding:"5px 12px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:9,fontWeight:700 }}>+ {clabel}</button>
                        </div>
                        {children.length===0
                          ?<div style={{ padding:"20px 0",textAlign:"center",color:t.textFaint,fontSize:10 }}>Aucun(e) {clabel.toLowerCase()}</div>
                          :children.map(child=>{
                            const isMachine=sel.type==="workshop";
                            const cc=!isMachine?countM(child):null;
                            const hist=isMachine?getHistory(child):null;
                            const lt=hist?.length?hist[hist.length-1].TRS:null;
                            return(
                              <div key={child.id}
                                onClick={()=>{setSel({type:ct,id:child.id});if(!isMachine)setExp(p=>({...p,[sel.id]:true,[child.id]:true}));setTab("trs");}}
                                onMouseEnter={e=>e.currentTarget.style.borderColor=t.textFaint}
                                onMouseLeave={e=>e.currentTarget.style.borderColor=t.cardBorder}
                                style={{ display:"flex",alignItems:"center",gap:12,padding:"10px 12px",borderRadius:7,cursor:"pointer",marginBottom:4,background:t.cardBg2,border:`1px solid ${t.cardBorder}` }}>
                                {isMachine?<StatusDot status={child.status} size={10}/>:<span style={{ fontSize:14 }}>{icons[ct]||"⚙️"}</span>}
                                <div style={{ flex:1 }}>
                                  <div style={{ fontSize:11,fontWeight:600,color:t.text }}>{child.name}</div>
                                  {isMachine&&<div style={{ fontSize:9,color:t.textFaint,marginTop:1 }}>{child.type} · {child.function}</div>}
                                  {!isMachine&&<div style={{ fontSize:9,color:t.textFaint,marginTop:1 }}>{cc.total} machine{cc.total!==1?"s":""}</div>}
                                </div>
                                {lt!=null&&<span style={{ fontSize:12,fontWeight:700,color:trsC(lt),fontFamily:"monospace" }}>{pct(lt)}</span>}
                                <span style={{ color:t.textFaint,fontSize:12 }}>›</span>
                              </div>
                            );
                          })
                        }
                      </Card>
                    </div>
                  );
                })()}

                {/* MACHINE */}
                {sel.type==="machine"&&(()=>{
                  const m=selNode;
                  const st=STATUSES[m.status]||STATUSES.idle;
                  const hist=getHistory(m);
                  const tabs=[
                    {id:"trs",label:"📊 TRS & Charts"},
                    {id:"timeline",label:"📅 Timeline"},
                    {id:"maint",label:"🗓️ Maintenances"},
                    {id:"config",label:"⚙️ Config"},
                  ];
                  return(
                    <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
                      <Card t={t} borderColor={st.color+"33"}>
                        <div style={{ display:"flex",alignItems:"flex-start",gap:14 }}>
                          <div style={{ width:44,height:44,borderRadius:10,background:st.color+"18",border:`1.5px solid ${st.color}55`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0 }}>🔩</div>
                          <div style={{ flex:1 }}>
                            <input value={m.name} onChange={e=>upd({name:e.target.value})} style={{ background:"none",border:"none",color:t.text,fontSize:17,fontWeight:700,width:"100%",outline:"none",fontFamily:"inherit",padding:0 }}/>
                            <div style={{ display:"flex",gap:6,alignItems:"center",marginTop:6,flexWrap:"wrap" }}>
                              <span style={{ fontSize:9,fontWeight:700,color:st.color,background:st.color+"18",border:`1px solid ${st.color}44`,borderRadius:4,padding:"2px 8px" }}>● {st.label}</span>
                              <span style={{ fontSize:9,color:t.textFaint }}>{m.type} · {m.function}</span>
                              {m.serialNumber&&<span style={{ fontSize:9,color:t.textFaint,fontFamily:"monospace" }}>SN: {m.serialNumber}</span>}
                              {hist.length>0&&<span style={{ fontSize:10,fontWeight:700,color:trsC(hist[hist.length-1].TRS),fontFamily:"monospace" }}>TRS {pct(hist[hist.length-1].TRS)}</span>}
                            </div>
                          </div>
                          <button onClick={()=>deleteNode("machine",m.id)} style={{ padding:"6px 10px",background:"#1a0a0a",color:"#fc8181",border:"1px solid #ff174433",borderRadius:6,cursor:"pointer",fontSize:10 }}>🗑️</button>
                        </div>
                      </Card>

                      {/* Tabs */}
                      <div style={{ display:"flex",gap:0,borderBottom:`1px solid ${t.cardBorder}` }}>
                        {tabs.map(tb=>(
                          <button key={tb.id} onClick={()=>setTab(tb.id)}
                            style={{ padding:"8px 14px",background:"none",color:activeTab===tb.id?t.tabActive:t.textMuted,border:"none",borderBottom:`2px solid ${activeTab===tb.id?t.tabBorder:"transparent"}`,cursor:"pointer",fontSize:10,fontWeight:700,letterSpacing:"0.05em" }}>
                            {tb.label}
                          </button>
                        ))}
                      </div>

                      {activeTab==="trs"&&(
                        <TRSPanel machine={m} onUpdateWeek={(i,k,v)=>updateWeek(m.id,i,k,v)} onUpdateEvents={ev=>updateEvents(m.id,ev)} t={t}/>
                      )}

                      {activeTab==="timeline"&&(
                        <Card t={t}>
                          <Sec t={t}>📅 Timeline — 14 jours</Sec>
                          <Timeline events={m.events} plannedMaint={m.plannedMaint} t={t} days={14}/>
                          <div style={{ marginTop:16 }}>
                            <Sec t={t}>Résumé événements</Sec>
                            <div style={{ display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8 }}>
                              {Object.entries(EVENT_TYPES).map(([k,v])=>{
                                const evts2=(m.events||[]).filter(e=>e.type===k);
                                const total2=evts2.reduce((s,e)=>(new Date(e.end)-new Date(e.start))/60000+s,0);
                                return(
                                  <div key={k} style={{ background:t.cardBg2,borderRadius:7,padding:"10px 12px",border:`1px solid ${v.color}33` }}>
                                    <div style={{ fontSize:13,fontWeight:900,color:v.color,fontFamily:"monospace" }}>{Math.round(total2/60)}h</div>
                                    <div style={{ fontSize:8,color:t.textFaint,marginTop:2 }}>{v.label}</div>
                                    <div style={{ fontSize:8,color:t.textFaint }}>{evts2.length} événement{evts2.length>1?"s":""}</div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </Card>
                      )}

                      {activeTab==="maint"&&(
                        <MaintPlanner machine={m} onUpdate={upd} t={t}/>
                      )}

                      {activeTab==="config"&&(
                        <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
                          <Card t={t}>
                            <Sec t={t}>Statut opérationnel</Sec>
                            <div style={{ display:"flex",gap:8,flexWrap:"wrap" }}>
                              {Object.entries(STATUSES).map(([id,s])=>(
                                <button key={id} onClick={()=>upd({status:id})}
                                  style={{ padding:"7px 14px",borderRadius:7,cursor:"pointer",border:`1.5px solid ${m.status===id?s.color:s.color+"33"}`,background:m.status===id?s.color+"22":"transparent",color:m.status===id?s.color:t.textMuted,fontSize:10,fontWeight:700 }}>
                                  ● {s.label}
                                </button>
                              ))}
                            </div>
                          </Card>
                          <Card t={t}>
                            <Sec t={t}>Identité machine</Sec>
                            <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12 }}>
                              <Field label="Type" t={t}><select value={m.type} onChange={e=>upd({type:e.target.value})} style={inp}>{MACHINE_TYPES.map(tt=><option key={tt}>{tt}</option>)}</select></Field>
                              <Field label="Fonction" t={t}><select value={m.function} onChange={e=>upd({function:e.target.value})} style={inp}>{MACHINE_FUNCTIONS.map(f=><option key={f}>{f}</option>)}</select></Field>
                              <Field label="Fabricant" t={t}><input value={m.manufacturer||""} onChange={e=>upd({manufacturer:e.target.value})} style={inp}/></Field>
                              <Field label="N° de série" t={t}><input value={m.serialNumber||""} onChange={e=>upd({serialNumber:e.target.value})} style={inp}/></Field>
                              <Field label="Année install." t={t}><input type="number" value={m.yearInstalled||""} onChange={e=>upd({yearInstalled:e.target.value})} style={inp} min={1950} max={2040}/></Field>
                              <Field label="Cadence (pcs/h)" t={t}><input type="number" value={m.cadenceRef||0} onChange={e=>upd({cadenceRef:Number(e.target.value)||0})} style={inp} min={0}/></Field>
                            </div>
                          </Card>
                          <Card t={t}>
                            <Sec t={t}>Tags</Sec>
                            <div style={{ display:"flex",flexWrap:"wrap",gap:6,marginBottom:10 }}>
                              {(m.tags||[]).map((tag,i)=><Tag key={i} label={tag} onRemove={()=>removeTag(i)} t={t}/>)}
                              {(!m.tags?.length)&&<span style={{ fontSize:9,color:t.textFaint }}>Aucun tag</span>}
                            </div>
                            <div style={{ display:"flex",gap:8 }}>
                              <input value={tagInput} onChange={e=>setTagInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")addTag(tagInput);}} placeholder="Ajouter un tag…" style={{...inp,flex:1}}/>
                              <button onClick={()=>addTag(tagInput)} style={{ padding:"8px 14px",background:"#1a2030",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:700 }}>+</button>
                            </div>
                          </Card>
                          <Card t={t}>
                            <Sec t={t}>Notes</Sec>
                            <textarea value={m.notes||""} onChange={e=>upd({notes:e.target.value})} rows={4} placeholder="Observations…" style={{...inp,resize:"vertical",lineHeight:1.6,color:t.textMuted}}/>
                          </Card>
                          <div style={{ fontSize:8,color:t.textFaint,textAlign:"right" }}>ID: {m.id} · {(m.events||[]).length} événements</div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })()}
        </div>
      </div>

      {/* Confirm modal */}
      {confirmPending&&(
        <div style={{ position:"fixed",inset:0,background:"#00000088",display:"flex",alignItems:"center",justifyContent:"center",zIndex:999 }}>
          <div style={{ background:t.card,border:`1px solid #ff174444`,borderRadius:12,padding:"28px 32px",minWidth:280,textAlign:"center" }}>
            <div style={{ fontSize:24,marginBottom:12 }}>🗑️</div>
            <div style={{ fontSize:13,fontWeight:700,color:t.text,marginBottom:6 }}>Supprimer définitivement ?</div>
            <div style={{ fontSize:10,color:t.textMuted,marginBottom:20 }}>Cette action est irréversible.</div>
            <div style={{ display:"flex",gap:10,justifyContent:"center" }}>
              <button onClick={()=>doDelete(confirmPending.type,confirmPending.id)} style={{ padding:"9px 22px",background:"#ff1744",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:12,fontWeight:700 }}>Supprimer</button>
              <button onClick={()=>setCP(null)} style={{ padding:"9px 22px",background:t.cardBg2,color:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:7,cursor:"pointer",fontSize:12 }}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div style={{ borderTop:`1px solid ${t.headerBorder}`,padding:"5px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0,background:t.header }}>
        <span style={{ fontSize:8,color:t.textFaint,letterSpacing:"0.15em",textTransform:"uppercase" }}>Machine Config · Software products · Hautiere Inc.</span>
        <span style={{ fontSize:8,color:t.textFaint }}>{allMachines.length} machines · {data.sites.length} sites</span>
      </div>
    </div>
  );
}
