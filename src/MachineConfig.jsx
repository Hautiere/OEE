import { useState, useEffect, useRef } from "react";

// Responsive hook
function useWindowWidth() {
  const [w, setW] = useState(typeof window !== "undefined" ? window.innerWidth : 1200);
  useEffect(()=>{
    const h = () => setW(window.innerWidth);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return w;
}

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ══════════════════════════════════════════════════════════════════════════════
const SK = "machine_config_v6";
const MACHINE_TYPES = ["CNC Lathe","Machining Center","Hydraulic Press","Welding Robot","Conveyor","Industrial Oven","Compressor","Pump","Mixer","Assembly Line","Vision Inspection","Laser Cutter","Drill","Milling Machine","Grinder","Extruder","Injection Molder","Other"];
const MACHINE_FUNCTIONS = ["Machining","Assembly","Welding","Quality Control","Material Handling","Heat Treatment","Packaging","Test & Validation","Traceability","Cleaning","Energy Production","Other"];
const STATUSES = {
  running:  { label:"Running",     color:"#00e676" },
  idle:     { label:"Idle",        color:"#ffd600" },
  down:     { label:"Down",        color:"#ff1744" },
  maint:    { label:"Maintenance", color:"#ff9100" },
  inactive: { label:"Inactive",    color:"#4a5568" },
};
const EVENT_TYPES = {
  running: { label:"Production", color:"#00e676" },
  idle:    { label:"Idle",       color:"#ffd600" },
  down:    { label:"Breakdown",  color:"#ff1744" },
  maint:   { label:"Maintenance",color:"#ff9100" },
};

// ── Navigation modules (evol4) ────────────────────────────────────────────────
const NAV_MODULES = [
  { id:"assets",   icon:"🏭", label:"Asset Manager",    badge:null },
  { id:"oee",      icon:"📊", label:"OEE / TRS",        badge:null },
  { id:"alerts",   icon:"🔔", label:"Alerts",           badge:"2" },
  { id:"reports",  icon:"📋", label:"Reports",          badge:null },
  { id:"settings", icon:"⚙️", label:"Settings",         badge:null },
];

const uid    = () => Math.random().toString(36).slice(2,10);
const trsC   = v => v>=0.85?"#00e676":v>=0.65?"#ff9100":"#ff1744";
const pct    = v => `${Math.round(v*100)}%`;
const clamp  = (v,a,b) => Math.min(b,Math.max(a,v));
const fmtDur = m => m>=60?`${Math.floor(m/60)}h${m%60?String(m%60).padStart(2,'0'):''}`:m+'min';

// ── Theme tokens ──────────────────────────────────────────────────────────────
const THEME = {
  dark: {
    app:"#070b14", header:"#0a0e1a", sidebar:"#0a0e1a", nav:"#060910",
    card:"#0d1117", cardBorder:"#253148", cardBg2:"#0a0f1e",
    text:"#e2e8f0", textMuted:"#a0b0c8", textFaint:"#6b82a0",
    input:"#0d1117", inputBorder:"#2a3f5f",
    treeHover:"#111c2e", treeSel:"#1a3358", treeSelBorder:"#60a5fa",
    headerBorder:"#1a2840", sidebarBorder:"#1a2840", navBorder:"#1a2840",
    tabActive:"#93c5fd", tabBorder:"#60a5fa", secLabel:"#7090b0",
    navItemHover:"#111c2e", navItemSel:"#1a3358",
  },
  light: {
    app:"#f0f4f8", header:"#ffffff", sidebar:"#ffffff", nav:"#1e2d42",
    card:"#ffffff", cardBorder:"#c8d8e8", cardBg2:"#edf2f7",
    text:"#0f1923", textMuted:"#2d4060", textFaint:"#4a6080",
    input:"#ffffff", inputBorder:"#8090a8",
    treeHover:"#dde8f5", treeSel:"#bfd4ef", treeSelBorder:"#1d4ed8",
    headerBorder:"#b8cce0", sidebarBorder:"#b8cce0", navBorder:"#162338",
    tabActive:"#1d4ed8", tabBorder:"#2563eb", secLabel:"#3a5070",
    navItemHover:"#253a56", navItemSel:"#1e40af",
  }
};

// ══════════════════════════════════════════════════════════════════════════════
// RANDOM EVENTS & TRS CALC
// ══════════════════════════════════════════════════════════════════════════════
function genEvents(seed, dayCount=14) {
  const rng = s => { let x=Math.sin(s+seed)*10000; return x-Math.floor(x); };
  const events=[]; const base=new Date(2025,1,1);
  let cursor=0, i=0; const total=dayCount*480;
  while(cursor<total){
    const r=rng(i++);
    const type=r<0.65?"running":r<0.78?"idle":r<0.90?"down":"maint";
    const minD=type==="running"?60:type==="idle"?15:type==="down"?20:30;
    const maxD=type==="running"?240:type==="idle"?60:type==="down"?120:180;
    const dur=Math.round(minD+rng(i++)*(maxD-minD));
    const start=new Date(base.getTime()+cursor*60000);
    const end=new Date(base.getTime()+Math.min(cursor+dur,total)*60000);
    const goodPct=type==="running"?Math.round(85+rng(i++)*14):0;
    events.push({id:uid(),type,start:start.toISOString(),end:end.toISOString(),note:"",goodPct});
    cursor+=dur;
  }
  return events;
}

function calcWeeklyTRS(events, plannedMaint, weekOverrides) {
  if(!events?.length) return [];
  const weeks={};
  events.forEach(e=>{
    const d=new Date(e.start);
    const ws=new Date(d); ws.setDate(d.getDate()-d.getDay()+1);
    const wk=ws.toISOString().slice(0,10);
    if(!weeks[wk])weeks[wk]={running:0,idle:0,down:0,maint:0,goodMins:0,totalRunMins:0};
    const mins=(new Date(e.end)-new Date(e.start))/60000;
    weeks[wk][e.type]=(weeks[wk][e.type]||0)+mins;
    if(e.type==="running"){weeks[wk].totalRunMins+=mins;weeks[wk].goodMins+=mins*(e.goodPct||90)/100;}
  });
  (plannedMaint||[]).forEach(pm=>{
    const d=new Date(pm.date); d.setDate(d.getDate()-d.getDay()+1);
    const wk=d.toISOString().slice(0,10);
    if(!weeks[wk])weeks[wk]={running:0,idle:0,down:0,maint:0,goodMins:0,totalRunMins:0};
    weeks[wk].maint=(weeks[wk].maint||0)+Number(pm.durationMin||0);
    weeks[wk].running=Math.max(0,(weeks[wk].running||0)-Number(pm.durationMin||0));
  });
  return Object.entries(weeks).sort((a,b)=>a[0].localeCompare(b[0])).map(([date,w])=>{
    const total=(w.running||0)+(w.idle||0)+(w.down||0)+(w.maint||0); if(!total)return null;
    const ov=(weekOverrides||{})[date]||{};
    const avail=total-(w.down||0)-(w.maint||0);
    const A=ov.A??clamp(avail/total,0,1);
    const P=ov.P??clamp(0.70+(w.running/Math.max(avail,1)-0.7)*0.5,0,1);
    const Q=ov.Q??clamp(w.totalRunMins>0?w.goodMins/w.totalRunMins:0.88,0,1);
    return{date,A,P,Q,TRS:A*P*Q,mins:w};
  }).filter(Boolean);
}

// ══════════════════════════════════════════════════════════════════════════════
// DEMO DATA (English)
// ══════════════════════════════════════════════════════════════════════════════
function mkM(id,name,type,fn,status,sn,maker,year,cad,notes,tags,seed){
  return{id,name,type,function:fn,status,serialNumber:sn,manufacturer:maker,yearInstalled:year,cadenceRef:cad,notes,tags,events:genEvents(seed,14),plannedMaint:[],weekOverrides:{}};
}
const DEMO={sites:[
  {id:"S1",name:"Lyon Plant — Confluence",buildings:[
    {id:"B1",name:"Building A — Production",workshops:[
      {id:"W1",name:"Machining Workshop",machines:[
        mkM("M1","CNC Lathe Fanuc 300i","CNC Lathe","Machining","running","FCN-2019-0442","Fanuc","2019",30,"Tool #4 to replace Q2.",["CNC","high-priority"],42),
        mkM("M2","5-Axis DMG UGV Center","Machining Center","Machining","idle","DMG-2021-1187","DMG Mori","2021",25,"Waiting for batch B order.",["5-axis"],17),
        mkM("M3","Maho 700 Mill","Milling Machine","Machining","running","MAH-2016-0088","Maho","2016",20,"Monitor spindle vibrations.",["legacy"],91),
      ]},
      {id:"W2",name:"Assembly Workshop",machines:[
        mkM("M4","ABB IRB 2600 Robot","Welding Robot","Welding","running","ABB-2020-0091","ABB","2020",0,"Calibration OK Jan 2025.",["robot","MIG"],55),
        mkM("M5","200T Hydraulic Press","Hydraulic Press","Assembly","maint","PRH-2015-0012","Schuler","2015",40,"Hydraulic oil maintenance.",["critical"],33),
      ]},
    ]},
    {id:"B2",name:"Building B — Logistics",workshops:[
      {id:"W3",name:"Receiving Area",machines:[
        mkM("M6","Knapp Conveyor","Conveyor","Material Handling","running","CON-2018-0003","Knapp","2018",0,"Belt sector 3 replaced 01/15.",["continuous"],77),
      ]},
    ]},
  ]},
  {id:"S2",name:"Grenoble Plant — Alpexpo",buildings:[
    {id:"B3",name:"Main Hall",workshops:[
      {id:"W4",name:"Electronics Workshop",machines:[
        mkM("M7","Juki SMT Line","Assembly Line","Assembly","running","SMT-2022-0301","Juki","2022",120,"PCB series C. Scrap < 0.3%.",["SMT","PCB"],64),
        mkM("M8","Cognex AOI IS7402","Vision Inspection","Quality Control","running","COG-2022-0045","Cognex","2022",0,"Linked to SMT line.",["vision"],28),
        mkM("M9","Heller Reflow Oven","Industrial Oven","Heat Treatment","idle","HEL-2021-0119","Heller","2021",0,"Idle between batches.",["reflow"],83),
      ]},
      {id:"W5",name:"Plastic Injection",machines:[
        mkM("M10","Arburg 720S","Injection Molder","Assembly","running","ARB-2019-0207","Arburg","2019",60,"Mold #12. Cycle 28s. PA66.",["injection"],11),
        mkM("M11","KraussMaffei 150T","Injection Molder","Assembly","down","KM-2017-0088","KraussMaffei","2017",45,"⚠️ DOWN — Ejector cylinder failed.",["urgent"],6),
      ]},
    ]},
  ]},
  {id:"S3",name:"Bordeaux Plant — Mérignac",buildings:[
    {id:"B4",name:"Main Factory",workshops:[
      {id:"W6",name:"Cutting Workshop",machines:[
        mkM("M12","Trumpf 5000 CO₂ Laser","Laser Cutter","Machining","running","TRU-2023-0551","Trumpf","2023",0,"New machine. OEE > 85%.",["laser","new"],99),
      ]},
    ]},
  ]},
]};

// ══════════════════════════════════════════════════════════════════════════════
// JSON EXPORT (evol2) — structured format ready for machine integration
// ══════════════════════════════════════════════════════════════════════════════
function buildExportPayload(data) {
  const allMachines = data.sites.flatMap(s=>
    s.buildings.flatMap(b=>
      b.workshops.flatMap(w=>
        w.machines.map(m=>({
          // Identity
          machineId: m.id,
          name: m.name,
          type: m.type,
          function: m.function,
          serialNumber: m.serialNumber,
          manufacturer: m.manufacturer,
          yearInstalled: m.yearInstalled,
          referenceRate: m.cadenceRef,
          // Hierarchy
          site: s.name,
          siteId: s.id,
          building: b.name,
          buildingId: b.id,
          workshop: w.name,
          workshopId: w.id,
          // Current status
          currentStatus: m.status,
          tags: m.tags,
          notes: m.notes,
          // OEE history (weekly)
          oeeHistory: calcWeeklyTRS(m.events, m.plannedMaint, m.weekOverrides).map(h=>({
            weekStart: h.date,
            availability: Math.round(h.A*1000)/1000,
            performance:  Math.round(h.P*1000)/1000,
            quality:      Math.round(h.Q*1000)/1000,
            oee:          Math.round(h.TRS*1000)/1000,
          })),
          // Raw events (suitable for real PLC/SCADA integration)
          events: (m.events||[]).map(e=>({
            eventId: e.id,
            type: e.type,
            startTime: e.start,
            endTime: e.end,
            durationMin: Math.round((new Date(e.end)-new Date(e.start))/60000),
            qualityPct: e.goodPct||0,
            note: e.note||"",
          })),
          // Planned maintenance windows
          plannedMaintenance: (m.plannedMaint||[]).map(pm=>({
            id: pm.id,
            date: pm.date,
            startTime: pm.startTime,
            durationMin: pm.durationMin,
            type: pm.type,
            reason: pm.reason,
          })),
        }))
      )
    )
  );
  return {
    exportedAt: new Date().toISOString(),
    exportVersion: "1.0",
    // Schema hint for future integration
    schema: {
      note: "Use machineId as foreign key to link with PLC/SCADA data sources",
      oeeFormula: "OEE = Availability × Performance × Quality",
      eventTypes: Object.keys(EVENT_TYPES),
      statusTypes: Object.keys(STATUSES),
    },
    summary: {
      totalSites: data.sites.length,
      totalMachines: allMachines.length,
      byStatus: Object.keys(STATUSES).reduce((acc,s)=>({...acc,[s]:allMachines.filter(m=>m.currentStatus===s).length}),{}),
    },
    sites: data.sites.map(s=>({
      siteId: s.id,
      name: s.name,
      buildings: s.buildings.map(b=>({
        buildingId: b.id,
        name: b.name,
        workshops: b.workshops.map(w=>({
          workshopId: w.id,
          name: w.name,
          machineIds: w.machines.map(m=>m.id),
        }))
      }))
    })),
    machines: allMachines,
  };
}

function downloadJSON(data) {
  const payload = buildExportPayload(data);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `machine-config-export-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── JSON Import — reconstruct internal data from export payload ───────────────
function importFromPayload(payload) {
  // Accept both raw internal format (sites[]) and export format (machines[]+sites[])
  if (payload.sites && payload.machines) {
    // Export format: rebuild hierarchy from sites[] skeleton + machines[] data
    const machineMap = {};
    payload.machines.forEach(m => {
      machineMap[m.machineId] = {
        id:            m.machineId,
        name:          m.name,
        type:          m.type || "Other",
        function:      m.function || "Other",
        status:        m.currentStatus || "idle",
        serialNumber:  m.serialNumber || "",
        manufacturer:  m.manufacturer || "",
        yearInstalled: m.yearInstalled || "",
        cadenceRef:    m.referenceRate || 0,
        notes:         m.notes || "",
        tags:          m.tags || [],
        weekOverrides: {},
        plannedMaint:  (m.plannedMaintenance||[]).map(pm=>({
          id:          pm.id || uid(),
          date:        pm.date,
          startTime:   pm.startTime,
          durationMin: pm.durationMin,
          type:        pm.type,
          reason:      pm.reason,
        })),
        events: (m.events||[]).map(e=>({
          id:       e.eventId || uid(),
          type:     e.type,
          start:    e.startTime,
          end:      e.endTime,
          note:     e.note || "",
          goodPct:  e.qualityPct || 0,
        })),
      };
    });
    const rebuilt = {
      sites: payload.sites.map(s=>({
        id:   s.siteId,
        name: s.name,
        description: s.description || "",
        buildings: (s.buildings||[]).map(b=>({
          id:   b.buildingId,
          name: b.name,
          description: b.description || "",
          workshops: (b.workshops||[]).map(w=>({
            id:   w.workshopId,
            name: w.name,
            description: w.description || "",
            oeeThreshold: w.oeeThreshold || { good:0.85, warn:0.65 },
            machines: (w.machineIds||[]).map(mid=>machineMap[mid]).filter(Boolean),
          }))
        }))
      }))
    };
    return { ok:true, data:rebuilt };
  }
  // Raw internal format (direct localStorage snapshot)
  if (payload.sites && Array.isArray(payload.sites)) {
    return { ok:true, data:{ sites: payload.sites } };
  }
  return { ok:false, error:"Unrecognized format. Expected { sites, machines } or { sites }." };
}

// ══════════════════════════════════════════════════════════════════════════════
// CALENDAR PICKER
// ══════════════════════════════════════════════════════════════════════════════
function CalendarPicker({ value, onChange, t }) {
  const [open, setOpen] = useState(false);
  const today           = new Date();
  const [view, setView] = useState({ year:today.getFullYear(), month:today.getMonth() });
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const days   = new Date(view.year, view.month+1, 0).getDate();
  const blank  = (new Date(view.year, view.month, 1).getDay()+6)%7;
  const select = d => { onChange(`${view.year}-${String(view.month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`); setOpen(false); };
  const prevM  = () => setView(v=>v.month===0?{year:v.year-1,month:11}:{...v,month:v.month-1});
  const nextM  = () => setView(v=>v.month===11?{year:v.year+1,month:0}:{...v,month:v.month+1});
  const disp   = value ? new Date(value+"T00:00").toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"}) : "Select date…";
  return(
    <div style={{ position:"relative" }}>
      <button onClick={()=>setOpen(o=>!o)} style={{ display:"flex",alignItems:"center",gap:8,width:"100%",background:t.input,color:value?t.text:t.textFaint,border:`1px solid ${t.inputBorder}`,borderRadius:6,padding:"8px 10px",fontSize:12,cursor:"pointer",fontFamily:"inherit",textAlign:"left" }}>
        <span>📅</span><span style={{ flex:1 }}>{disp}</span>
        {value&&<span onClick={e=>{e.stopPropagation();onChange("");}} style={{ color:t.textFaint,fontSize:14 }}>×</span>}
      </button>
      {open&&(
        <div style={{ position:"absolute",top:"calc(100% + 4px)",left:0,zIndex:300,background:t.card,border:`1px solid ${t.cardBorder}`,borderRadius:10,padding:12,boxShadow:"0 8px 32px #00000055",minWidth:240 }}>
          <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8 }}>
            <button onClick={prevM} style={{ background:"none",border:"none",color:t.textMuted,cursor:"pointer",fontSize:18,padding:"2px 6px" }}>‹</button>
            <span style={{ fontSize:12,fontWeight:700,color:t.text }}>{MONTHS[view.month]} {view.year}</span>
            <button onClick={nextM} style={{ background:"none",border:"none",color:t.textMuted,cursor:"pointer",fontSize:18,padding:"2px 6px" }}>›</button>
          </div>
          <div style={{ display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2,marginBottom:4 }}>
            {["M","T","W","T","F","S","S"].map((d,i)=><div key={i} style={{ textAlign:"center",fontSize:9,color:t.textFaint,fontWeight:700 }}>{d}</div>)}
          </div>
          <div style={{ display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2 }}>
            {Array(blank).fill(null).map((_,i)=><div key={"b"+i}/>)}
            {Array.from({length:days},(_,i)=>i+1).map(d=>{
              const iso=`${view.year}-${String(view.month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
              const isSel=value===iso, isToday=today.getDate()===d&&today.getMonth()===view.month&&today.getFullYear()===view.year;
              return<button key={d} onClick={()=>select(d)} style={{ textAlign:"center",fontSize:11,padding:"5px 2px",borderRadius:5,cursor:"pointer",fontWeight:isSel||isToday?700:400,background:isSel?"#4299e1":isToday?t.cardBg2:"none",color:isSel?"#fff":isToday?"#4299e1":t.text,border:`1px solid ${isSel?"#4299e1":isToday?"#4299e144":"transparent"}` }}>{d}</button>;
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
      <svg width={size} height={size}><circle cx={cx} cy={cy} r={r} fill="none" stroke={t.cardBorder} strokeWidth={thickness}/>{arcs}</svg>
      <div style={{ position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",pointerEvents:"none" }}>
        <div style={{ fontSize:size>120?18:12,fontWeight:900,color:t.text,fontFamily:"monospace",lineHeight:1 }}>{label}</div>
        {sublabel&&<div style={{ fontSize:7,color:t.textMuted,marginTop:3,textAlign:"center",padding:"0 6px" }}>{sublabel}</div>}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// BAR CHART
// ══════════════════════════════════════════════════════════════════════════════
function BarChart({ history, t }) {
  const [hov, setHov] = useState(null);
  if(!history?.length) return null;
  const W=Math.max(560, history.length*52), H=120, PAD_L=32;
  const bw=Math.max(10, (W-PAD_L)/history.length - 5);
  return(
    <div style={{ overflowX:"auto" }}>
      <div style={{ display:"flex",gap:14,marginBottom:8,flexWrap:"wrap" }}>
        {[{c:"#00e676",l:"Excellent ≥85%"},{c:"#ff9100",l:"Acceptable ≥65%"},{c:"#ff1744",l:"Poor <65%"}].map(k=>(
          <span key={k.l} style={{ display:"flex",alignItems:"center",gap:5,fontSize:10,color:t.textMuted,fontWeight:600 }}>
            <span style={{ width:14,height:3,background:k.c,display:"inline-block",borderRadius:2 }}/>{k.l}
          </span>
        ))}
        <span style={{ fontSize:9,color:t.textFaint,marginLeft:"auto" }}>Hover bars for detail</span>
      </div>
      <svg width={W} height={H+50} style={{ overflow:"visible",display:"block",fontFamily:"monospace" }}>
        {[0,25,50,65,75,85,100].map(v=>{
          const y=H-v/100*H, imp=v===65||v===85;
          return<g key={v}>
            <line x1={PAD_L} y1={y} x2={W} y2={y} stroke={imp?t.textFaint:t.cardBorder} strokeWidth={imp?1.5:0.5} strokeDasharray={imp?"5,3":"2,4"}/>
            <text x={PAD_L-4} y={y+4} fill={imp?t.textMuted:t.textFaint} fontSize={imp?9:7} textAnchor="end" fontWeight={imp?700:400}>{v}%</text>
          </g>;
        })}
        {history.map((h,i)=>{
          const x=PAD_L+i*(bw+5), bh=Math.max(4,h.TRS*H), col=trsC(h.TRS), isHov=hov===i;
          return<g key={i} style={{ cursor:"pointer" }} onMouseEnter={()=>setHov(i)} onMouseLeave={()=>setHov(null)}>
            <rect x={x} y={H-bh} width={bw} height={bh} fill={col} opacity={isHov?1:0.78} rx={3}/>
            <text x={x+bw/2} y={H-bh-5} fill={col} fontSize={isHov?11:9} textAnchor="middle" fontWeight={700}>{pct(h.TRS)}</text>
            <text x={x+bw/2} y={H+14} fill={t.textMuted} fontSize={8} textAnchor="middle" fontWeight={isHov?700:400}>{h.date.slice(5)}</text>
            {isHov&&(()=>{
              const px=Math.min(x,W-158);
              return<g>
                <rect x={px} y={H-bh-72} width={154} height={62} fill={t.card} rx={5} stroke={col} strokeWidth={1.5}/>
                <text x={px+7} y={H-bh-56} fill={t.text} fontSize={9} fontWeight={700}>{h.date}</text>
                <text x={px+7} y={H-bh-40} fill={col} fontSize={13} fontWeight={900}>OEE {pct(h.TRS)}</text>
                <text x={px+7}   y={H-bh-24} fill="#4299e1" fontSize={9}>A:{pct(h.A)}</text>
                <text x={px+56}  y={H-bh-24} fill="#f6ad55" fontSize={9}>P:{pct(h.P)}</text>
                <text x={px+105} y={H-bh-24} fill="#68d391" fontSize={9}>Q:{pct(h.Q)}</text>
                <text x={px+7}   y={H-bh-10} fill={t.textMuted} fontSize={7}>= {pct(h.A)}×{pct(h.P)}×{pct(h.Q)}</text>
              </g>;
            })()}
          </g>;
        })}
      </svg>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TIMELINE
// ══════════════════════════════════════════════════════════════════════════════
function Timeline({ events, plannedMaint, t, days=14 }) {
  const [hover, setHover] = useState(null);
  const containerRef = useRef(null);
  const [W, setW] = useState(800);
  useEffect(()=>{
    const obs=new ResizeObserver(e=>setW(e[0].contentRect.width||800));
    if(containerRef.current)obs.observe(containerRef.current);
    return()=>obs.disconnect();
  },[]);
  const H_ROW=32, GAP=8, PAD_L=50;
  const base=new Date(2025,1,1), endMs=base.getTime()+days*24*3600000;
  const xOf=ms=>PAD_L+((ms-base.getTime())/(endMs-base.getTime()))*(W-PAD_L-4);
  const dayTicks=Array.from({length:days+1},(_,i)=>{
    const d=new Date(base.getTime()+i*86400000);
    return{x:xOf(d.getTime()),label:d.toLocaleDateString("en-GB",{day:"2-digit",month:"2-digit"}),isWeek:d.getDay()===1};
  });
  const evts=(events||[]).filter(e=>new Date(e.end)>base&&new Date(e.start)<new Date(endMs));
  const pmEvts=(plannedMaint||[]).map(pm=>({
    id:"pm-"+pm.id,type:"maint",
    start:pm.date+"T"+pm.startTime+":00",
    end:(()=>{const d=new Date(pm.date+"T"+pm.startTime+":00");d.setMinutes(d.getMinutes()+Number(pm.durationMin||60));return d.toISOString();})(),
    note:pm.reason,planned:true,
  }));
  const all=[...evts,...pmEvts].filter(e=>new Date(e.end)>base&&new Date(e.start)<new Date(endMs));
  const svgH=H_ROW*2+GAP+24;
  return(
    <div ref={containerRef} style={{ width:"100%" }}>
      <svg width={W} height={svgH+4} style={{ display:"block",fontFamily:"monospace" }}>
        <rect width={W} height={svgH+4} fill={t.cardBg2} rx={8}/>
        {dayTicks.map((tk,i)=><g key={i}>
          <line x1={tk.x} y1={0} x2={tk.x} y2={svgH} stroke={t.cardBorder} strokeWidth={tk.isWeek?2:0.5}/>
          {i%2===0&&<text x={tk.x+2} y={svgH-4} fill={t.textMuted} fontSize={9}>{tk.label}</text>}
        </g>)}
        <text x={4} y={H_ROW/2+5} fill={t.textMuted} fontSize={9} fontWeight={700}>ACTUAL</text>
        <text x={4} y={H_ROW+GAP+H_ROW/2+5} fill="#ff9100" fontSize={9} fontWeight={700}>PLANNED</text>
        {all.map(e=>{
          const x1=clamp(xOf(new Date(e.start).getTime()),PAD_L,W-4);
          const x2=clamp(xOf(new Date(e.end).getTime()),PAD_L,W-4);
          const w=Math.max(3,x2-x1), y=e.planned?H_ROW+GAP:0;
          const col=EVENT_TYPES[e.type]?.color||"#4a5568", isHov=hover?.id===e.id;
          return<g key={e.id} onMouseEnter={()=>setHover(e)} onMouseLeave={()=>setHover(null)} style={{ cursor:"pointer" }}>
            <rect x={x1} y={y+2} width={w} height={H_ROW-4} fill={col} opacity={e.planned?0.5:0.85} rx={3} stroke={isHov?"#fff":"none"} strokeWidth={1.5}/>
            {w>36&&<text x={x1+5} y={y+H_ROW/2+4} fill="#000" fontSize={9} fontWeight={700} style={{pointerEvents:"none"}}>{EVENT_TYPES[e.type]?.label}</text>}
          </g>;
        })}
        {hover&&(()=>{
          const hx=clamp(xOf(new Date(hover.start).getTime()),PAD_L,W-168);
          const hy=hover.planned?H_ROW+GAP:0, dur=Math.round((new Date(hover.end)-new Date(hover.start))/60000);
          const col=EVENT_TYPES[hover.type]?.color||"#4a5568";
          return<g>
            <rect x={hx} y={hy-52} width={164} height={46} fill={t.card} rx={6} stroke={col} strokeWidth={1.5}/>
            <text x={hx+8} y={hy-36} fill={col} fontSize={11} fontWeight={700}>{EVENT_TYPES[hover.type]?.label}</text>
            <text x={hx+8} y={hy-22} fill={t.text} fontSize={9}>{hover.start?.slice(0,16).replace("T"," ")}</text>
            <text x={hx+8} y={hy-9}  fill={t.textMuted} fontSize={9}>Duration: {fmtDur(dur)}</text>
          </g>;
        })()}
      </svg>
      <div style={{ display:"flex",gap:12,marginTop:8,flexWrap:"wrap" }}>
        {Object.entries(EVENT_TYPES).map(([k,v])=>(
          <span key={k} style={{ display:"flex",alignItems:"center",gap:5,fontSize:10,color:t.textMuted,fontWeight:600 }}>
            <span style={{ width:14,height:10,background:v.color,borderRadius:3,display:"inline-block",opacity:0.85 }}/>{v.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// EVENT EDITOR
// ══════════════════════════════════════════════════════════════════════════════
function EventEditor({ events, onUpdate, t }) {
  const [editId,   setEditId]   = useState(null);
  const [editForm, setEditForm] = useState({});
  const [filter,   setFilter]   = useState("all");
  const [page,     setPage]     = useState(0);
  const PAGE=8;
  const filtered=filter==="all"?events:events.filter(e=>e.type===filter);
  const pageCount=Math.ceil(filtered.length/PAGE);
  const pageItems=filtered.slice(page*PAGE,page*PAGE+PAGE);
  const editingEvt=editId&&!pageItems.find(e=>e.id===editId)?events.find(e=>e.id===editId):null;
  const visible=editingEvt?[editingEvt,...pageItems]:pageItems;
  const closeEdit=()=>setEditId(null);
  const save=()=>{
    onUpdate(events.map(e=>e.id===editId?{...e,type:editForm.type,start:editForm.start+":00",end:editForm.end+":00",note:editForm.note,goodPct:Number(editForm.goodPct)}:e));
    setEditId(null);
  };
  const del=id=>onUpdate(events.filter(e=>e.id!==id));
  const addEvent=()=>{
    const last=events[events.length-1];
    const start=last?last.end.slice(0,16):"2025-02-01T08:00";
    const d=new Date(start); d.setMinutes(d.getMinutes()+60);
    const end=d.toISOString().slice(0,16);
    const ne={id:uid(),type:"running",start:start+":00",end:end+":00",note:"",goodPct:90};
    onUpdate([...events,ne]);
    setFilter("all"); setPage(Math.floor(events.length/PAGE));
    setEditId(ne.id); setEditForm({type:ne.type,start:ne.start.slice(0,16),end:ne.end.slice(0,16),note:"",goodPct:90});
  };
  const inp2={background:t.input,color:t.text,border:`1px solid ${t.inputBorder}`,borderRadius:5,padding:"7px 9px",fontSize:12,fontFamily:"inherit",outline:"none",width:"100%"};
  return(
    <div>
      <div style={{ display:"flex",alignItems:"center",gap:8,marginBottom:12,flexWrap:"wrap" }}>
        <span style={{ fontSize:10,fontWeight:700,color:t.textMuted }}>{events.length} event{events.length!==1?"s":""} · {filtered.length} shown</span>
        <div style={{ display:"flex",gap:4,flex:1,flexWrap:"wrap" }}>
          {[["all","All",null],["running","Production","#00e676"],["down","Breakdown","#ff1744"],["maint","Maintenance","#ff9100"],["idle","Idle","#ffd600"]].map(([v,l,c])=>{
            const active=filter===v, col=c||"#4299e1";
            return<button key={v} onClick={()=>{setFilter(v);setPage(0);}}
              style={{ padding:"3px 10px",borderRadius:5,cursor:"pointer",fontSize:9,fontWeight:active?700:500,background:active?col+"22":t.cardBg2,color:active?col:t.textMuted,border:`1px solid ${active?col+"88":t.cardBorder}` }}>{l}</button>;
          })}
        </div>
        <button onClick={addEvent} style={{ padding:"5px 12px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:10,fontWeight:700 }}>+ Add</button>
      </div>
      {visible.length===0
        ?<div style={{ textAlign:"center",padding:"20px 0",color:t.textFaint,fontSize:11 }}>No events of this type</div>
        :visible.map(e=>{
          const col=EVENT_TYPES[e.type]?.color||"#4a5568", dur=Math.round((new Date(e.end)-new Date(e.start))/60000), isEd=editId===e.id;
          return<div key={e.id} style={{ marginBottom:6,borderRadius:8,border:`1px solid ${isEd?col:col+"44"}`,background:t.card,overflow:"hidden" }}>
            <div style={{ display:"flex",alignItems:"center",gap:10,padding:"10px 14px",minHeight:44 }}>
              <div style={{ width:10,height:10,borderRadius:"50%",background:col,flexShrink:0,boxShadow:`0 0 6px ${col}88` }}/>
              <div style={{ flex:1,minWidth:0 }}>
                <div style={{ fontSize:11,fontWeight:700,color:t.text }}>{EVENT_TYPES[e.type]?.label}</div>
                <div style={{ fontSize:10,color:t.textMuted,marginTop:1 }}>
                  {e.start.slice(5,16).replace("T"," ")} → {e.end.slice(5,16).replace("T"," ")} · <span style={{ color:col,fontWeight:600 }}>{fmtDur(dur)}</span>
                  {e.type==="running"&&<span style={{ marginLeft:8,color:"#68d391",fontWeight:700 }}>Q:{e.goodPct||90}%</span>}
                </div>
              </div>
              <button onClick={()=>{ if(isEd){ closeEdit(); } else { setEditId(e.id); setEditForm({type:e.type,start:e.start.slice(0,16),end:e.end.slice(0,16),note:e.note||"",goodPct:e.goodPct??90}); } }}
                style={{ padding:"4px 10px",background:isEd?col+"22":t.cardBg2,color:isEd?col:t.textMuted,border:`1px solid ${isEd?col+"66":t.cardBorder}`,borderRadius:5,cursor:"pointer",fontSize:10,fontWeight:700,whiteSpace:"nowrap" }}>
                {isEd?"✓ Done":"✏️ Edit"}
              </button>
              <button onClick={()=>del(e.id)} style={{ padding:"4px 8px",background:"none",color:"#fc8181",border:"1px solid #ff174444",borderRadius:5,cursor:"pointer",fontSize:11 }}>×</button>
            </div>
            {isEd&&(
              <div style={{ padding:"12px 14px",borderTop:`1px solid ${col}33`,background:t.cardBg2,display:"flex",flexDirection:"column",gap:12 }}>
                <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10 }}>
                  <div>
                    <div style={{ fontSize:9,color:t.textFaint,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Event Type</div>
                    <select value={editForm.type} onChange={e=>setEditForm(p=>({...p,type:e.target.value}))} style={inp2}>
                      {Object.entries(EVENT_TYPES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </div>
                  {editForm.type==="running"&&(
                    <div>
                      <div style={{ fontSize:9,color:t.textFaint,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Quality Rate (Q)</div>
                      <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                        <input type="range" min={0} max={100} value={editForm.goodPct} onChange={e=>setEditForm(p=>({...p,goodPct:Number(e.target.value)}))} style={{ flex:1,accentColor:"#68d391" }}/>
                        <span style={{ fontSize:13,fontWeight:700,color:"#68d391",minWidth:36,fontFamily:"monospace" }}>{editForm.goodPct}%</span>
                      </div>
                    </div>
                  )}
                  <div>
                    <div style={{ fontSize:9,color:t.textFaint,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Start</div>
                    <input type="datetime-local" value={editForm.start} onChange={e=>setEditForm(p=>({...p,start:e.target.value}))} style={inp2}/>
                  </div>
                  <div>
                    <div style={{ fontSize:9,color:t.textFaint,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>End</div>
                    <input type="datetime-local" value={editForm.end} onChange={e=>setEditForm(p=>({...p,end:e.target.value}))} style={inp2}/>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize:9,color:t.textFaint,marginBottom:4,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Note / Root Cause</div>
                  <input value={editForm.note} onChange={e=>setEditForm(p=>({...p,note:e.target.value}))} placeholder="Cause, observation…" style={inp2}/>
                </div>
                <button onClick={save} style={{ padding:"9px",background:"#4299e1",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:12,fontWeight:700 }}>💾 Save</button>
              </div>
            )}
          </div>;
        })
      }
      {pageCount>1&&(
        <div style={{ display:"flex",alignItems:"center",justifyContent:"center",gap:10,marginTop:12 }}>
          <button onClick={()=>setPage(p=>Math.max(0,p-1))} disabled={page===0}
            style={{ padding:"5px 14px",background:t.cardBg2,color:page===0?t.textFaint:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:6,cursor:page===0?"default":"pointer",fontSize:11 }}>‹ Prev</button>
          <span style={{ fontSize:10,color:t.textMuted,fontWeight:600 }}>Page {page+1} / {pageCount}</span>
          <button onClick={()=>setPage(p=>Math.min(pageCount-1,p+1))} disabled={page>=pageCount-1}
            style={{ padding:"5px 14px",background:t.cardBg2,color:page>=pageCount-1?t.textFaint:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:6,cursor:page>=pageCount-1?"default":"pointer",fontSize:11 }}>Next ›</button>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// OEE / TRS PANEL
// ══════════════════════════════════════════════════════════════════════════════
function OEEPanel({ machine, onUpdateWeek, onUpdateEvents, t }) {
  const [editIdx, setEditIdx] = useState(null);
  const [subtab,  setSubtab]  = useState("charts");
  const history=calcWeeklyTRS(machine.events,machine.plannedMaint,machine.weekOverrides);
  if(!history.length) return <Card t={t}><SLabel t={t}>📊 OEE — No data available</SLabel></Card>;
  const last=history[history.length-1];
  const avg=k=>history.reduce((s,h)=>s+h[k],0)/history.length;
  const avgOEE=avg("TRS"),avgA=avg("A"),avgP=avg("P"),avgQ=avg("Q");
  const trend=history.length>=4?last.TRS-history[history.length-4].TRS:0;
  const lossA=1-last.A,lossP=last.A*(1-last.P),lossQ=last.A*last.P*(1-last.Q),good=last.TRS;
  const mainSlices=[{value:good,color:"#00e676",title:"OEE net"},{value:lossQ,color:"#ffd600",title:"Quality loss"},{value:lossP,color:"#ff9100",title:"Performance loss"},{value:lossA,color:"#ff1744",title:"Availability loss"}].filter(s=>s.value>0.001);
  return(
    <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
      <Card t={t} borderColor={trsC(last.TRS)+"44"}>
        <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4 }}>
          <SLabel t={t}>📊 OEE Analysis — {history.length} weeks</SLabel>
          <span style={{ fontSize:11,fontWeight:700,color:trend>=0?"#00e676":"#ff1744",fontFamily:"monospace" }}>
            {trend>=0?"▲":"▼"} {Math.abs(Math.round(trend*100))} pts (4w trend)
          </span>
        </div>
        <div style={{ display:"flex",gap:0,marginBottom:16,borderBottom:`1px solid ${t.cardBorder}` }}>
          {[["charts","📊 Charts"],["edit","✏️ Override A·P·Q"]].map(([id,lbl])=>(
            <button key={id} onClick={()=>setSubtab(id)}
              style={{ padding:"7px 14px",background:"none",color:subtab===id?t.tabActive:t.textMuted,border:"none",borderBottom:`2px solid ${subtab===id?t.tabBorder:"transparent"}`,cursor:"pointer",fontSize:10,fontWeight:700 }}>
              {lbl}
            </button>
          ))}
        </div>
        {subtab==="charts"&&(
          <>
            <div style={{ display:"flex",gap:20,alignItems:"flex-start",flexWrap:"wrap",marginBottom:20 }}>
              <div style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:8 }}>
                <Donut slices={mainSlices} size={155} thickness={27} label={pct(last.TRS)} sublabel="OEE · current week" t={t}/>
                <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:"4px 12px" }}>
                  {[["#00e676","OEE net",pct(good)],["#ffd600","Quality loss",pct(lossQ)],["#ff9100","Perf. loss",pct(lossP)],["#ff1744","Avail. loss",pct(lossA)]].map(([c,l,v])=>(
                    <span key={l} style={{ display:"flex",alignItems:"center",gap:5,fontSize:9,color:t.textMuted }}>
                      <span style={{ width:9,height:9,borderRadius:2,background:c,flexShrink:0 }}/>
                      <span style={{ flex:1 }}>{l}</span>
                      <span style={{ fontWeight:700,color:c,fontFamily:"monospace" }}>{v}</span>
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ display:"flex",gap:14,flexWrap:"wrap",alignItems:"flex-start" }}>
                {[
                  {k:"A",v:last.A,avg:avgA,desc:"Availability",c1:"#4299e1",c2:"#ff1744",loss:`Downtime: ${pct(1-last.A)}`},
                  {k:"P",v:last.P,avg:avgP,desc:"Performance", c1:"#f6ad55",c2:"#ff9100",loss:`Gap: ${pct(1-last.P)}`},
                  {k:"Q",v:last.Q,avg:avgQ,desc:"Quality",     c1:"#68d391",c2:"#ffd600",loss:`Scrap: ${pct(1-last.Q)}`},
                ].map(({k,v,avg,desc,c1,c2,loss})=>(
                  <div key={k} style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:5,minWidth:96 }}>
                    <Donut slices={[{value:v,color:c1,title:desc},{value:1-v,color:c2,title:"Loss"}]} size={92} thickness={15} label={pct(v)} t={t}/>
                    <div style={{ textAlign:"center" }}>
                      <div style={{ fontSize:11,fontWeight:700,color:c1 }}>{desc}</div>
                      <div style={{ fontSize:9,color:t.textMuted }}>avg {pct(avg)}</div>
                      <div style={{ fontSize:9,color:c2,fontWeight:600 }}>{loss}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display:"flex",flexDirection:"column",gap:7,flex:1,minWidth:155 }}>
                <div style={{ fontSize:9,fontWeight:700,color:t.secLabel,letterSpacing:"0.12em",textTransform:"uppercase",marginBottom:2 }}>Current Week KPIs</div>
                {[
                  {desc:"OEE  (A×P×Q)", val:pct(last.TRS),col:trsC(last.TRS),big:true},
                  {desc:"Availability (A)",val:pct(last.A),col:"#4299e1"},
                  {desc:"Performance (P)", val:pct(last.P),col:"#f6ad55"},
                  {desc:"Quality (Q)",     val:pct(last.Q),col:"#68d391"},
                ].map(k=>(
                  <div key={k.desc} style={{ background:t.cardBg2,borderRadius:8,padding:"8px 12px",border:`1.5px solid ${k.col}44`,display:"flex",alignItems:"center",justifyContent:"space-between",gap:8 }}>
                    <div style={{ fontSize:10,color:t.textMuted,fontWeight:600 }}>{k.desc}</div>
                    <div style={{ fontSize:k.big?20:15,fontWeight:900,color:k.col,fontFamily:"monospace",flexShrink:0 }}>{k.val}</div>
                  </div>
                ))}
                <div style={{ borderTop:`1px solid ${t.cardBorder}`,marginTop:2,paddingTop:8 }}>
                  <div style={{ fontSize:9,fontWeight:700,color:t.secLabel,letterSpacing:"0.12em",textTransform:"uppercase",marginBottom:6 }}>Historical Averages</div>
                  {[
                    {desc:"OEE avg", val:pct(avgOEE),col:trsC(avgOEE)},
                    {desc:"A avg",   val:pct(avgA),  col:"#4299e1"},
                    {desc:"P avg",   val:pct(avgP),  col:"#f6ad55"},
                    {desc:"Q avg",   val:pct(avgQ),  col:"#68d391"},
                    {desc:"Max OEE", val:pct(Math.max(...history.map(h=>h.TRS))),col:"#00e676"},
                    {desc:"Min OEE", val:pct(Math.min(...history.map(h=>h.TRS))),col:"#ff1744"},
                  ].map(k=>(
                    <div key={k.desc} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
                      <span style={{ fontSize:10,color:t.textMuted }}>{k.desc}</span>
                      <span style={{ fontSize:12,fontWeight:700,color:k.col,fontFamily:"monospace" }}>{k.val}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <SLabel t={t}>Weekly OEE History</SLabel>
              <BarChart history={history} t={t}/>
            </div>
          </>
        )}
        {subtab==="edit"&&(
          <div style={{ display:"flex",flexDirection:"column",gap:8 }}>
            <div style={{ fontSize:10,color:t.textFaint,marginBottom:8 }}>Manually override A·P·Q values per week. Overrides take precedence over auto-calculated values.</div>
            {history.map((h,i)=>(
              <div key={h.date} style={{ background:t.cardBg2,borderRadius:8,padding:"10px 14px",border:`1px solid ${editIdx===i?"#4299e1":t.cardBorder}` }}>
                <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                  <div style={{ fontSize:11,fontWeight:700,color:t.textMuted,minWidth:64 }}>{h.date.slice(5)}</div>
                  <div style={{ flex:1,display:"flex",gap:10 }}>
                    {[["A",h.A,"#4299e1"],["P",h.P,"#f6ad55"],["Q",h.Q,"#68d391"]].map(([k,v,c])=>(
                      <span key={k} style={{ fontSize:10,color:c,fontWeight:700 }}>{k}: {pct(v)}</span>
                    ))}
                  </div>
                  <span style={{ fontSize:13,fontWeight:900,color:trsC(h.TRS),fontFamily:"monospace" }}>{pct(h.TRS)}</span>
                  <button onClick={()=>setEditIdx(editIdx===i?null:i)}
                    style={{ padding:"4px 10px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:5,cursor:"pointer",fontSize:10 }}>
                    {editIdx===i?"✓":"✏️"}
                  </button>
                </div>
                {editIdx===i&&(
                  <div style={{ marginTop:12,display:"flex",flexDirection:"column",gap:10 }}>
                    {[["A","#4299e1","Availability"],["P","#f6ad55","Performance"],["Q","#68d391","Quality"]].map(([k,c,desc])=>(
                      <div key={k} style={{ display:"flex",alignItems:"center",gap:12 }}>
                        <div style={{ fontSize:10,color:c,fontWeight:700,minWidth:100 }}>{desc}</div>
                        <input type="range" min={0} max={100} value={Math.round(h[k]*100)} onChange={e=>onUpdateWeek(i,k,Number(e.target.value)/100)} style={{ flex:1,accentColor:c,cursor:"pointer" }}/>
                        <span style={{ fontSize:12,fontWeight:700,color:c,fontFamily:"monospace",minWidth:40 }}>{pct(h[k])}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card t={t}>
        <SLabel t={t}>✏️ Edit Production Periods — start/stop / quality</SLabel>
        <EventEditor events={machine.events||[]} onUpdate={onUpdateEvents} t={t}/>
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAINTENANCE PLANNER
// ══════════════════════════════════════════════════════════════════════════════
function MaintPlanner({ machine, onUpdate, t }) {
  const [form, setForm] = useState({date:"",startTime:"08:00",durationMin:60,reason:"Preventive maintenance",type:"maint"});
  const [show, setShow] = useState(false);
  const add=()=>{
    if(!form.date)return;
    onUpdate({plannedMaint:[...(machine.plannedMaint||[]),{...form,id:uid(),durationMin:Number(form.durationMin)}]});
    setShow(false); setForm({date:"",startTime:"08:00",durationMin:60,reason:"Preventive maintenance",type:"maint"});
  };
  const del=id=>onUpdate({plannedMaint:(machine.plannedMaint||[]).filter(p=>p.id!==id)});
  const upcoming=(machine.plannedMaint||[]).filter(p=>p.date>=new Date().toISOString().slice(0,10)).sort((a,b)=>a.date.localeCompare(b.date));
  const past=(machine.plannedMaint||[]).filter(p=>p.date<new Date().toISOString().slice(0,10)).sort((a,b)=>b.date.localeCompare(a.date));
  const inp2={background:t.input,color:t.text,border:`1px solid ${t.inputBorder}`,borderRadius:6,padding:"8px 10px",fontSize:12,width:"100%",boxSizing:"border-box",fontFamily:"inherit",outline:"none"};
  return(
    <Card t={t}>
      <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14 }}>
        <SLabel t={t}>🗓️ Planned Downtime ({(machine.plannedMaint||[]).length})</SLabel>
        <button onClick={()=>setShow(s=>!s)} style={{ padding:"5px 14px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:10,fontWeight:700 }}>
          {show?"Cancel":"+ Schedule Downtime"}
        </button>
      </div>
      {show&&(
        <div style={{ background:t.cardBg2,borderRadius:8,padding:16,marginBottom:14,border:"1px solid #4299e144",display:"flex",flexDirection:"column",gap:12 }}>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12 }}>
            <div>
              <div style={{ fontSize:9,color:t.textFaint,marginBottom:5,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Date</div>
              <CalendarPicker value={form.date} onChange={d=>setForm(p=>({...p,date:d}))} t={t}/>
            </div>
            <div>
              <div style={{ fontSize:9,color:t.textFaint,marginBottom:5,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Start Time</div>
              <input type="time" value={form.startTime} onChange={e=>setForm(p=>({...p,startTime:e.target.value}))} style={inp2}/>
            </div>
            <div>
              <div style={{ fontSize:9,color:t.textFaint,marginBottom:5,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Duration (min)</div>
              <input type="number" min={1} value={form.durationMin} onChange={e=>setForm(p=>({...p,durationMin:e.target.value}))} style={inp2}/>
            </div>
            <div>
              <div style={{ fontSize:9,color:t.textFaint,marginBottom:5,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Type</div>
              <select value={form.type} onChange={e=>setForm(p=>({...p,type:e.target.value}))} style={inp2}>
                {[["maint","Preventive Maintenance"],["down","Corrective Stop"],["idle","Production Stop"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <div>
            <div style={{ fontSize:9,color:t.textFaint,marginBottom:5,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em" }}>Reason</div>
            <input value={form.reason} onChange={e=>setForm(p=>({...p,reason:e.target.value}))} style={inp2} placeholder="e.g. Annual overhaul…"/>
          </div>
          <button onClick={add} style={{ padding:"10px",background:"#ff9100",color:"#000",border:"none",borderRadius:7,cursor:"pointer",fontSize:12,fontWeight:900 }}>✅ Save Planned Downtime</button>
        </div>
      )}
      {upcoming.length>0&&(
        <div style={{ marginBottom:14 }}>
          <div style={{ fontSize:9,color:"#ff9100",fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",marginBottom:8 }}>UPCOMING</div>
          {upcoming.map(pm=><PMRow key={pm.id} pm={pm} onDel={()=>del(pm.id)} t={t}/>)}
        </div>
      )}
      {past.length>0&&(
        <div>
          <div style={{ fontSize:9,color:t.textFaint,fontWeight:700,letterSpacing:"0.12em",textTransform:"uppercase",marginBottom:8 }}>PAST</div>
          {past.map(pm=><PMRow key={pm.id} pm={pm} onDel={()=>del(pm.id)} t={t} past/>)}
        </div>
      )}
      {!(machine.plannedMaint||[]).length&&!show&&(
        <div style={{ textAlign:"center",padding:"20px 0",color:t.textFaint,fontSize:11 }}>No planned downtime</div>
      )}
    </Card>
  );
}
function PMRow({pm,onDel,t,past}){
  const col=EVENT_TYPES[pm.type]?.color||"#ff9100";
  return<div style={{ display:"flex",alignItems:"center",gap:12,padding:"10px 14px",background:t.cardBg2,borderRadius:8,marginBottom:6,border:`1px solid ${col}44`,opacity:past?0.55:1 }}>
    <div style={{ width:8,height:8,borderRadius:"50%",background:col,flexShrink:0 }}/>
    <div style={{ flex:1 }}>
      <div style={{ fontSize:11,fontWeight:700,color:t.text }}>{pm.reason}</div>
      <div style={{ fontSize:10,color:t.textMuted,marginTop:2 }}>{pm.date} at {pm.startTime} · {fmtDur(Number(pm.durationMin))} · {EVENT_TYPES[pm.type]?.label}</div>
    </div>
    <button onClick={onDel} style={{ padding:"4px 10px",background:"none",color:"#fc8181",border:"1px solid #ff174444",borderRadius:5,cursor:"pointer",fontSize:11 }}>×</button>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// MODULE PLACEHOLDERS (evol4)
// ══════════════════════════════════════════════════════════════════════════════
function AlertsModule({ t, allMachines }) {
  const downs=allMachines.filter(m=>m.status==="down"||m.status==="maint");
  return(
    <div style={{ display:"flex",flexDirection:"column",gap:14,maxWidth:720 }}>
      <Card t={t}>
        <SLabel t={t}>🔔 Active Alerts</SLabel>
        {downs.length===0
          ?<div style={{ textAlign:"center",padding:"30px 0",color:t.textFaint,fontSize:12 }}>✅ No active alerts — all machines running normally</div>
          :downs.map(m=>(
            <div key={m.id} style={{ display:"flex",alignItems:"center",gap:12,padding:"10px 14px",background:t.cardBg2,borderRadius:8,marginBottom:8,border:`1px solid ${STATUSES[m.status].color}44` }}>
              <div style={{ width:10,height:10,borderRadius:"50%",background:STATUSES[m.status].color,boxShadow:`0 0 8px ${STATUSES[m.status].color}` }}/>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:12,fontWeight:700,color:t.text }}>{m.name}</div>
                <div style={{ fontSize:10,color:t.textMuted }}>{STATUSES[m.status].label} · {m.notes?.slice(0,60)}</div>
              </div>
              <span style={{ fontSize:10,fontWeight:700,color:STATUSES[m.status].color,background:STATUSES[m.status].color+"18",padding:"3px 8px",borderRadius:4,border:`1px solid ${STATUSES[m.status].color}44` }}>{STATUSES[m.status].label}</span>
            </div>
          ))
        }
      </Card>
      <Card t={t}>
        <SLabel t={t}>🔮 Coming Soon</SLabel>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:10 }}>
          {["OEE threshold alerts","Preventive maintenance reminders","Anomaly detection (ML)","Email / SMS notifications","Escalation rules","Shift-based reporting"].map(f=>(
            <div key={f} style={{ background:t.cardBg2,borderRadius:7,padding:"10px 14px",border:`1px solid ${t.cardBorder}`,opacity:0.6 }}>
              <div style={{ fontSize:10,fontWeight:600,color:t.textMuted }}>⬜ {f}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ReportsModule({ t, data, onImport }) {
  const [exporting,    setExporting]    = useState(false);
  const [importState,  setImportState]  = useState("idle"); // idle | parsing | preview | error | success
  const [importData,   setImportData]   = useState(null);
  const [importError,  setImportError]  = useState("");
  const [importSummary,setImportSummary]= useState(null);
  const fileRef = useRef(null);

  const doExport = () => {
    setExporting(true);
    setTimeout(()=>{ downloadJSON(data); setExporting(false); }, 400);
  };

  const handleFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImportState("parsing");
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const raw = JSON.parse(ev.target.result);
        const result = importFromPayload(raw);
        if (!result.ok) { setImportState("error"); setImportError(result.error); return; }
        const imported = result.data;
        const allM = imported.sites.flatMap(s=>s.buildings.flatMap(b=>b.workshops.flatMap(w=>w.machines)));
        setImportSummary({
          sites:    imported.sites.length,
          machines: allM.length,
          events:   allM.reduce((s,m)=>s+(m.events||[]).length,0),
          exportedAt: raw.exportedAt || "unknown",
        });
        setImportData(imported);
        setImportState("preview");
      } catch(err) {
        setImportState("error");
        setImportError("Invalid JSON: " + err.message);
      }
    };
    reader.readAsText(file);
    // Reset file input so same file can be re-selected
    e.target.value = "";
  };

  const confirmImport = () => {
    onImport(importData);
    setImportState("success");
    setImportData(null);
    setTimeout(()=>setImportState("idle"), 3000);
  };

  const cancelImport = () => { setImportState("idle"); setImportData(null); setImportError(""); };

  const allM    = data.sites.flatMap(s=>s.buildings.flatMap(b=>b.workshops.flatMap(w=>w.machines)));
  const withOEE = allM.filter(m=>(m.events||[]).length>0);

  const inpStyle = { background:t.input, color:t.text, border:`1px solid ${t.inputBorder}`, borderRadius:6, padding:"8px 10px", fontSize:12, width:"100%", boxSizing:"border-box", fontFamily:"inherit", outline:"none" };

  return(
    <div style={{ display:"flex",flexDirection:"column",gap:14,maxWidth:740 }}>

      {/* ── EXPORT ── */}
      <Card t={t} borderColor="#4299e144">
        <SLabel t={t}>📤 Export Data</SLabel>
        <div style={{ display:"flex",alignItems:"flex-start",gap:20,flexWrap:"wrap" }}>
          <div style={{ flex:1,minWidth:200 }}>
            <div style={{ fontSize:12,color:t.text,fontWeight:600,marginBottom:6 }}>JSON Export — Machine Integration Format</div>
            <div style={{ fontSize:11,color:t.textMuted,lineHeight:1.7,marginBottom:12 }}>
              Full export of your asset tree, OEE history, events and planned maintenance.
              Designed for <strong style={{ color:t.text }}>PLC / SCADA / MES integration</strong> —
              each machine has a stable <code style={{ color:"#63b3ed",background:t.cardBg2,padding:"1px 5px",borderRadius:3 }}>machineId</code>.
            </div>
            <div style={{ display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:8,marginBottom:14 }}>
              {[["Sites",data.sites.length],["Machines",allM.length],["With OEE",withOEE.length],["Events",allM.reduce((s,m)=>s+(m.events||[]).length,0)]].map(([l,v])=>(
                <div key={l} style={{ background:t.cardBg2,borderRadius:6,padding:"7px 12px" }}>
                  <div style={{ fontSize:16,fontWeight:900,color:t.text,fontFamily:"monospace" }}>{v}</div>
                  <div style={{ fontSize:9,color:t.textFaint }}>{l}</div>
                </div>
              ))}
            </div>
            <button onClick={doExport} disabled={exporting}
              style={{ padding:"11px 24px",background:exporting?"#1a2d4a":"#4299e1",color:exporting?t.textMuted:"#fff",border:"none",borderRadius:8,cursor:exporting?"default":"pointer",fontSize:13,fontWeight:700,display:"flex",alignItems:"center",gap:8 }}>
              {exporting?"⏳ Preparing…":"⬇️ Download JSON"}
            </button>
          </div>
          <div style={{ background:t.cardBg2,borderRadius:8,padding:"12px 14px",fontSize:9,color:t.textFaint,fontFamily:"monospace",minWidth:190,maxWidth:260,lineHeight:1.7,border:`1px solid ${t.cardBorder}` }}>
            <div style={{ color:t.textMuted,fontWeight:700,marginBottom:6,fontSize:10 }}>Schema</div>
            {["{ exportedAt, schema,","  summary, sites[],","  machines: [{","    machineId,  ← FK","    name, type, status,","    oeeHistory: [{ … }],","    events: [{ … }],","    plannedMaintenance","  }]","}"].map((l,i)=><div key={i}>{l}</div>)}
          </div>
        </div>
      </Card>

      {/* ── IMPORT ── */}
      <Card t={t} borderColor={importState==="error"?"#ff174444":importState==="success"?"#00e67644":"#ff910044"}>
        <SLabel t={t}>📥 Import Data</SLabel>

        {importState==="idle"&&(
          <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
            <div style={{ fontSize:11,color:t.textMuted,lineHeight:1.7 }}>
              Import a previously exported JSON file to restore or update your asset data.
              <br/>Your current data will be <strong style={{ color:"#ff9100" }}>replaced after confirmation</strong>.
              Export a backup first if needed.
            </div>
            <div style={{ display:"flex",gap:12,flexWrap:"wrap",alignItems:"center" }}>
              <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleFile}
                style={{ display:"none" }}/>
              <button onClick={()=>fileRef.current?.click()}
                style={{ padding:"11px 24px",background:"#1a3020",color:"#00e676",border:"1px solid #00e67644",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:700,display:"flex",alignItems:"center",gap:8 }}>
                📂 Choose JSON file
              </button>
              <div style={{ fontSize:10,color:t.textFaint }}>Accepts: export JSON, internal backup</div>
            </div>
          </div>
        )}

        {importState==="parsing"&&(
          <div style={{ padding:"20px 0",textAlign:"center",color:t.textMuted,fontSize:12 }}>⏳ Parsing file…</div>
        )}

        {importState==="error"&&(
          <div style={{ display:"flex",flexDirection:"column",gap:12 }}>
            <div style={{ background:"#1a0a0a",border:"1px solid #ff174444",borderRadius:8,padding:"12px 16px" }}>
              <div style={{ fontSize:12,fontWeight:700,color:"#fc8181",marginBottom:4 }}>❌ Import failed</div>
              <div style={{ fontSize:11,color:"#fc8181aa",fontFamily:"monospace" }}>{importError}</div>
            </div>
            <button onClick={cancelImport} style={{ padding:"8px 20px",background:t.cardBg2,color:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:700,alignSelf:"flex-start" }}>← Try again</button>
          </div>
        )}

        {importState==="preview"&&importSummary&&(
          <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
            <div style={{ background:"#0a1a0a",border:"1px solid #00e67644",borderRadius:8,padding:"14px 16px" }}>
              <div style={{ fontSize:11,fontWeight:700,color:"#00e676",marginBottom:10 }}>✅ File validated — ready to import</div>
              <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(120px,1fr))",gap:8,marginBottom:10 }}>
                {[["Sites",importSummary.sites],["Machines",importSummary.machines],["Events",importSummary.events]].map(([l,v])=>(
                  <div key={l} style={{ background:t.cardBg2,borderRadius:6,padding:"7px 12px" }}>
                    <div style={{ fontSize:16,fontWeight:900,color:"#00e676",fontFamily:"monospace" }}>{v}</div>
                    <div style={{ fontSize:9,color:t.textFaint }}>{l}</div>
                  </div>
                ))}
              </div>
              {importSummary.exportedAt!=="unknown"&&(
                <div style={{ fontSize:10,color:t.textFaint }}>Exported at: {new Date(importSummary.exportedAt).toLocaleString()}</div>
              )}
            </div>
            <div style={{ background:"#1a0d00",border:"1px solid #ff910044",borderRadius:8,padding:"10px 14px",fontSize:11,color:"#ff9100" }}>
              ⚠️ This will <strong>replace all current data</strong>. Export a backup first if needed.
            </div>
            <div style={{ display:"flex",gap:10 }}>
              <button onClick={confirmImport}
                style={{ flex:1,padding:"10px",background:"#00e676",color:"#000",border:"none",borderRadius:7,cursor:"pointer",fontSize:12,fontWeight:900 }}>
                ✅ Confirm Import
              </button>
              <button onClick={cancelImport}
                style={{ flex:1,padding:"10px",background:t.cardBg2,color:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:7,cursor:"pointer",fontSize:12 }}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {importState==="success"&&(
          <div style={{ padding:"20px 0",textAlign:"center" }}>
            <div style={{ fontSize:28,marginBottom:8 }}>✅</div>
            <div style={{ fontSize:13,fontWeight:700,color:"#00e676" }}>Data imported successfully!</div>
            <div style={{ fontSize:10,color:t.textFaint,marginTop:4 }}>Tree and OEE data have been updated.</div>
          </div>
        )}
      </Card>

      {/* ── ROADMAP ── */}
      <Card t={t}>
        <SLabel t={t}>🔮 Upcoming Reports</SLabel>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:10 }}>
          {["Weekly OEE PDF report","Site comparison dashboard","Machine ranking by OEE","Downtime Pareto chart","MTBF / MTTR analysis","Shift-based performance","Maintenance cost tracking","Energy consumption KPIs"].map(f=>(
            <div key={f} style={{ background:t.cardBg2,borderRadius:7,padding:"10px 14px",border:`1px solid ${t.cardBorder}`,opacity:0.6 }}>
              <div style={{ fontSize:10,fontWeight:600,color:t.textMuted }}>⬜ {f}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function SettingsModule({ t, theme, setTheme, data, setData }) {
  return(
    <div style={{ display:"flex",flexDirection:"column",gap:14,maxWidth:520 }}>
      <Card t={t}>
        <SLabel t={t}>🎨 Appearance</SLabel>
        <div style={{ display:"flex",gap:10 }}>
          {["dark","light"].map(th=>(
            <button key={th} onClick={()=>setTheme(th)}
              style={{ flex:1,padding:"12px",borderRadius:8,cursor:"pointer",border:`2px solid ${theme===th?"#4299e1":t.cardBorder}`,background:theme===th?"#4299e122":t.cardBg2,color:theme===th?"#63b3ed":t.textMuted,fontSize:14,fontWeight:700 }}>
              {th==="dark"?"🌙 Dark":"☀️ Light"}
            </button>
          ))}
        </div>
      </Card>
      <Card t={t}>
        <SLabel t={t}>🗄️ Data Management</SLabel>
        <div style={{ display:"flex",flexDirection:"column",gap:10 }}>
          <div style={{ fontSize:11,color:t.textMuted }}>All data is stored locally in your browser (localStorage key: <code style={{ color:"#63b3ed" }}>{SK}</code>).</div>
          <button onClick={()=>{ if(window.__resetConfirmed){localStorage.removeItem(SK);window.location.reload();}else{window.__resetConfirmed=true;setTimeout(()=>window.__resetConfirmed=false,3000);}}}
            style={{ padding:"10px",background:"#1a0a0a",color:"#fc8181",border:"1px solid #ff174444",borderRadius:7,cursor:"pointer",fontSize:11,fontWeight:700 }}>
            ⚠️ Reset to Demo Data (click twice to confirm)
          </button>
        </div>
      </Card>
      <Card t={t}>
        <SLabel t={t}>🔌 Integration Roadmap</SLabel>
        <div style={{ display:"flex",flexDirection:"column",gap:6 }}>
          {[
            {label:"REST API connector (POST events from PLC)",done:false},
            {label:"WebSocket live status feed",done:false},
            {label:"OPC-UA adapter",done:false},
            {label:"MQTT broker support",done:false},
            {label:"CSV import for historical data",done:false},
            {label:"JSON export (available now)",done:true},
          ].map(({label,done})=>(
            <div key={label} style={{ display:"flex",alignItems:"center",gap:10,padding:"8px 12px",background:t.cardBg2,borderRadius:6,border:`1px solid ${done?"#00e67644":t.cardBorder}` }}>
              <span style={{ fontSize:12 }}>{done?"✅":"⬜"}</span>
              <span style={{ fontSize:11,color:done?t.text:t.textMuted,fontWeight:done?600:400 }}>{label}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SHARED MICRO COMPONENTS
// ══════════════════════════════════════════════════════════════════════════════
function Card({children,t,borderColor}){
  return<div style={{ background:t.card,border:`1px solid ${borderColor||t.cardBorder}`,borderRadius:10,padding:"16px 20px" }}>{children}</div>;
}
function SLabel({children,t}){
  return<div style={{ fontSize:9,fontWeight:700,color:t.secLabel,letterSpacing:"0.18em",marginBottom:10,textTransform:"uppercase" }}>{children}</div>;
}
function StatusDot({status,size=8}){
  const s=STATUSES[status]||STATUSES.idle;
  return<span style={{ display:"inline-block",width:size,height:size,borderRadius:"50%",background:s.color,flexShrink:0,boxShadow:status==="running"?`0 0 5px ${s.color}88`:"none" }} title={s.label}/>;
}
function TagChip({label,onRemove,t}){
  return<span style={{ display:"inline-flex",alignItems:"center",gap:4,background:t.cardBg2,border:`1px solid ${t.cardBorder}`,color:"#63b3ed",fontSize:9,borderRadius:4,padding:"2px 8px",fontWeight:700 }}>
    {label}{onRemove&&<span onClick={onRemove} style={{ cursor:"pointer",color:t.textFaint,fontWeight:900,fontSize:10 }}>×</span>}
  </span>;
}
function FLabel({label,children,t}){
  return<div style={{ display:"flex",flexDirection:"column",gap:4 }}>
    <label style={{ fontSize:9,fontWeight:700,color:t.textMuted,letterSpacing:"0.12em",textTransform:"uppercase" }}>{label}</label>
    {children}
  </div>;
}
function TreeNode({label,icon,level,isSelected,isExpanded,hasChildren,badge,onClick,onToggle,children,t}){
  return<div>
    <div onClick={onClick}
      onMouseEnter={e=>{if(!isSelected)e.currentTarget.style.background=t.treeHover;}}
      onMouseLeave={e=>{if(!isSelected)e.currentTarget.style.background="transparent";}}
      style={{ display:"flex",alignItems:"center",padding:`6px 10px 6px ${10+level*16}px`,cursor:"pointer",userSelect:"none",background:isSelected?t.treeSel:"transparent",borderLeft:`2px solid ${isSelected?t.treeSelBorder:"transparent"}` }}>
      {hasChildren
        ?<span onClick={e=>{e.stopPropagation();onToggle();}} style={{ fontSize:10,color:t.textMuted,marginRight:4,width:12,textAlign:"center",flexShrink:0,display:"inline-block",transition:"transform .15s",transform:isExpanded?"rotate(90deg)":"none" }}>▶</span>
        :<span style={{ width:16,flexShrink:0 }}/>}
      <span style={{ fontSize:12,marginRight:6,flexShrink:0 }}>{icon}</span>
      <span style={{ fontSize:11,fontWeight:isSelected?700:500,color:isSelected?t.text:t.textMuted,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{label}</span>
      {badge&&<span style={{ fontSize:10,color:badge.color,fontWeight:700,marginLeft:4,flexShrink:0 }}>{badge.text}</span>}
    </div>
    {isExpanded&&children}
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN APP
// ══════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [data,    setData]   = useState(()=>{ try{const s=localStorage.getItem(SK);if(s)return JSON.parse(s);}catch{}return DEMO; });
  const [exp,     setExp]    = useState({S1:true,B1:true,W1:true});
  const [sel,     setSel]    = useState(null);
  const [tagInput,setTI]     = useState("");
  const [machTab, setMTab]   = useState("oee");
  const [confirm, setConf]   = useState(null);
  const [theme,   setTheme]  = useState("dark");
  const [navMod,  setNavMod] = useState("assets");  // evol4
  const [sideOpen,setSideOpen]= useState(true);     // evol5 responsive
  const winW = useWindowWidth();
  const isMobile = winW < 768;
  const isSmall  = winW < 600;
  const isTiny   = winW < 480;

  useEffect(()=>{ localStorage.setItem(SK,JSON.stringify(data)); },[data]);
  // evol5 — close sidebar on small screens by default
  useEffect(()=>{
    const check=()=>{ if(isMobile)setSideOpen(false); else setSideOpen(true); };
    check(); window.addEventListener("resize",check); return()=>window.removeEventListener("resize",check);
  },[]);

  const t=THEME[theme];
  const inp={background:t.input,color:t.text,border:`1px solid ${t.inputBorder}`,borderRadius:6,padding:"8px 10px",fontSize:12,width:"100%",boxSizing:"border-box",fontFamily:"inherit",outline:"none"};

  const allM=data.sites.flatMap(s=>s.buildings.flatMap(b=>b.workshops.flatMap(w=>w.machines)));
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
  const updNode=(type,id,patch)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      const walk=sites=>{for(const s of sites){if(type==="site"&&s.id===id){Object.assign(s,patch);return;}for(const b of s.buildings){if(type==="building"&&b.id===id){Object.assign(b,patch);return;}for(const w of b.workshops){if(type==="workshop"&&w.id===id){Object.assign(w,patch);return;}for(const m of w.machines)if(type==="machine"&&m.id===id){Object.assign(m,patch);return;}}}}};
      walk(next.sites);return next;
    });
  };
  const addNode=(pType,pId,cType)=>{
    const id=uid();
    const blank=cType==="building"?{id,name:"New Building",workshops:[]}:cType==="workshop"?{id,name:"New Workshop",machines:[]}:cType==="machine"?{id,name:"New Machine",type:"Other",function:"Other",status:"idle",serialNumber:"",manufacturer:"",yearInstalled:"",cadenceRef:0,notes:"",tags:[],events:genEvents(Math.random()*100),plannedMaint:[],weekOverrides:{}}:{id,name:"New Site",buildings:[]};
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      if(cType==="site"){next.sites.push(blank);return next;}
      const walk=sites=>{for(const s of sites){if(cType==="building"&&s.id===pId){s.buildings.push(blank);return;}for(const b of s.buildings){if(cType==="workshop"&&b.id===pId){b.workshops.push(blank);return;}for(const w of b.workshops)if(cType==="machine"&&w.id===pId){w.machines.push(blank);return;}}}};
      walk(next.sites);return next;
    });
    setExp(p=>({...p,[pId]:true})); setSel({type:cType,id});
  };
  const doDelete=(type,id)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      if(type==="site"){next.sites=next.sites.filter(s=>s.id!==id);return next;}
      const walk=sites=>{for(const s of sites){if(type==="building")s.buildings=s.buildings.filter(b=>b.id!==id);for(const b of s.buildings){if(type==="workshop")b.workshops=b.workshops.filter(w=>w.id!==id);for(const w of b.workshops)if(type==="machine")w.machines=w.machines.filter(m=>m.id!==id);}};};
      walk(next.sites);return next;
    });
    setSel(null);setConf(null);
  };
  const updWeek=(machineId,weekIdx,key,val)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      const walk=sites=>{for(const s of sites)for(const b of s.buildings)for(const w of b.workshops)for(const m of w.machines){
        if(m.id!==machineId)return;
        if(!m.weekOverrides)m.weekOverrides={};
        const hist=calcWeeklyTRS(m.events,m.plannedMaint,m.weekOverrides);
        const wk=hist[weekIdx]?.date;if(!wk)return;
        if(!m.weekOverrides[wk])m.weekOverrides[wk]={};
        m.weekOverrides[wk][key]=val;
      }};
      walk(next.sites);return next;
    });
  };
  const updEvents=(machineId,evts)=>{
    setData(prev=>{
      const next=JSON.parse(JSON.stringify(prev));
      const walk=sites=>{for(const s of sites)for(const b of s.buildings)for(const w of b.workshops)for(const m of w.machines){if(m.id===machineId){m.events=evts;return;}}};
      walk(next.sites);return next;
    });
  };

  const selNode=sel?findNode(sel.id,sel.type):null;
  const upd=patch=>{if(sel)updNode(sel.type,sel.id,patch);};
  const addTag=v=>{if(!v.trim())return;upd({tags:[...(selNode?.tags||[]),v.trim()]});setTI("");};
  const remTag=i=>{const tg=[...(selNode?.tags||[])];tg.splice(i,1);upd({tags:tg});};
  const getH=m=>calcWeeklyTRS(m.events,m.plannedMaint,m.weekOverrides);
  const icons={site:"🌐",building:"🏢",workshop:"⚙️"};
  const childTypes={site:"building",building:"workshop",workshop:"machine"};
  const statusPills=Object.entries(STATUSES).map(([id,s])=>({id,...s,count:allM.filter(m=>m.status===id).length}));
  const downsCount=allM.filter(m=>m.status==="down"||m.status==="maint").length;

  // Update alerts badge
  NAV_MODULES.find(m=>m.id==="alerts").badge=downsCount>0?String(downsCount):null;

  return(
    <div style={{ display:"flex",flexDirection:"column",height:"100vh",background:t.app,color:t.text,fontFamily:"'JetBrains Mono','Courier New',monospace",overflow:"hidden",transition:"background 0.2s" }}>

      {/* ══ TOP HEADER (evol5: responsive) ══ */}
      <div style={{ background:t.header,borderBottom:`1px solid ${t.headerBorder}`,padding:"0 16px",height:50,display:"flex",alignItems:"center",gap:10,flexShrink:0,zIndex:10 }}>
        {/* Hamburger for mobile */}
        <button onClick={()=>setSideOpen(o=>!o)} style={{ background:"none",border:"none",color:t.textMuted,cursor:"pointer",fontSize:18,padding:"4px",display:"flex",alignItems:"center" }} title="Toggle sidebar">
          ☰
        </button>
        <div style={{ background:"linear-gradient(135deg,#667eea,#4299e1)",borderRadius:7,width:28,height:28,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,flexShrink:0 }}>🏭</div>
        <div style={{ display:"none",...(!isTiny?{display:"block"}:{}) }}>
          <div style={{ fontSize:12,fontWeight:700,color:t.text,lineHeight:1.2 }}>MachineIQ</div>
          <div style={{ fontSize:7,color:t.textFaint,letterSpacing:"0.12em" }}>PRODUCTION INTELLIGENCE · Hautiere Inc.</div>
        </div>

        {/* ══ NAV MODULES (evol4) ══ */}
        <nav style={{ display:"flex",gap:2,marginLeft:16,flex:1,overflowX:"auto" }}>
          {NAV_MODULES.map(mod=>(
            <button key={mod.id} onClick={()=>setNavMod(mod.id)}
              style={{ position:"relative",padding:"6px 12px",background:navMod===mod.id?t.cardBg2:"none",color:navMod===mod.id?t.tabActive:t.textMuted,border:"none",borderBottom:`2px solid ${navMod===mod.id?t.tabBorder:"transparent"}`,cursor:"pointer",fontSize:10,fontWeight:navMod===mod.id?700:500,whiteSpace:"nowrap",display:"flex",alignItems:"center",gap:5,transition:"color 0.15s" }}>
              <span>{mod.icon}</span>
              <span style={{ display:isSmall?"none":"inline" }}>{mod.label}</span>
              {mod.badge&&<span style={{ position:"absolute",top:2,right:2,background:"#ff1744",color:"#fff",borderRadius:8,fontSize:8,padding:"1px 4px",fontWeight:700,lineHeight:1.4 }}>{mod.badge}</span>}
            </button>
          ))}
        </nav>

        {/* Right controls */}
        <div style={{ display:"flex",gap:8,alignItems:"center",marginLeft:"auto",flexShrink:0 }}>
          <div style={{ display:"flex",gap:4,flexWrap:"wrap" }}>
            {statusPills.filter(s=>s.count>0).map(s=>(
              <span key={s.id} style={{ fontSize:8,fontWeight:700,color:s.color,background:s.color+"18",border:`1px solid ${s.color}44`,borderRadius:4,padding:"2px 6px",whiteSpace:"nowrap" }}>{s.count} {s.label}</span>
            ))}
          </div>
          <button onClick={()=>setTheme(th=>th==="dark"?"light":"dark")}
            style={{ padding:"5px 10px",background:t.card,color:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:6,cursor:"pointer",fontSize:13,display:"flex",alignItems:"center",gap:5 }}>
            {theme==="dark"?"☀️":"🌙"}<span style={{ fontSize:9,fontWeight:700,display:isSmall?"none":"inline" }}>{theme==="dark"?"Light":"Dark"}</span>
          </button>
        </div>
      </div>

      {/* ══ BODY ══ */}
      <div style={{ display:"flex",flex:1,overflow:"hidden",position:"relative" }}>

        {/* ══ SIDEBAR (only in assets module) ══ */}
        {navMod==="assets"&&(
          <>
            {/* Mobile overlay */}
            {!sideOpen&&isMobile&&null}
            {sideOpen&&isMobile&&(
              <div onClick={()=>setSideOpen(false)} style={{ position:"absolute",inset:0,background:"#00000066",zIndex:40 }}/>
            )}
            <div style={{ width:sideOpen?292:0,minWidth:sideOpen?292:0,background:t.sidebar,borderRight:`1px solid ${t.sidebarBorder}`,display:"flex",flexDirection:"column",overflow:"hidden",flexShrink:0,transition:"width 0.2s,min-width 0.2s",position:isMobile?"absolute":"relative",zIndex:isMobile?50:1,height:"100%",top:0,left:0 }}>
              <div style={{ padding:"10px 14px 8px",borderBottom:`1px solid ${t.headerBorder}`,display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0 }}>
                <span style={{ fontSize:9,fontWeight:700,color:t.secLabel,letterSpacing:"0.18em",textTransform:"uppercase" }}>Asset Tree</span>
                <div style={{ display:"flex",gap:8,alignItems:"center" }}>
                  <span style={{ fontSize:10,color:t.textMuted,fontWeight:600 }}>{allM.length} machines</span>
                  <button onClick={()=>addNode(null,null,"site")} style={{ padding:"3px 8px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:4,cursor:"pointer",fontSize:9,fontWeight:700 }}>+</button>
                </div>
              </div>
              <div style={{ flex:1,overflowY:"auto",padding:"6px 0" }}>
                {data.sites.map(site=>{
                  const sc=countM(site);
                  return<TreeNode key={site.id} label={site.name} icon="🌐" level={0} isSelected={sel?.id===site.id} isExpanded={!!exp[site.id]} hasChildren={site.buildings.length>0}
                    badge={sc.down>0?{text:`⚠ ${sc.down}`,color:"#ff9100"}:sc.running>0?{text:`${sc.running}▶`,color:"#00e676"}:null}
                    onClick={()=>setSel({type:"site",id:site.id})} onToggle={()=>setExp(p=>({...p,[site.id]:!p[site.id]}))} t={t}>
                    {site.buildings.map(b=>{
                      const bc=countM(b);
                      return<TreeNode key={b.id} label={b.name} icon="🏢" level={1} isSelected={sel?.id===b.id} isExpanded={!!exp[b.id]} hasChildren={b.workshops.length>0}
                        badge={bc.down>0?{text:`⚠ ${bc.down}`,color:"#ff9100"}:null}
                        onClick={()=>setSel({type:"building",id:b.id})} onToggle={()=>setExp(p=>({...p,[b.id]:!p[b.id]}))} t={t}>
                        {b.workshops.map(w=>{
                          const wc=countM(w);
                          return<TreeNode key={w.id} label={w.name} icon="⚙️" level={2} isSelected={sel?.id===w.id} isExpanded={!!exp[w.id]} hasChildren={w.machines.length>0}
                            badge={wc.down>0?{text:"⚠",color:"#ff1744"}:null}
                            onClick={()=>setSel({type:"workshop",id:w.id})} onToggle={()=>setExp(p=>({...p,[w.id]:!p[w.id]}))} t={t}>
                            {w.machines.map(m=>{
                              const hist=getH(m); const lt=hist.length?hist[hist.length-1].TRS:null;
                              return<TreeNode key={m.id} label={m.name} icon={<StatusDot status={m.status}/>} level={3} isSelected={sel?.id===m.id} isExpanded={false} hasChildren={false}
                                badge={lt!=null?{text:pct(lt),color:trsC(lt)}:null}
                                onClick={()=>{setSel({type:"machine",id:m.id});setMTab("oee");if(isMobile)setSideOpen(false);}} onToggle={()=>{}} t={t}/>;
                            })}
                          </TreeNode>;
                        })}
                      </TreeNode>;
                    })}
                  </TreeNode>;
                })}
              </div>
            </div>
          </>
        )}

        {/* ══ MAIN CONTENT ══ */}
        <div style={{ flex:1,overflowY:"auto",padding:"20px 24px",background:t.app,minWidth:0 }}>

          {/* Non-asset modules */}
          {navMod==="alerts"&&<AlertsModule t={t} allMachines={allM}/>}
          {navMod==="reports"&&<ReportsModule t={t} data={data} onImport={d=>{ setData(d); setSel(null); setNavMod("assets"); }}/>}
          {navMod==="settings"&&<SettingsModule t={t} theme={theme} setTheme={setTheme} data={data} setData={setData}/>}
          {navMod==="oee"&&(
            <div style={{ maxWidth:900 }}>
              <SLabel t={t}>📊 OEE Overview — All Machines</SLabel>
              <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:10 }}>
                {allM.map(m=>{
                  const hist=getH(m); const lt=hist.length?hist[hist.length-1].TRS:null; const st=STATUSES[m.status];
                  return<div key={m.id} onClick={()=>{setSel({type:"machine",id:m.id});setNavMod("assets");setMTab("oee");}}
                    style={{ background:t.card,borderRadius:10,padding:"12px 14px",border:`1px solid ${lt?trsC(lt)+"44":t.cardBorder}`,cursor:"pointer" }}
                    onMouseEnter={e=>e.currentTarget.style.borderColor=lt?trsC(lt):"#4299e1"}
                    onMouseLeave={e=>e.currentTarget.style.borderColor=lt?trsC(lt)+"44":t.cardBorder}>
                    <div style={{ display:"flex",alignItems:"center",gap:8,marginBottom:8 }}>
                      <StatusDot status={m.status} size={9}/>
                      <div style={{ fontSize:10,fontWeight:700,color:t.text,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{m.name}</div>
                    </div>
                    {lt!=null
                      ?<>
                        <div style={{ fontSize:22,fontWeight:900,color:trsC(lt),fontFamily:"monospace",lineHeight:1 }}>{pct(lt)}</div>
                        <div style={{ fontSize:8,color:t.textFaint,marginTop:2 }}>OEE · current week</div>
                        <div style={{ display:"flex",gap:6,marginTop:6 }}>
                          {(()=>{const last=hist[hist.length-1];return[["A",last.A,"#4299e1"],["P",last.P,"#f6ad55"],["Q",last.Q,"#68d391"]].map(([k,v,c])=>(
                            <span key={k} style={{ fontSize:8,color:c,fontWeight:700 }}>{k}:{pct(v)}</span>
                          ))})()}
                        </div>
                      </>
                      :<div style={{ fontSize:10,color:t.textFaint }}>No OEE data</div>
                    }
                  </div>;
                })}
              </div>
            </div>
          )}

          {/* Asset module content */}
          {navMod==="assets"&&(
            <>
              {!sel&&(
                <div style={{ display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:"100%",gap:14,opacity:0.4 }}>
                  <div style={{ fontSize:52 }}>🏭</div>
                  <div style={{ fontSize:13,color:t.textMuted }}>Select a node in the asset tree</div>
                  <div style={{ fontSize:10,color:t.textFaint }}>3 sites · 12 machines with OEE history</div>
                </div>
              )}
              {sel&&selNode&&(()=>{
                const levels=["Site","Building","Workshop","Machine"].slice(0,["site","building","workshop","machine"].indexOf(sel.type)+1);
                return<div style={{ maxWidth:920 }}>
                  {/* Breadcrumb */}
                  <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:16,flexWrap:"wrap" }}>
                    {levels.map((l,i)=><span key={i} style={{ display:"flex",alignItems:"center",gap:6 }}>
                      {i>0&&<span style={{ color:t.cardBorder }}>›</span>}
                      <span style={{ fontSize:9,color:i===levels.length-1?t.tabActive:t.textFaint,fontWeight:700,letterSpacing:"0.1em",textTransform:"uppercase" }}>{l}</span>
                    </span>)}
                  </div>

                  {/* SITE / BUILDING / WORKSHOP */}
                  {sel.type!=="machine"&&(()=>{
                    const ct=childTypes[sel.type];
                    const clabel={site:"Building",building:"Workshop",workshop:"Machine"}[sel.type];
                    const cnts=countM(selNode);
                    const children=sel.type==="site"?selNode.buildings:sel.type==="building"?selNode.workshops:selNode.machines;
                    const inpS={background:t.input,color:t.text,border:`1px solid ${t.inputBorder}`,borderRadius:6,padding:"8px 10px",fontSize:12,width:"100%",boxSizing:"border-box",fontFamily:"inherit",outline:"none"};
                    return<div style={{ display:"flex",flexDirection:"column",gap:14 }}>
                      {/* ─── IDENTITY CARD ─── */}
                      <Card t={t}>
                        <div style={{ display:"flex",alignItems:"flex-start",gap:14,flexWrap:"wrap" }}>
                          <div style={{ width:46,height:46,borderRadius:10,background:t.cardBg2,border:`1px solid ${t.cardBorder}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,flexShrink:0 }}>
                            {icons[sel.type]||"⚙️"}
                          </div>
                          <div style={{ flex:1,minWidth:200 }}>
                            {/* Editable name — large */}
                            <input
                              value={selNode.name}
                              onChange={e=>upd({name:e.target.value})}
                              style={{ background:"none",border:"none",borderBottom:`1px solid ${t.inputBorder}`,color:t.text,fontSize:17,fontWeight:700,width:"100%",outline:"none",fontFamily:"inherit",padding:"0 0 4px 0",marginBottom:8 }}
                            />
                            {/* Description */}
                            <textarea
                              value={selNode.description||""}
                              onChange={e=>upd({description:e.target.value})}
                              placeholder="Description (location, purpose, notes…)"
                              rows={2}
                              style={{...inpS,resize:"vertical",lineHeight:1.6,fontSize:11,color:t.textMuted,marginBottom:10}}
                            />
                            {/* Stats row */}
                            <div style={{ display:"flex",gap:16,flexWrap:"wrap" }}>
                              {[
                                {v:cnts.total,  l:"Machines",  c:t.textMuted},
                                {v:cnts.running,l:"Running",   c:"#00e676"},
                                {v:cnts.down,   l:"Anomalies", c:cnts.down>0?"#ff9100":t.textFaint},
                              ].map(k=>(
                                <div key={k.l} style={{ display:"flex",flexDirection:"column" }}>
                                  <span style={{ fontSize:16,fontWeight:900,color:k.c,fontFamily:"monospace",lineHeight:1 }}>{k.v}</span>
                                  <span style={{ fontSize:9,color:t.textFaint,marginTop:2 }}>{k.l}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                          <button onClick={()=>setConf({type:sel.type,id:sel.id})} style={{ padding:"6px 12px",background:"#1a0a0a",color:"#fc8181",border:"1px solid #ff174433",borderRadius:6,cursor:"pointer",fontSize:10,flexShrink:0 }}>🗑️</button>
                        </div>
                      </Card>
                      {/* ─── EXTRA FIELDS (workshop only — OEE thresholds & location) ─── */}
                      {sel.type==="workshop"&&(
                        <Card t={t}>
                          <SLabel t={t}>⚙️ Workshop Settings</SLabel>
                          <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:12 }}>
                            <FLabel label="Location / Hall" t={t}>
                              <input value={selNode.location||""} onChange={e=>upd({location:e.target.value})} placeholder="e.g. Hall 3, Floor 2" style={inpS}/>
                            </FLabel>
                            <FLabel label="Responsible" t={t}>
                              <input value={selNode.responsible||""} onChange={e=>upd({responsible:e.target.value})} placeholder="e.g. J. Smith" style={inpS}/>
                            </FLabel>
                          </div>
                          <div style={{ marginTop:14 }}>
                            <div style={{ fontSize:9,fontWeight:700,color:t.secLabel,letterSpacing:"0.14em",textTransform:"uppercase",marginBottom:10 }}>OEE Thresholds for this workshop</div>
                            <div style={{ display:"flex",gap:12,flexWrap:"wrap",alignItems:"flex-start" }}>
                              {[
                                {key:"good", label:"Good ≥", color:"#00e676", default:0.85, hint:"Green zone"},
                                {key:"warn", label:"Warning ≥", color:"#ff9100", default:0.65, hint:"Orange zone — below = red"},
                              ].map(th=>{
                                const cur=(selNode.oeeThreshold||{})[th.key]??th.default;
                                return(
                                  <div key={th.key} style={{ flex:1,minWidth:160,background:t.cardBg2,borderRadius:8,padding:"12px 14px",border:`1px solid ${th.color}44` }}>
                                    <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
                                      <span style={{ fontSize:10,fontWeight:700,color:th.color }}>{th.label}</span>
                                      <span style={{ fontSize:16,fontWeight:900,color:th.color,fontFamily:"monospace" }}>{Math.round(cur*100)}%</span>
                                    </div>
                                    <input type="range" min={1} max={100} value={Math.round(cur*100)}
                                      onChange={e=>upd({oeeThreshold:{...(selNode.oeeThreshold||{good:0.85,warn:0.65}),[th.key]:Number(e.target.value)/100}})}
                                      style={{ width:"100%",accentColor:th.color,cursor:"pointer" }}/>
                                    <div style={{ fontSize:9,color:t.textFaint,marginTop:4 }}>{th.hint}</div>
                                  </div>
                                );
                              })}
                              <div style={{ flex:1,minWidth:160,background:t.cardBg2,borderRadius:8,padding:"12px 14px",border:`1px solid #ff174444` }}>
                                <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
                                  <span style={{ fontSize:10,fontWeight:700,color:"#ff1744" }}>Critical below</span>
                                  <span style={{ fontSize:16,fontWeight:900,color:"#ff1744",fontFamily:"monospace" }}>{Math.round(((selNode.oeeThreshold||{}).warn??0.65)*100)}%</span>
                                </div>
                                <div style={{ display:"flex",gap:4,marginTop:8 }}>
                                  {[["#00e676","Good"],[`#ff9100`,"Warning"],["#ff1744","Critical"]].map(([c,l])=>(
                                    <div key={l} style={{ flex:1,background:c+"22",border:`1px solid ${c}44`,borderRadius:5,padding:"4px 6px",textAlign:"center" }}>
                                      <span style={{ fontSize:8,color:c,fontWeight:700 }}>{l}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        </Card>
                      )}
                      {/* ─── SITE extra fields ─── */}
                      {sel.type==="site"&&(
                        <Card t={t}>
                          <SLabel t={t}>📍 Site Details</SLabel>
                          <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:12 }}>
                            <FLabel label="Address / City" t={t}>
                              <input value={selNode.address||""} onChange={e=>upd({address:e.target.value})} placeholder="e.g. Lyon, France" style={inpS}/>
                            </FLabel>
                            <FLabel label="Site Manager" t={t}>
                              <input value={selNode.manager||""} onChange={e=>upd({manager:e.target.value})} placeholder="e.g. M. Dupont" style={inpS}/>
                            </FLabel>
                            <FLabel label="Country" t={t}>
                              <input value={selNode.country||""} onChange={e=>upd({country:e.target.value})} placeholder="e.g. France" style={inpS}/>
                            </FLabel>
                            <FLabel label="Timezone" t={t}>
                              <input value={selNode.timezone||""} onChange={e=>upd({timezone:e.target.value})} placeholder="e.g. Europe/Paris" style={inpS}/>
                            </FLabel>
                          </div>
                        </Card>
                      )}
                      {/* ─── BUILDING extra fields ─── */}
                      {sel.type==="building"&&(
                        <Card t={t}>
                          <SLabel t={t}>🏢 Building Details</SLabel>
                          <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:12 }}>
                            <FLabel label="Floor count" t={t}>
                              <input type="number" min={1} value={selNode.floors||1} onChange={e=>upd({floors:Number(e.target.value)})} style={inpS}/>
                            </FLabel>
                            <FLabel label="Surface (m²)" t={t}>
                              <input type="number" min={0} value={selNode.surface||""} onChange={e=>upd({surface:Number(e.target.value)})} placeholder="0" style={inpS}/>
                            </FLabel>
                            <FLabel label="Building Manager" t={t}>
                              <input value={selNode.manager||""} onChange={e=>upd({manager:e.target.value})} placeholder="e.g. A. Martin" style={inpS}/>
                            </FLabel>
                          </div>
                        </Card>
                      )}
                      <Card t={t}>
                        <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12 }}>
                          <SLabel t={t}>{clabel}s</SLabel>
                          <button onClick={()=>addNode(sel.type,sel.id,ct)} style={{ padding:"5px 12px",background:"#1a2d4a",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:9,fontWeight:700 }}>+ {clabel}</button>
                        </div>
                        {children.length===0
                          ?<div style={{ textAlign:"center",padding:"20px 0",color:t.textFaint,fontSize:11 }}>No {clabel.toLowerCase()}s yet</div>
                          :children.map(child=>{
                            const isMachine=sel.type==="workshop";
                            const cc=!isMachine?countM(child):null;
                            const hist=isMachine?getH(child):null;
                            const lt=hist?.length?hist[hist.length-1].TRS:null;
                            return<div key={child.id}
                              onClick={()=>{setSel({type:ct,id:child.id});if(!isMachine)setExp(p=>({...p,[sel.id]:true,[child.id]:true}));setMTab("oee");}}
                              onMouseEnter={e=>e.currentTarget.style.background=t.treeHover}
                              onMouseLeave={e=>e.currentTarget.style.background=t.cardBg2}
                              style={{ display:"flex",alignItems:"center",gap:12,padding:"12px 14px",borderRadius:8,cursor:"pointer",marginBottom:6,background:t.cardBg2,border:`1px solid ${t.cardBorder}` }}>
                              {isMachine?<StatusDot status={child.status} size={11}/>:<span style={{ fontSize:15 }}>{icons[ct]||"⚙️"}</span>}
                              <div style={{ flex:1,minWidth:0 }}>
                                <div style={{ fontSize:12,fontWeight:600,color:t.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{child.name}</div>
                                {isMachine&&<div style={{ fontSize:9,color:t.textFaint,marginTop:2 }}>{child.type} · {child.function}</div>}
                                {!isMachine&&<div style={{ fontSize:9,color:t.textFaint,marginTop:2 }}>{cc.total} machine{cc.total!==1?"s":""}</div>}
                              </div>
                              {lt!=null&&<span style={{ fontSize:13,fontWeight:700,color:trsC(lt),fontFamily:"monospace" }}>{pct(lt)}</span>}
                              <span style={{ color:t.textFaint,fontSize:14 }}>›</span>
                            </div>;
                          })
                        }
                      </Card>
                    </div>;
                  })()}

                  {/* MACHINE */}
                  {sel.type==="machine"&&(()=>{
                    const m=selNode; const st=STATUSES[m.status]||STATUSES.idle; const hist=getH(m);
                    const machineTabs=[{id:"oee",label:"📊 OEE"},{id:"timeline",label:"📅 Timeline"},{id:"maint",label:"🗓️ Maintenance"},{id:"config",label:"⚙️ Config"}];
                    return<div style={{ display:"flex",flexDirection:"column",gap:14 }}>
                      <Card t={t} borderColor={st.color+"44"}>
                        <div style={{ display:"flex",alignItems:"flex-start",gap:14,flexWrap:"wrap" }}>
                          <div style={{ width:46,height:46,borderRadius:10,background:st.color+"18",border:`1.5px solid ${st.color}55`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,flexShrink:0 }}>🔩</div>
                          <div style={{ flex:1,minWidth:160 }}>
                            <input value={m.name} onChange={e=>upd({name:e.target.value})} style={{ background:"none",border:"none",color:t.text,fontSize:17,fontWeight:700,width:"100%",outline:"none",fontFamily:"inherit",padding:0 }}/>
                            <div style={{ display:"flex",gap:6,alignItems:"center",marginTop:6,flexWrap:"wrap" }}>
                              <span style={{ fontSize:9,fontWeight:700,color:st.color,background:st.color+"18",border:`1px solid ${st.color}44`,borderRadius:4,padding:"2px 8px" }}>● {st.label}</span>
                              <span style={{ fontSize:9,color:t.textFaint }}>{m.type} · {m.function}</span>
                              {m.serialNumber&&<span style={{ fontSize:9,color:t.textFaint,fontFamily:"monospace" }}>SN: {m.serialNumber}</span>}
                              {hist.length>0&&<span style={{ fontSize:11,fontWeight:700,color:trsC(hist[hist.length-1].TRS),fontFamily:"monospace" }}>OEE {pct(hist[hist.length-1].TRS)}</span>}
                            </div>
                          </div>
                          <button onClick={()=>setConf({type:"machine",id:m.id})} style={{ padding:"6px 10px",background:"#1a0a0a",color:"#fc8181",border:"1px solid #ff174433",borderRadius:6,cursor:"pointer",fontSize:10 }}>🗑️</button>
                        </div>
                      </Card>
                      <div style={{ display:"flex",overflowX:"auto",borderBottom:`1px solid ${t.cardBorder}` }}>
                        {machineTabs.map(tb=><button key={tb.id} onClick={()=>setMTab(tb.id)}
                          style={{ padding:"8px 16px",background:"none",color:machTab===tb.id?t.tabActive:t.textMuted,border:"none",borderBottom:`2px solid ${machTab===tb.id?t.tabBorder:"transparent"}`,cursor:"pointer",fontSize:10,fontWeight:700,whiteSpace:"nowrap" }}>
                          {tb.label}
                        </button>)}
                      </div>

                      {machTab==="oee"&&<OEEPanel machine={m} onUpdateWeek={(i,k,v)=>updWeek(m.id,i,k,v)} onUpdateEvents={evts=>updEvents(m.id,evts)} t={t}/>}

                      {machTab==="timeline"&&(
                        <Card t={t}>
                          <SLabel t={t}>📅 Machine Timeline — 14 days</SLabel>
                          <Timeline events={m.events} plannedMaint={m.plannedMaint} t={t}/>
                          <div style={{ marginTop:16 }}>
                            <SLabel t={t}>Time Summary by Type</SLabel>
                            <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:10 }}>
                              {Object.entries(EVENT_TYPES).map(([k,v])=>{
                                const evts2=(m.events||[]).filter(e=>e.type===k);
                                const totMins=evts2.reduce((s,e)=>(new Date(e.end)-new Date(e.start))/60000+s,0);
                                return<div key={k} style={{ background:t.cardBg2,borderRadius:8,padding:"12px 14px",border:`1px solid ${v.color}44` }}>
                                  <div style={{ fontSize:15,fontWeight:900,color:v.color,fontFamily:"monospace" }}>{Math.round(totMins/60)}h</div>
                                  <div style={{ fontSize:9,color:t.textMuted,marginTop:3,fontWeight:600 }}>{v.label}</div>
                                  <div style={{ fontSize:9,color:t.textFaint }}>{evts2.length} event{evts2.length!==1?"s":""}</div>
                                </div>;
                              })}
                            </div>
                          </div>
                        </Card>
                      )}

                      {machTab==="maint"&&<MaintPlanner machine={m} onUpdate={upd} t={t}/>}

                      {machTab==="config"&&(
                        <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
                          <Card t={t}>
                            <SLabel t={t}>Operational Status</SLabel>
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
                            <SLabel t={t}>Machine Identity</SLabel>
                            <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))",gap:12 }}>
                              <FLabel label="Type" t={t}><select value={m.type} onChange={e=>upd({type:e.target.value})} style={inp}>{MACHINE_TYPES.map(tt=><option key={tt}>{tt}</option>)}</select></FLabel>
                              <FLabel label="Function" t={t}><select value={m.function} onChange={e=>upd({function:e.target.value})} style={inp}>{MACHINE_FUNCTIONS.map(f=><option key={f}>{f}</option>)}</select></FLabel>
                              <FLabel label="Manufacturer" t={t}><input value={m.manufacturer||""} onChange={e=>upd({manufacturer:e.target.value})} style={inp}/></FLabel>
                              <FLabel label="Serial Number" t={t}><input value={m.serialNumber||""} onChange={e=>upd({serialNumber:e.target.value})} style={inp}/></FLabel>
                              <FLabel label="Year Installed" t={t}><input type="number" value={m.yearInstalled||""} onChange={e=>upd({yearInstalled:e.target.value})} style={inp} min={1950} max={2040}/></FLabel>
                              <FLabel label="Ref. Rate (pcs/h)" t={t}><input type="number" value={m.cadenceRef||0} onChange={e=>upd({cadenceRef:Number(e.target.value)||0})} style={inp} min={0}/></FLabel>
                            </div>
                          </Card>
                          <Card t={t}>
                            <SLabel t={t}>Tags</SLabel>
                            <div style={{ display:"flex",flexWrap:"wrap",gap:6,marginBottom:10 }}>
                              {(m.tags||[]).map((tag,i)=><TagChip key={i} label={tag} onRemove={()=>remTag(i)} t={t}/>)}
                              {(!m.tags?.length)&&<span style={{ fontSize:10,color:t.textFaint }}>No tags</span>}
                            </div>
                            <div style={{ display:"flex",gap:8 }}>
                              <input value={tagInput} onChange={e=>setTI(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")addTag(tagInput);}} placeholder="Add tag…" style={{...inp,flex:1}}/>
                              <button onClick={()=>addTag(tagInput)} style={{ padding:"8px 14px",background:"#1a2030",color:"#63b3ed",border:"1px solid #4299e144",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:700 }}>+</button>
                            </div>
                          </Card>
                          <Card t={t}>
                            <SLabel t={t}>Notes</SLabel>
                            <textarea value={m.notes||""} onChange={e=>upd({notes:e.target.value})} rows={4} placeholder="Observations, history…" style={{...inp,resize:"vertical",lineHeight:1.6,color:t.textMuted}}/>
                          </Card>
                          <div style={{ fontSize:9,color:t.textFaint,textAlign:"right" }}>Machine ID: {m.id} · {(m.events||[]).length} events</div>
                        </div>
                      )}
                    </div>;
                  })()}
                </div>;
              })()}
            </>
          )}
        </div>
      </div>

      {/* Confirm modal */}
      {confirm&&(
        <div style={{ position:"fixed",inset:0,background:"#00000090",display:"flex",alignItems:"center",justifyContent:"center",zIndex:999,padding:20 }}>
          <div style={{ background:t.card,border:"1px solid #ff174444",borderRadius:12,padding:"28px 32px",width:"100%",maxWidth:300,textAlign:"center" }}>
            <div style={{ fontSize:26,marginBottom:12 }}>🗑️</div>
            <div style={{ fontSize:13,fontWeight:700,color:t.text,marginBottom:6 }}>Delete permanently?</div>
            <div style={{ fontSize:10,color:t.textMuted,marginBottom:22 }}>This action cannot be undone.</div>
            <div style={{ display:"flex",gap:10,justifyContent:"center" }}>
              <button onClick={()=>doDelete(confirm.type,confirm.id)} style={{ flex:1,padding:"9px",background:"#ff1744",color:"#fff",border:"none",borderRadius:7,cursor:"pointer",fontSize:12,fontWeight:700 }}>Delete</button>
              <button onClick={()=>setConf(null)} style={{ flex:1,padding:"9px",background:t.cardBg2,color:t.text,border:`1px solid ${t.cardBorder}`,borderRadius:7,cursor:"pointer",fontSize:12 }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div style={{ borderTop:`1px solid ${t.headerBorder}`,padding:"4px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0,background:t.header }}>
        <span style={{ fontSize:8,color:t.textFaint,letterSpacing:"0.12em",textTransform:"uppercase" }}>MachineIQ · Production Intelligence · Hautiere Inc.</span>
        <span style={{ fontSize:8,color:t.textFaint }}>{allM.length} assets · {data.sites.length} sites</span>
      </div>
    </div>
  );
}
