// src/KeePIApp.jsx
import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { supabase } from "./lib/supabase";
import {
  fmt,
  parseCurrency,
  parseCurrencyStrict,
  parseCurrencyOptional,
  parseDate,
  fmtPct,
  today,
  MONTHS,
  QUARTERS,
  useCurrencyInput,
} from "./utils/appUtils";
import {
  fetchContracts,
  fetchContractsForUser,
  insertContract,
  updateContract,
  deleteContractDB,
  bulkInsertContracts,
  fetchPreferences,
  savePreferences,
  checkIsAdmin,
  fetchAllProfiles,
  toggleAdminFlag,
} from "./services/keepiApi";

function Gauge({ value, max, forceColor }) {
  const pct = Math.min(value / (max || 1), 1);
  // Ajustei o 'cy' para 90 para descer o eixo do ponteiro e aproveitar melhor o espaço
  const r = 70, cx = 100, cy = 90; 
  const toXY = (deg) => { const rad = (deg * Math.PI) / 180; return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }; };
  
  // MUDANÇA PRINCIPAL: Ângulos de -180 a 0 (Meia-lua perfeita)
  const startP = toXY(-180), endP = toXY(0);
  const sweep = pct * 180, curDeg = -180 + sweep; 
  const curP = toXY(curDeg);
  
  const largeArc = sweep > 180 ? 1 : 0;
  const nRad = (curDeg * Math.PI) / 180, nLen = r - 14;
  const nx = cx + nLen * Math.cos(nRad), ny = cy + nLen * Math.sin(nRad);
  const color = forceColor || (pct >= 1 ? "#22C55E" : pct >= 0.6 ? "#EAB308" : "#3B82F6");
  
  return (
    // Removi maxHeight e aumentei maxWidth para 400
    <svg viewBox="0 0 200 120" style={{ width: "100%", maxWidth: 300, display: "block", margin: "0 auto" }}>
      <path d={`M${startP.x},${startP.y} A${r},${r} 0 0,1 ${endP.x},${endP.y}`} fill="none" stroke="#1E293B" strokeWidth="12" strokeLinecap="round" />
      {pct > 0 && <path d={`M${startP.x},${startP.y} A${r},${r} 0 ${largeArc},1 ${curP.x},${curP.y}`} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round" style={{ transition: "all 0.7s cubic-bezier(.4,0,.2,1)" }} />}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#F1F5F9" strokeWidth="2.5" strokeLinecap="round" style={{ transition: "all 0.7s cubic-bezier(.4,0,.2,1)" }} />
      <circle cx={cx} cy={cy} r="5" fill="#F1F5F9" />
      {/* Aumentei o fontSize de 9 para 12 e desci o Y um pouquinho para compensar (cy + 25) */}
      <text x={cx} y={cy + 25} textAnchor="middle" fill="#94A3B8" fontSize="10">{fmtPct(pct * 100)} atingido</text>
    </svg>
  );
}

function Sparkline({ data, color = "#3B82F6" }) {
  if (!data || data.length < 2) return null;
  
  // Encontra o menor e o maior valor para esticar as cristas e depressões ao máximo
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1; // Previne divisão por zero se tudo for igual
  
  const w = 120, h = 36;
  const padY = 4; // Margem para as bolinhas não serem decepadas pelas bordas
  const drawH = h - padY * 2;

  // Calcula a posição XY de cada ponto
  const pts = data.map((v, i) => ({
    x: (i / (data.length - 1)) * w,
    y: padY + drawH - ((v - min) / range) * drawH
  }));

  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }}>
      {/* A Linha */}
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* As Bolinhas marcando cada período */}
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="1" fill="#0F172A" stroke={color} strokeWidth="1.5" />
      ))}
    </svg>
  );
}

function StackedBarChart({ data, height = 160 }) {
  // data = [ { label: 'Jan', segments: [{color, value, label}] } ]
  const maxCol = Math.max(...data.map(d => d.segments.reduce((a,s)=>a+s.value,0)), 1);
  const [hover, setHover] = useState(null);

  return (
    <div style={{ position: "relative" }}>
      {hover && (
        <div style={{ position:"absolute",top:0,left:"50%",transform:"translateX(-50%)",background:"#1E293B",borderRadius:6,padding:"6px 10px",fontSize:11,color:"#F1F5F9",border:"1px solid #334155",pointerEvents:"none",whiteSpace:"nowrap",zIndex:10 }}>
          <b style={{color:"#94A3B8"}}>{hover.seg.label}</b> ({hover.colLabel})<br/>
          <span style={{fontFamily:"'Space Mono',monospace", color:hover.seg.color, fontSize:13, fontWeight:700}}>{fmt(hover.seg.value)}</span>
        </div>
      )}
      <div style={{ display:"flex", alignItems:"flex-end", gap:5, height, paddingTop:34 }}>
        {data.map((col, cIdx) => (
          <div key={cIdx} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:4, height:"100%" }}>
            <div style={{ width:"100%", flex:1, display:"flex", flexDirection:"column", justifyContent:"flex-end", borderRadius:"4px 4px 2px 2px", overflow:"hidden", opacity: hover && hover.colIndex !== cIdx ? 0.4 : 1, transition:"opacity 0.2s" }}>
              {/* Desenhamos de baixo pra cima */}
              {[...col.segments].reverse().map((seg, sIdx) => {
                const hPct = (seg.value / maxCol) * 100;
                if (hPct === 0) return null;
                return <div key={sIdx} onMouseEnter={() => setHover({colIndex: cIdx, colLabel: col.label, seg})} onMouseLeave={() => setHover(null)} 
                  style={{ height:`${hPct}%`, background:seg.color, width:"100%", borderTop:"1px solid #0F172A", cursor:"pointer", transition:"filter 0.2s", filter: hover && hover.seg.label === seg.label ? "brightness(1.3)" : "none" }} />
              })}
            </div>
            <span style={{ fontSize:9, color:"#64748B" }}>{col.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// --- NOVO: Gráfico de Múltiplas Linhas para Qualidade da Receita ---
// --- NOVO: Gráfico de Múltiplas Linhas para Qualidade da Receita ---
function MultiLineChart({ data, lines, height = 240, axisFontSize = 11, axisColor = "#64748B", marginTop = 10 }) {
  const [hover, setHover] = useState(null);
  if (!data || data.length < 2) return <div style={{height,display:"flex",alignItems:"center",justifyContent:"center",color:"#475569",fontSize:12}}>Dados insuficientes para linha do tempo</div>;

  const rawMax = Math.max(...data.flatMap(d => lines.map(l => d[l.key])), 1);

  const getAxisScale = (max) => {
    if (max === 0) return { tickMax: 100, tickCount: 4 };
    const smartSteps = [
      { m: 1000, c: 5 }, { m: 2000, c: 4 }, { m: 5000, c: 5 },
      { m: 8000, c: 4 }, { m: 10000, c: 5 }, { m: 12000, c: 4 },
      { m: 15000, c: 5 }, { m: 20000, c: 4 }, { m: 25000, c: 5 },
      { m: 30000, c: 5 }, { m: 40000, c: 4 }, { m: 50000, c: 5 },
      { m: 75000, c: 5 }, { m: 100000, c: 5 }, { m: 125000, c: 5 },
      { m: 150000, c: 5 }, { m: 200000, c: 4 }, { m: 250000, c: 5 },
      { m: 300000, c: 5 }, { m: 400000, c: 4 }, { m: 500000, c: 5 }
    ];
    for (let step of smartSteps) { if (max <= step.m) return { tickMax: step.m, tickCount: step.c }; }
    if (max <= 1000000) { return { tickMax: Math.ceil(max / 100000) * 100000, tickCount: 5 }; }
    return { tickMax: Math.ceil(max / 500000) * 500000, tickCount: 5 };
  };

  const { tickMax, tickCount } = getAxisScale(rawMax);
  
  const padY = 20, padX = 65, w = 1200, drawH = height - padY * 2, drawW = w - padX - 20;

  const getPts = (key) => data.map((d, i) => ({
    x: padX + (i / (data.length - 1)) * drawW,
    y: padY + drawH - (d[key] / tickMax) * drawH,
    val: d[key], label: d.label
  }));

  const gridLines = Array.from({length: tickCount + 1}).map((_, i) => {
    const val = (tickMax / tickCount) * i;
    return { val, y: padY + drawH - (val / tickMax) * drawH };
  });

  const formatAxis = (v) => v >= 1000000 ? `${(v/1000000).toFixed(1).replace('.0','')}M` : v >= 1000 ? `${(v/1000).toFixed(1).replace('.0','')}k` : v;

  return (
    <div style={{ position:"relative", marginTop, width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
      {hover && (
        <div style={{ position:"absolute",top:-35,left:"50%",transform:"translateX(-50%)",background:"#1E293B",borderRadius:8,padding:"8px 14px",fontSize:11,color:"#F1F5F9",border:"1px solid #334155",pointerEvents:"none",whiteSpace:"nowrap",zIndex:20,boxShadow:"0 10px 25px rgba(0,0,0,0.5)", display:"flex", alignItems:"center", gap:12 }}>
          <b style={{color:"#94A3B8"}}>{hover.label}</b>
          <div style={{ display:"flex", gap:10 }}>
            {lines.map(l => (
              <span key={l.key} style={{ display:"flex", alignItems:"center", gap:4, color: l.color, fontFamily:"'Space Mono',monospace", fontWeight:700 }}>
                <div style={{ width:6, height:6, borderRadius:2, background:l.color }} /> {fmt(hover.vals[l.key])}
              </span>
            ))}
          </div>
        </div>
      )}
      <div style={{ width: "100%", height }}>
        <svg viewBox={`0 0 ${w} ${height}`} style={{ width:"100%", height:"100%", overflow:"visible" }}>
          
          {/* Lógica do Piso (0 sólido) e Referências (pontilhadas) */}
          {gridLines.map((g, i) => {
            const isFloor = g.val === 0;
            return (
              <g key={`grid-${i}`}>
                <text x={padX - 8} y={g.y + 4} textAnchor="end" fill={axisColor} fontSize={axisFontSize} fontWeight="700" fontFamily="'Space Mono',monospace">{formatAxis(g.val)}</text>
                <line 
                  x1={padX} 
                  y1={g.y} 
                  x2={w} 
                  y2={g.y} 
                  stroke={isFloor ? "#334155" : "#1E293B"} 
                  strokeWidth={isFloor ? "2" : "1"} 
                  strokeDasharray={isFloor ? "none" : "4 4"} 
                />
              </g>
            );
          })}

          {lines.map(l => {
            const pts = getPts(l.key);
            const dPath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
            return (
              <g key={l.key}>
                <path d={dPath} fill="none" stroke={l.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                {pts.map((p, i) => <circle key={`${l.key}-${i}`} cx={p.x} cy={p.y} r="4" fill="#0F172A" stroke={l.color} strokeWidth="2" onMouseEnter={()=>setHover({ label: p.label, vals: data[i] })} onMouseLeave={()=>setHover(null)} style={{cursor:"pointer", transition:"all 0.2s"}} />)}
              </g>
            );
          })}
        </svg>
      </div>
      <div style={{ display:"flex", justifyContent:"center", gap:16, marginTop:16 }}>
        {lines.map(l => (
          <div key={l.key} style={{ display:"flex", alignItems:"center", gap:6, fontSize:11, color:"#64748B", textTransform:"uppercase", fontWeight:700 }}>
            <div style={{ width:10, height:10, borderRadius:2, background:l.color }} /> {l.name}
          </div>
        ))}
      </div>
    </div>
  );
}

// --- NOVO: Componentes com Seletor para os Rankings ---
function WidgetContractRanking({ localData, totalValue }) {
  const [topN, setTopN] = useState(5);
  const [rankBy, setRankBy] = useState("value"); // NOVO: Faturamento ou Comissão

  if (localData.length === 0) return <p style={{ color:"#475569",fontSize:12 }}>Nenhum contrato.</p>;
  
  // Lógica inteligente que obedece a abinha selecionada
  const getSortVal = (c) => rankBy === "value" ? totalValue(c) : (c.commission || 0);
  const sorted = [...localData].sort((a,b) => getSortVal(b) - getSortVal(a)).slice(0, topN);
  
  const pal = ["#22C55E","#3B82F6","#A855F7","#EAB308","#F97316","#EC4899"];
  
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:10, marginTop: 4, flex: 1 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        {/* A abinha de alternância */}
        <div style={{ display:"flex",background:"#1E293B",borderRadius:6,padding:2 }}>
          <button onClick={() => setRankBy("value")} style={{ background:rankBy==="value"?"#3B82F6":"transparent",border:"none",color:rankBy==="value"?"#fff":"#94A3B8",padding:"4px 10px",borderRadius:4,cursor:"pointer",fontSize:10,fontWeight:600,transition:"all 0.2s" }}>Faturamento</button>
          <button onClick={() => setRankBy("commission")} style={{ background:rankBy==="commission"?"#EAB308":"transparent",border:"none",color:rankBy==="commission"?"#fff":"#94A3B8",padding:"4px 10px",borderRadius:4,cursor:"pointer",fontSize:10,fontWeight:600,transition:"all 0.2s" }}>Comissão</button>
        </div>
        
        <select value={topN} onChange={e=>setTopN(Number(e.target.value))} style={{ background:"#1E293B", border:"1px solid #334155", color:"#94A3B8", borderRadius:6, padding:"4px 8px", fontSize:11, outline:"none", cursor:"pointer" }}>
          <option value={3}>Top 3</option><option value={5}>Top 5</option><option value={10}>Top 10</option><option value={9999}>Todos</option>
        </select>
      </div>
      <div style={{ flex:1, overflowY:"auto", paddingRight: 4, display:"flex", flexDirection:"column", gap:10 }}>
        {sorted.map((c, i) => {
          const col = pal[i % pal.length];
          const val = getSortVal(c); // Pega o valor certo pra exibir
          return (
            <div key={c.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:"1px solid #1E293B" }}>
              <div style={{ display:"flex", alignItems:"center", gap:10, minWidth:0 }}>
                <span style={{ width:22,height:22,borderRadius:6,background:`${col}22`,color:col,display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700 }}>{i+1}</span>
                <div style={{ minWidth:0 }}><p style={{ margin:0,fontSize:13,fontWeight:600,color:"#F1F5F9",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{c.name}</p><p style={{ margin:0,fontSize:10,color:"#64748B" }}>{c.date}</p></div>
              </div>
              <p style={{ margin:0,fontFamily:"monospace",color: rankBy==="value"?col:"#EAB308",fontSize:13,fontWeight:700, flexShrink:0 }}>{fmt(val)}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WidgetPeriodRanking({ localData, lPeriod, totalValue }) {
  const [topN, setTopN] = useState(3);
  const [rankBy, setRankBy] = useState("value"); // NOVO

  if (localData.length === 0) return <p style={{ color:"#475569",fontSize:12 }}>Sem dados.</p>;
  
  const buckets = {};
  localData.forEach(c => {
    const d = new Date(c.date + "T12:00:00"); let k, label;
    if (lPeriod === "Mês") { k = d.getDate(); label = `Dia ${k}`; }
    else if (lPeriod === "Trimestre" || lPeriod === "Ano") { k = d.getMonth(); label = MONTHS[k]; }
    else { k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; label = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }
    
    if (!buckets[k]) buckets[k] = { label, value: 0, commission: 0, count: 0 };
    buckets[k].value += totalValue(c); 
    buckets[k].commission += (c.commission || 0); // Soma a comissão no agrupamento
    buckets[k].count += 1;
  });

  const getSortVal = (b) => rankBy === "value" ? b.value : b.commission;
  const sorted = Object.values(buckets).sort((a,b) => getSortVal(b) - getSortVal(a)).slice(0, topN);
  const medals = ["🥇","🥈","🥉","🎖","🎖"];

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:10, marginTop: 4, flex: 1 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <div style={{ display:"flex",background:"#1E293B",borderRadius:6,padding:2 }}>
          <button onClick={() => setRankBy("value")} style={{ background:rankBy==="value"?"#3B82F6":"transparent",border:"none",color:rankBy==="value"?"#fff":"#94A3B8",padding:"4px 10px",borderRadius:4,cursor:"pointer",fontSize:10,fontWeight:600,transition:"all 0.2s" }}>Faturamento</button>
          <button onClick={() => setRankBy("commission")} style={{ background:rankBy==="commission"?"#EAB308":"transparent",border:"none",color:rankBy==="commission"?"#fff":"#94A3B8",padding:"4px 10px",borderRadius:4,cursor:"pointer",fontSize:10,fontWeight:600,transition:"all 0.2s" }}>Comissão</button>
        </div>
        <select value={topN} onChange={e=>setTopN(Number(e.target.value))} style={{ background:"#1E293B", border:"1px solid #334155", color:"#94A3B8", borderRadius:6, padding:"4px 8px", fontSize:11, outline:"none", cursor:"pointer" }}>
          <option value={3}>Top 3</option><option value={5}>Top 5</option><option value={10}>Top 10</option><option value={9999}>Todos</option>
        </select>
      </div>
      <div style={{ flex:1, display:"flex", flexDirection:"column", gap:14 }}>
        {sorted.map((m, i) => {
          const val = getSortVal(m);
          return (
            <div key={i}>
              <div style={{ display:"flex",justifyContent:"space-between",marginBottom:6,flexWrap:"wrap",gap:4 }}>
                <span style={{ fontSize:13, fontWeight:600, color:"#F1F5F9" }}>{medals[i] || "▪"} {m.label}</span>
                <div style={{ textAlign:"right" }}>
                  <span style={{ fontSize:13,fontFamily:"'Space Mono',monospace",color:rankBy==="value"?"#3B82F6":"#EAB308",fontWeight:700 }}>{fmt(val)}</span>
                  <div style={{ fontSize:10,color:"#64748B" }}>{m.count} contrato(s)</div>
                </div>
              </div>
              <div style={{ background:"#1E293B",borderRadius:4,height:6,overflow:"hidden" }}>
                <div style={{ height:"100%",borderRadius:4,width:`${(val/getSortVal(sorted[0]))*100}%`,background:i===0?"#EAB308":i===1?"#94A3B8":"#78350F",transition:"width 0.5s" }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DonutChart({ segments, label, sub }) {
  const total = segments.reduce((a, s) => a + s.value, 0);
  const [hovered, setHovered] = useState(null);

  if (total === 0) return <div style={{ color:"#475569", fontSize:12, textAlign:"center", padding:20 }}>Sem dados</div>;
  
  let cum = 0;
  const r=58, cx=75, cy=75;
  const paths = segments.map((s, i) => {
    const pct = s.value / total;
    const a0 = cum * 2 * Math.PI - Math.PI / 2;
    cum += pct;
    const a1 = cum * 2 * Math.PI - Math.PI / 2;
    const x1=cx+r*Math.cos(a0), y1=cy+r*Math.sin(a0), x2=cx+r*Math.cos(a1), y2=cy+r*Math.sin(a1);
    return { d:`M${x1},${y1} A${r},${r} 0 ${pct>0.5?1:0},1 ${x2},${y2}`, color:s.color, label:s.label, value: s.value, pct, index: i };
  });

  return (
    <div style={{ display:"flex", alignItems:"center", gap:20, flexWrap:"wrap", position: "relative", width: "100%" }}>
      {/* Tooltip Flutuante */}
      {hovered !== null && (
        <div style={{ position:"absolute",top:-10,left:"50%",transform:"translateX(-50%)",background:"#1E293B",borderRadius:6,padding:"6px 12px",fontSize:11,color:"#F1F5F9",border:"1px solid #334155",pointerEvents:"none",whiteSpace:"nowrap",zIndex:20,boxShadow:"0 10px 25px rgba(0,0,0,0.5)" }}>
          <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:4 }}>
            <div style={{ width:8,height:8,borderRadius:2,background:segments[hovered].color }} />
            <b style={{ color:"#94A3B8" }}>{segments[hovered].label}</b>
          </div>
          <span style={{ fontFamily:"'Space Mono',monospace", fontSize:13, color:segments[hovered].color, fontWeight:700 }}>
            {fmt(segments[hovered].value)} <span style={{fontSize:10, color:"#64748B", fontWeight:400}}>({fmtPct(segments[hovered].value/total * 100)})</span>
          </span>
        </div>
      )}

      {/* SVG Aumentado para 140px */}
      <svg viewBox="0 0 150 150" style={{ width:140, flexShrink:0 }}>
        {paths.map(p => (
          <path key={p.index} d={p.d} fill="none" stroke={p.color} strokeWidth={hovered===p.index?24:20} strokeLinecap="butt" 
            style={{ transition:"all 0.2s", cursor:"pointer", opacity: hovered!==null && hovered!==p.index ? 0.4 : 1 }}
            onMouseEnter={() => setHovered(p.index)} onMouseLeave={() => setHovered(null)} />
        ))}
        <text x={cx} y={cy-6} textAnchor="middle" fill="#F1F5F9" fontSize="14" fontWeight="800">{label}</text>
        <text x={cx} y={cy+12} textAnchor="middle" fill="#64748B" fontSize="10">{sub}</text>
      </svg>

      {/* Legenda com novo espaçamento otimizado */}
      <div style={{ display:"flex", flexDirection:"column", gap:10, flex:1, minWidth:160 }}>
        {segments.map((s,i) => (
          <div key={i} onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)}
            style={{ display:"flex", alignItems:"center", gap:8, padding:"6px 10px", borderRadius:6, cursor:"pointer", background: hovered===i?"#1E293B":"transparent", transition:"background 0.2s" }}>
            <div style={{ width:10, height:10, borderRadius:2, background:s.color, flexShrink:0 }} />
            <span style={{ fontSize:12, color: hovered===i?"#F1F5F9":"#94A3B8", flex:1 }}>{s.label}</span>
            <span style={{ fontSize:13, color: hovered===i?s.color:"#F1F5F9", fontFamily:"'Space Mono',monospace", transition:"color 0.2s", fontWeight:600 }}>{fmtPct((s.value/total)*100)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, color="#3B82F6", spark }) {
  return (
    <div style={{ background:"#111827",borderRadius:12,padding:"18px 20px",border:"1px solid #1E293B",display:"flex",flexDirection:"column",gap:6,position:"relative",overflow:"hidden" }}>
      <div style={{ position:"absolute",top:0,left:0,width:3,height:"100%",background:color,borderRadius:"12px 0 0 12px" }} />
      <span style={{ fontSize:10,color:"#64748B",letterSpacing:"0.08em",textTransform:"uppercase" }}>{label}</span>
      <span style={{ fontSize:20,fontWeight:700,color:"#F1F5F9",fontFamily:"'Space Mono',monospace" }}>{value}</span>
      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center" }}>
        {sub  && <span style={{ fontSize:11, color:"#64748B" }}>{sub}</span>}
        {spark && <Sparkline data={spark} color={color} />}
      </div>
    </div>
  );
}

function Modal({ open, onClose, children, maxWidth=440 }) {
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);
  if (!open) return null;
  return (
    <div onClick={onClose || undefined} style={{ position:"fixed",inset:0,zIndex:100,background:"rgba(0,0,0,0.78)",backdropFilter:"blur(5px)",display:"flex",alignItems:"center",justifyContent:"center",padding:16,overflowY:"auto" }}>
      <div onClick={e => e.stopPropagation()} style={{ background:"#111827",borderRadius:16,padding:28,width:"100%",maxWidth,border:"1px solid #1E293B",boxShadow:"0 25px 60px rgba(0,0,0,0.6)",margin:"auto" }}>{children}</div>
    </div>
  );
}

const inputStyle = {
  background:"#0F172A",border:"1px solid #1E293B",borderRadius:8,
  padding:"10px 12px",color:"#F1F5F9",fontSize:14,width:"100%",
  outline:"none",boxSizing:"border-box",fontFamily:"inherit",colorScheme:"dark",
};
const labelStyle = { fontSize:10, color:"#64748B", letterSpacing:"0.08em", textTransform:"uppercase" };

function Field({ label, children }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
      <span style={labelStyle}>{label}</span>
      {children}
    </div>
  );
}

// Célula genérica para Texto, Data e Número (Prazo)
function InlineCell({ value, type="text", onChange, onNext, cellId }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value);

  useEffect(() => { setVal(value); }, [value]);

  // Escuta o Enter da célula anterior
  useEffect(() => {
    const span = document.getElementById(cellId);
    const handleForceEdit = () => setEditing(true);
    span?.addEventListener('force-edit', handleForceEdit);
    return () => span?.removeEventListener('force-edit', handleForceEdit);
  }, [cellId]);

  if (editing) {
    return <input 
      type={type} value={val} onChange={e=>setVal(e.target.value)} autoFocus 
      onBlur={() => { onChange(val); setEditing(false); }}
      onKeyDown={e => {
        if (e.key === "Enter") {
          if (onNext) setTimeout(onNext, 10); // Pula pra próxima
          e.target.blur(); // Força o onBlur que já faz o save e fecha
        }
      }}
      style={{ ...inputStyle, width: type==='date'?120:90, padding:"4px 8px", fontSize:12, fontFamily: type==='text'?"inherit":"'Space Mono',monospace" }} 
    />;
  }

  return (
    <span id={cellId} onDoubleClick={() => setEditing(true)} 
      style={{ cursor:"pointer", display:"inline-block", minHeight:20, padding:"4px 6px", borderRadius:4, border:"1px solid transparent", transition:"border-color 0.15s", fontFamily: type==='text'?"inherit":"'Space Mono',monospace", color: type==='text'?"#F1F5F9":"#64748B", width:"100%" }}
      onMouseEnter={e=>e.currentTarget.style.borderColor="#334155"}
      onMouseLeave={e=>e.currentTarget.style.borderColor="transparent"}
      title="Clique duas vezes para editar"
    >
      {val ? (type === 'date' ? (val.includes('-') ? val.split('-').reverse().join('/') : val) : type === 'number' ? `${val}m` : val) : <span style={{color:"#475569"}}>—</span>}
    </span>
  );
}

// Célula de Moeda reformulada para o duplo clique e auto-foco
function InlineCurrencyCell({ value, onChange, onNext, cellId, color="#EAB308" }) {
  const [editing, setEditing] = useState(false);
  const inp = useCurrencyInput(value);
  useEffect(() => { inp.setValue(value); }, [value]);

  useEffect(() => {
    const span = document.getElementById(cellId);
    const handleForceEdit = () => setEditing(true);
    span?.addEventListener('force-edit', handleForceEdit);
    return () => span?.removeEventListener('force-edit', handleForceEdit);
  }, [cellId]);

  if (editing) {
    return <input value={inp.raw} onChange={inp.onChange} autoFocus inputMode="numeric"
      onBlur={() => { onChange(inp.value); setEditing(false); }}
      onKeyDown={e => { 
        if (e.key==="Enter") { 
           if(onNext) setTimeout(onNext, 10);
           e.target.blur();
        } 
      }}
      style={{ ...inputStyle, width:100, padding:"4px 8px", fontSize:12, fontFamily:"'Space Mono',monospace" }} />;
  }
  return (
    <span id={cellId} onDoubleClick={() => setEditing(true)} title="Clique duas vezes para editar"
      style={{ fontFamily:"'Space Mono',monospace",color,fontSize:12,cursor:"pointer",padding:"4px 6px",borderRadius:4,border:"1px solid transparent",transition:"border-color 0.15s",display:"inline-block",minHeight:20,width:"100%" }}
      onMouseEnter={e=>e.currentTarget.style.borderColor="#334155"}
      onMouseLeave={e=>e.currentTarget.style.borderColor="transparent"}
    >{fmt(value)}</span>
  );
}

function EyeIcon({ open, size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {open ? (<><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>) : (<><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></>)}
    </svg>
  );
}

// ─── Telas e Modais ──────────────────────────────────────────────────────────

function AuthScreen({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function switchMode(m) {
    setMode(m); setError("");
    setUsername(""); setPassword(""); setConfirmPassword("");
  }

  async function handleSubmit() {
    setError("");
    const u = username.trim();
    if (!u || !password) { setError("Preencha todos os campos."); return; }
    if (u.length < 3) { setError("Nome de usuário deve ter ao menos 3 caracteres."); return; }
    if (password.length < 6) { setError("A senha deve ter ao menos 6 caracteres."); return; }
    
    // Auto-gerar email válido pro Supabase baseado no username para manter UI idêntica à original
    const dummyEmail = `${u.toLowerCase()}@keepi.app`;

    setLoading(true);
    if (mode === "register") {
      if (password !== confirmPassword) { setError("As senhas não coincidem."); setLoading(false); return; }
      
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: dummyEmail,
        password,
        options: { data: { username: u } },
      });

      if (signUpErr) { 
        setError(signUpErr.message.includes("already registered") ? "Este nome de usuário já está em uso." : signUpErr.message); 
        setLoading(false); 
        return; 
      }
      
      if (data.user) {
        await supabase.from("profiles").upsert({
          id: data.user.id,
          username: u,
          is_admin: false,
        }, { onConflict: "id" });
        onLogin(data.user);
      }
    } else {
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: dummyEmail,
        password,
      });

      if (signInErr) { 
        setError("Usuário ou senha incorretos."); 
        setLoading(false); 
        return; 
      }
      onLogin(data.user);
    }
    setLoading(false);
  }

  return (
    <div style={{ minHeight:"100vh",background:"#0F172A",color:"#F1F5F9",fontFamily:"'DM Sans','Segoe UI',sans-serif",display:"flex",alignItems:"center",justifyContent:"center",padding:20 }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap');html,body{margin:0;padding:0;background-color:#0F172A;}*{box-sizing:border-box}input:focus{border-color:#3B82F6!important;box-shadow:0 0 0 3px rgba(59,130,246,.12);outline:none}`}</style>
      <div style={{ background:"#111827",borderRadius:20,padding:"40px 36px",width:"100%",maxWidth:400,border:"1px solid #1E293B",boxShadow:"0 25px 60px rgba(0,0,0,0.5)" }}>
        <div style={{ textAlign:"center",marginBottom:32 }}>
          <div style={{ display:"inline-flex",alignItems:"center",justifyContent:"center",gap:10,marginBottom:10 }}>
            <div style={{ width:36,height:36,borderRadius:10,background:"linear-gradient(135deg,#22C55E,#16A34A)",display:"flex",alignItems:"center",justifyContent:"center",boxShadow:"0 0 20px #22C55E44" }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
            </div>
            <span style={{ fontWeight:800,fontSize:26,letterSpacing:"-0.03em" }}>KeePI</span>
          </div>
          <p style={{ color:"#64748B",fontSize:13,margin:0 }}>
            {mode === "login" ? "Bem-vindo de volta" : "Crie sua conta gratuita"}
          </p>
        </div>

        <div style={{ display:"flex",background:"#0F172A",borderRadius:10,padding:4,marginBottom:24,border:"1px solid #1E293B" }}>
          {[["login","Entrar"],["register","Cadastrar"]].map(([m,l]) => (
            <button key={m} onClick={() => switchMode(m)} style={{ flex:1,padding:"8px",borderRadius:7,border:"none",cursor:"pointer",fontSize:13,fontWeight:600,transition:"all 0.2s",background:mode===m?"#1E293B":"transparent",color:mode===m?"#F1F5F9":"#475569",boxShadow:mode===m?"0 1px 4px rgba(0,0,0,0.3)":"none" }}>{l}</button>
          ))}
        </div>

        <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
          <Field label="Nome de usuário">
            <input value={username} onChange={e=>setUsername(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&handleSubmit()}
              placeholder={mode==="register"?"seu_usuario_aqui":"seu_usuario"} style={inputStyle} autoFocus autoComplete="username" />
          </Field>
          <Field label="Senha">
            <div style={{ position:"relative" }}>
              <input type={showPass?"text":"password"} value={password} onChange={e=>setPassword(e.target.value)}
                onKeyDown={e=>e.key==="Enter"&&handleSubmit()}
                placeholder="••••••••" style={{...inputStyle,paddingRight:40}} autoComplete={mode==="login"?"current-password":"new-password"} />
              <button type="button" onClick={()=>setShowPass(!showPass)} style={{ position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:"#475569",display:"flex",alignItems:"center" }}>
                <EyeIcon open={showPass} size={15} />
              </button>
            </div>
          </Field>
          {mode === "register" && (
            <Field label="Confirmar senha">
              <div style={{ position:"relative" }}>
                <input type={showConfirm?"text":"password"} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}
                  onKeyDown={e=>e.key==="Enter"&&handleSubmit()}
                  placeholder="••••••••" style={{...inputStyle,paddingRight:40}} autoComplete="new-password" />
                <button type="button" onClick={()=>setShowConfirm(!showConfirm)} style={{ position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:"#475569",display:"flex",alignItems:"center" }}>
                  <EyeIcon open={showConfirm} size={15} />
                </button>
              </div>
            </Field>
          )}

          {error && (
            <div style={{ background:"#2D1B1B",border:"1px solid #7F1D1D",borderRadius:8,padding:"10px 14px",fontSize:12,color:"#F87171",display:"flex",alignItems:"center",gap:8 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
              {error}
            </div>
          )}

          <button type="button" onClick={handleSubmit} disabled={loading} style={{ background:loading?"#1E293B":"#22C55E",border:"none",color:loading?"#475569":"#0F172A",padding:"13px",borderRadius:10,cursor:loading?"not-allowed":"pointer",fontSize:14,fontWeight:700,marginTop:4,transition:"all 0.2s",letterSpacing:"0.01em" }}>
            {loading ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar Conta"}
          </button>
        </div>

        {mode === "login" && (
          <p style={{ textAlign:"center",marginTop:16,fontSize:12,color:"#475569" }}>
            Não tem conta?{" "}
            <button onClick={() => switchMode("register")} style={{ background:"none",border:"none",color:"#3B82F6",cursor:"pointer",fontSize:12,fontWeight:600,padding:0 }}>Criar agora</button>
          </p>
        )}
        {mode === "register" && (
          <p style={{ textAlign:"center",marginTop:16,fontSize:12,color:"#475569" }}>
            Já tem conta?{" "}
            <button onClick={() => switchMode("login")} style={{ background:"none",border:"none",color:"#3B82F6",cursor:"pointer",fontSize:12,fontWeight:600,padding:0 }}>Fazer login</button>
          </p>
        )}
      </div>
    </div>
  );
}

function UserMenu({ username, onLogout, onOpenEdit, onOpenAdmin, isAdmin }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();

  useEffect(() => {
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const initials = (username || "US").slice(0, 2).toUpperCase();
  return (
    <div ref={ref} style={{ position:"relative" }}>
      <button onClick={() => setOpen(o => !o)} style={{ background:"#1E293B",border:`1px solid ${open?"#3B82F6":"#334155"}`,borderRadius:"50%",width:34,height:34,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"#94A3B8",fontSize:11,fontWeight:700,fontFamily:"'Space Mono',monospace",transition:"border-color 0.2s" }}>
        {initials}
      </button>
      {open && (
        <div style={{ position:"absolute",top:"calc(100% + 6px)",right:0,background:"#111827",border:"1px solid #1E293B",borderRadius:10,boxShadow:"0 10px 30px rgba(0,0,0,0.5)",minWidth:200,zIndex:200,overflow:"hidden" }}>
          <div style={{ padding:"12px 16px",borderBottom:"1px solid #1E293B" }}>
            <p style={{ margin:0,fontSize:13,fontWeight:600 }}>{username}</p>
            <p style={{ margin:"2px 0 0",fontSize:11,color:"#64748B" }}>Sessão ativa</p>
          </div>
          <button onClick={() => { setOpen(false); onOpenEdit(); }}
            style={{ width:"100%",background:"none",border:"none",color:"#94A3B8",padding:"10px 16px",cursor:"pointer",fontSize:12,textAlign:"left" }}
            onMouseEnter={e=>e.currentTarget.style.background="#1E293B"}
            onMouseLeave={e=>e.currentTarget.style.background="none"}>
            ⚙ Alterar dados
          </button>
          {isAdmin && (
            <button onClick={() => { setOpen(false); onOpenAdmin(); }}
              style={{ width:"100%",background:"none",border:"none",color:"#A855F7",padding:"10px 16px",cursor:"pointer",fontSize:12,textAlign:"left" }}
              onMouseEnter={e=>e.currentTarget.style.background="#1E293B"}
              onMouseLeave={e=>e.currentTarget.style.background="none"}>
              🛡 Painel Admin
            </button>
          )}
          <button onClick={onLogout}
            style={{ width:"100%",background:"none",border:"none",color:"#F87171",padding:"10px 16px",cursor:"pointer",fontSize:12,textAlign:"left",borderTop:"1px solid #1E293B" }}
            onMouseEnter={e=>e.currentTarget.style.background="#1E293B"}
            onMouseLeave={e=>e.currentTarget.style.background="none"}>
            ↩ Sair
          </button>
        </div>
      )}
    </div>
  );
}

function EditProfileModal({ open, onClose, user, onUserUpdate }) {
  const currentUsername = user?.user_metadata?.username || "";
  const [newUsername, setNewUsername] = useState(currentUsername);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [editError, setEditError] = useState("");
  const [editSuccess, setEditSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) { setNewUsername(currentUsername); setCurrentPassword(""); setNewPassword(""); setEditError(""); setEditSuccess(""); }
  }, [open, currentUsername]);

  async function handleSave() {
    setEditError(""); setEditSuccess("");
    const trimmed = newUsername.trim();
    if (!trimmed) { setEditError("Nome de usuário não pode ser vazio."); return; }
    if (trimmed.length < 3) { setEditError("Nome de usuário deve ter ao menos 3 caracteres."); return; }
    if (!currentPassword) { setEditError("Informe sua senha atual para salvar alterações."); return; }
    if (newPassword && newPassword.length < 6) { setEditError("A nova senha deve ter ao menos 6 caracteres."); return; }

    setLoading(true);
    try {
      // Re-autenticar para verificar senha atual (igual lógica original)
      const dummyEmail = user.email || `${currentUsername.toLowerCase()}@keepi.app`;
      const { error: authErr } = await supabase.auth.signInWithPassword({ email: dummyEmail, password: currentPassword });
      if (authErr) throw new Error("Senha atual incorreta.");

      const updates = { data: { username: trimmed } };
      if (newPassword) updates.password = newPassword;

      const { data, error } = await supabase.auth.updateUser(updates);
      if (error) throw error;
      
      await supabase.from("profiles").update({ username: trimmed }).eq("id", user.id);
      
      setEditSuccess("Dados atualizados com sucesso!");
      setTimeout(() => { setEditSuccess(""); onUserUpdate(data.user); onClose(); }, 1500);
    } catch (e) {
      setEditError(e.message);
    }
    setLoading(false);
  }

  return (
    <Modal open={open} onClose={onClose} maxWidth={400}>
      <h3 style={{ margin:"0 0 6px",fontSize:16,fontWeight:700 }}>Alterar Dados</h3>
      <p style={{ margin:"0 0 18px",fontSize:12,color:"#64748B" }}>Confirme sua senha atual para salvar qualquer alteração.</p>
      <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
        <Field label="Nome de usuário">
          <input value={newUsername} onChange={e=>setNewUsername(e.target.value)} style={inputStyle} />
        </Field>
        <Field label="Senha atual (obrigatório)">
          <input type="password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} placeholder="••••••••" style={inputStyle} />
        </Field>
        <Field label="Nova senha (deixe em branco para manter)">
          <input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="••••••••" style={inputStyle} />
        </Field>
        {editError   && <div style={{ background:"#2D1B1B",border:"1px solid #7F1D1D",borderRadius:8,padding:"8px 12px",fontSize:12,color:"#F87171" }}>{editError}</div>}
        {editSuccess && <div style={{ background:"#0D1F14",border:"1px solid #22C55E44",borderRadius:8,padding:"8px 12px",fontSize:12,color:"#22C55E" }}>{editSuccess}</div>}
        <div style={{ display:"flex",gap:10 }}>
          <button onClick={onClose} style={{ flex:1,background:"#1E293B",border:"none",color:"#94A3B8",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13 }}>Cancelar</button>
          <button onClick={handleSave} disabled={loading} style={{ flex:2,background:"#22C55E",border:"none",color:"#0F172A",padding:"11px",borderRadius:8,cursor:loading?"not-allowed":"pointer",fontSize:13,fontWeight:700 }}>
            {loading ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function AdminEntryModal({ open, onClose, onEnter }) {
  const [adminPwd, setAdminPwd] = useState("");
  const [adminPwdErr, setAdminPwdErr] = useState("");

  useEffect(() => { if (open) { setAdminPwd(""); setAdminPwdErr(""); } }, [open]);

  function handleSubmit() {
    // Restaura a lógica do componente original de exigir "admin@keepi"
    if (adminPwd !== "admin@keepi") { setAdminPwdErr("Senha de administrador incorreta."); return; }
    onClose();
    onEnter();
  }

  return (
    <Modal open={open} onClose={onClose} maxWidth={360}>
      <div style={{ textAlign:"center",marginBottom:20 }}>
        <div style={{ width:48,height:48,borderRadius:14,background:"#A855F720",border:"1px solid #A855F744",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 12px" }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#A855F7" strokeWidth="2" strokeLinecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        </div>
        <h3 style={{ margin:"0 0 6px",fontSize:16,fontWeight:700 }}>Acesso Administrador</h3>
        <p style={{ margin:0,fontSize:12,color:"#64748B" }}>Digite a senha especial de administrador</p>
        <p style={{ margin:"6px 0 0",fontSize:11,color:"#475569" }}>Senha padrão: <span style={{color:"#A855F7",fontFamily:"monospace"}}>admin@keepi</span></p>
      </div>
      <Field label="Senha de admin">
        <input type="password" value={adminPwd} onChange={e=>setAdminPwd(e.target.value)} placeholder="••••••••" style={inputStyle} autoFocus
          onKeyDown={e=>e.key==="Enter"&&handleSubmit()} />
      </Field>
      {adminPwdErr && <div style={{ background:"#2D1B1B",border:"1px solid #7F1D1D",borderRadius:8,padding:"8px 12px",fontSize:12,color:"#F87171",marginTop:10 }}>{adminPwdErr}</div>}
      <div style={{ display:"flex",gap:10,marginTop:16 }}>
        <button onClick={onClose} style={{ flex:1,background:"#1E293B",border:"none",color:"#94A3B8",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13 }}>Cancelar</button>
        <button onClick={handleSubmit} style={{ flex:2,background:"#A855F7",border:"none",color:"#fff",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:700 }}>Entrar</button>
      </div>
    </Modal>
  );
}

function AdminPanel({ currentUser, onClose }) {
  const [profiles, setProfiles] = useState([]);
  const [viewingProfile, setViewingProfile] = useState(null);
  const [userContracts, setUserContracts] = useState([]);
  const [loadingContracts, setLoadingContracts] = useState(false);
  const [loadingProfiles, setLoadingProfiles] = useState(true);

  useEffect(() => {
    fetchAllProfiles()
      .then(setProfiles)
      .catch(console.error)
      .finally(() => setLoadingProfiles(false));
  }, []);

  async function viewUser(profile) {
    setViewingProfile(profile);
    setLoadingContracts(true);
    try {
      const contracts = await fetchContractsForUser(profile.id);
      setUserContracts(contracts);
    } catch (e) { console.error(e); }
    setLoadingContracts(false);
  }

  async function handleToggleAdmin(profile) {
    try {
      await toggleAdminFlag(profile.id, profile.is_admin);
      setProfiles(prev => prev.map(p => p.id === profile.id ? { ...p, is_admin: !p.is_admin } : p));
    } catch (e) { console.error(e); }
  }

  const totalValue = (c) => (c.capex || 0) + (c.opex || 0) * (c.term || 0);

  if (viewingProfile) {
    const totalSold = userContracts.reduce((a,c) => a + totalValue(c), 0);
    return (
      <div style={{ minHeight:"100vh",background:"#0F172A",color:"#F1F5F9",fontFamily:"'DM Sans','Segoe UI',sans-serif" }}>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap');html,body{margin:0;padding:0;background-color:#0F172A;}*{box-sizing:border-box}`}</style>
        <header style={{ padding:"0 24px",height:54,display:"flex",alignItems:"center",justifyContent:"space-between",borderBottom:"1px solid #1E293B",background:"rgba(17,24,39,0.95)",position:"sticky",top:0,zIndex:50,gap:8 }}>
          <div style={{ display:"flex",alignItems:"center",gap:10 }}>
            <button onClick={() => setViewingProfile(null)} style={{ background:"#1E293B",border:"1px solid #334155",borderRadius:8,color:"#94A3B8",padding:"6px 12px",cursor:"pointer",fontSize:12 }}>← Voltar</button>
            <span style={{ fontWeight:700,fontSize:15 }}>Base de <span style={{ color:"#A855F7" }}>{viewingProfile.username}</span></span>
          </div>
          <div style={{ display:"flex",alignItems:"center",gap:8 }}>
            <div style={{ width:8,height:8,borderRadius:"50%",background:"#A855F7",boxShadow:"0 0 10px #A855F788" }} />
            <span style={{ fontWeight:700,fontSize:15 }}>KeePI Admin</span>
          </div>
        </header>
        <div style={{ padding:"22px 24px",maxWidth:940,margin:"0 auto" }}>
          <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:11,marginBottom:18 }}>
            <KpiCard label="Contratos" value={userContracts.length} color="#A855F7" />
            <KpiCard label="Total Vendido" value={fmt(totalSold)} color="#3B82F6" />
            <KpiCard label="Ticket Médio" value={fmt(userContracts.length?totalSold/userContracts.length:0)} color="#F97316" />
          </div>
          {loadingContracts ? (
            <div style={{ textAlign:"center",padding:40,color:"#475569" }}>Carregando contratos...</div>
          ) : userContracts.length === 0 ? (
            <div style={{ textAlign:"center",padding:40,color:"#475569" }}>Nenhum contrato cadastrado por este usuário.</div>
          ) : (
            <div style={{ background:"#111827",borderRadius:12,border:"1px solid #1E293B",overflow:"hidden" }}>
              <div style={{ padding:"13px 18px",borderBottom:"1px solid #1E293B" }}>
                <span style={{ fontWeight:600,fontSize:14 }}>Contratos ({userContracts.length})</span>
              </div>
              <div style={{ overflowX:"auto" }}>
                <table style={{ width:"100%",borderCollapse:"collapse",fontSize:13,minWidth:500 }}>
                  <thead>
                    <tr style={{ borderBottom:"1px solid #1E293B" }}>
                      {["Nome","Data","CAPEX","OPEX/mês","Prazo","Valor Total","Comissão (R$)"].map(h => (
                        <th key={h} style={{ padding:"10px 14px",textAlign:"left",color:"#64748B",fontWeight:500,fontSize:10,textTransform:"uppercase",letterSpacing:"0.06em",whiteSpace:"nowrap" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {userContracts.map(c => (
                      <tr key={c.id} style={{ borderBottom:"1px solid #0F172A" }}>
                        <td style={{ padding:"11px 14px",fontWeight:500 }}>{c.name}</td>
                        <td style={{ padding:"11px 14px",color:"#64748B",fontSize:12 }}>{c.date}</td>
                        <td style={{ padding:"11px 14px",fontFamily:"'Space Mono',monospace",fontSize:12 }}>{fmt(c.capex)}</td>
                        <td style={{ padding:"11px 14px",fontFamily:"'Space Mono',monospace",fontSize:12 }}>{fmt(c.opex)}</td>
                        <td style={{ padding:"11px 14px",color:"#64748B",fontSize:12 }}>{c.term}m</td>
                        <td style={{ padding:"11px 14px",fontFamily:"'Space Mono',monospace",color:"#3B82F6",fontSize:12 }}>{fmt(totalValue(c))}</td>
                        <td style={{ padding:"11px 14px",fontFamily:"'Space Mono',monospace",color:"#EAB308",fontSize:12 }}>{fmt(c.commission||0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight:"100vh",background:"#0F172A",color:"#F1F5F9",fontFamily:"'DM Sans','Segoe UI',sans-serif" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap');html,body{margin:0;padding:0;background-color:#0F172A;}*{box-sizing:border-box}input:focus{border-color:#A855F7!important;box-shadow:0 0 0 3px rgba(168,85,247,.12);outline:none}`}</style>
      <header style={{ padding:"0 24px",height:54,display:"flex",alignItems:"center",justifyContent:"space-between",borderBottom:"1px solid #1E293B",background:"rgba(17,24,39,0.95)",position:"sticky",top:0,zIndex:50,gap:8 }}>
        <div style={{ display:"flex",alignItems:"center",gap:10 }}>
          <div style={{ width:8,height:8,borderRadius:"50%",background:"#A855F7",boxShadow:"0 0 10px #A855F788" }} />
          <span style={{ fontWeight:700,fontSize:15,letterSpacing:"-0.02em" }}>KeePI</span>
          <span style={{ fontSize:11,background:"#A855F720",color:"#A855F7",border:"1px solid #A855F744",borderRadius:6,padding:"2px 8px",fontWeight:700 }}>ADMIN</span>
        </div>
        <nav style={{ display:"flex",gap:4 }}>
          <button style={{ background:"#1E293B",border:"none",color:"#F1F5F9",padding:"6px 14px",borderRadius:8,cursor:"default",fontSize:13,fontWeight:500 }}>Usuários</button>
        </nav>
        <button onClick={onClose} style={{ background:"#1E293B",border:"1px solid #334155",borderRadius:8,color:"#94A3B8",padding:"6px 14px",cursor:"pointer",fontSize:12 }}>← Voltar ao app</button>
      </header>

      <div style={{ padding:"22px 24px",maxWidth:940,margin:"0 auto" }}>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:11,marginBottom:20 }}>
          <KpiCard label="Usuários cadastrados" value={profiles.length} color="#A855F7" />
          <KpiCard label="Admins" value={profiles.filter(p=>p.is_admin).length} color="#F97316" />
        </div>
        <div style={{ background:"#111827",borderRadius:12,border:"1px solid #1E293B",overflow:"hidden" }}>
          <div style={{ padding:"13px 18px",borderBottom:"1px solid #1E293B" }}>
            <span style={{ fontWeight:600,fontSize:14 }}>Todos os Usuários</span>
          </div>
          {loadingProfiles ? (
            <p style={{ padding:24,color:"#475569",fontSize:13 }}>Carregando usuários...</p>
          ) : profiles.length === 0 ? (
            <p style={{ padding:24,color:"#475569",fontSize:13 }}>Nenhum usuário encontrado.</p>
          ) : (
            <div style={{ overflowX:"auto" }}>
              <table style={{ width:"100%",borderCollapse:"collapse",fontSize:13,minWidth:500 }}>
                <thead>
                  <tr style={{ borderBottom:"1px solid #1E293B" }}>
                    {["Usuário","Cadastro","Admin","Ações"].map(h=>(
                      <th key={h} style={{ padding:"10px 14px",textAlign:"left",color:"#64748B",fontWeight:500,fontSize:10,textTransform:"uppercase",letterSpacing:"0.06em",whiteSpace:"nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {profiles.map((profile) => {
                    const isSelf = profile.id === currentUser.id;
                    return (
                      <tr key={profile.id} style={{ borderBottom:"1px solid #0F172A" }}>
                        <td style={{ padding:"11px 14px",fontWeight:600 }}>
                          {profile.username || profile.id}
                          {isSelf && <span style={{ marginLeft:6,fontSize:9,background:"#22C55E22",color:"#22C55E",border:"1px solid #22C55E44",borderRadius:4,padding:"1px 5px" }}>VOCÊ</span>}
                        </td>
                        <td style={{ padding:"11px 14px",color:"#64748B",fontSize:11 }}>{profile.created_at ? new Date(profile.created_at).toLocaleDateString("pt-BR") : "—"}</td>
                        <td style={{ padding:"11px 14px" }}>
                          <button onClick={() => handleToggleAdmin(profile)} style={{ padding:"3px 10px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600,background:profile.is_admin?"#A855F720":"#1E293B",color:profile.is_admin?"#A855F7":"#475569",border:`1px solid ${profile.is_admin?"#A855F744":"#1E293B"}` }}>
                            {profile.is_admin ? "✓ Admin" : "Tornar admin"}
                          </button>
                        </td>
                        <td style={{ padding:"11px 14px" }}>
                          <button onClick={() => viewUser(profile)} style={{ background:"#1E293B",border:"1px solid #334155",borderRadius:6,color:"#94A3B8",padding:"4px 10px",cursor:"pointer",fontSize:11 }}>
                            Ver base →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ImportModal({ open, onClose, onImport, existingContracts }) {
  const [step, setStep] = useState("tutorial");
  const [csvText, setCsvText] = useState("");
  const [parsed, setParsed] = useState([]);
  const [errors, setErrors] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [removedDups, setRemovedDups] = useState(new Set());
  const fileRef = useRef();

  function resetModal() { setStep("tutorial"); setCsvText(""); setParsed([]); setErrors([]); setDuplicates([]); setRemovedDups(new Set()); }
  function handleClose() { resetModal(); onClose(); }

  function findDuplicates(rows) {
    const dupIndices = [];
    rows.forEach((row, i) => {
      const isDup = existingContracts.some(c => c.name === row.name && c.date === row.date && c.capex === row.capex && c.opex === row.opex && c.term === row.term);
      if (isDup) dupIndices.push(i);
    });
    return dupIndices;
  }

  function parseCSV(text) {
    const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter(l => l.trim() !== "");
    if (lines.length < 2) return { rows: [], errs: [{ line: null, field: null, raw: null, reason: "Arquivo vazio ou sem linhas de dados além do cabeçalho." }] };
    const sep = lines[0].includes(";") ? ";" : ",";
    const normalise = (s) => s.trim().replace(/^\uFEFF/, "").replace(/^"|"$/g, "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const rawHeader = lines[0].split(sep).map(normalise);
    const ALIASES = {
      title:       ["contrato","nome","name","title"],
      capex:       ["capex"],
      opex:        ["opex"],
      term_months: ["prazo","prazo_meses","term","term_months","meses"],
      date:        ["data","date"],
      commission:  ["comissao","comissão","commission","comissao_r$","comissão_r$"],
    };
    const colIndex = {};
    for (const [field, aliases] of Object.entries(ALIASES)) {
      colIndex[field] = rawHeader.findIndex(h => aliases.includes(h));
    }
    const REQUIRED = ["title","capex","opex","term_months","date"];
    const DISPLAY = { title:"Contrato", capex:"Capex", opex:"Opex", term_months:"Prazo", date:"Data" };
    const missingErrs = [];
    for (const field of REQUIRED) {
      if (colIndex[field] === -1) missingErrs.push({ line:null, field, raw:null, reason:`Coluna obrigatória não encontrada: "${DISPLAY[field]}"` });
    }
    if (missingErrs.length) return { rows: [], errs: missingErrs };

    function splitLine(line) {
      const cells = []; let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { inQ = !inQ; continue; }
        if (ch === sep && !inQ) { cells.push(cur.trim()); cur = ""; continue; }
        cur += ch;
      }
      cells.push(cur.trim());
      return cells;
    }

    const validRows = [], rowErrors = [];
    lines.slice(1).forEach((line, li) => {
      const lineNum = li + 2;
      const cols = splitLine(line);
      const get = (field) => (colIndex[field] !== -1 ? (cols[colIndex[field]] ?? "").trim() : "");
      const lineErrs = [];

      const rawTitle = get("title");
      if (!rawTitle) lineErrs.push({ line: lineNum, field: "Contrato", raw: rawTitle, reason: "Nome do contrato não pode ser vazio" });

      let capex;
      const rawCapex = get("capex");
      try { capex = parseCurrencyStrict(rawCapex); if (capex < 0) throw new Error("Valor negativo"); }
      catch (e) { lineErrs.push({ line: lineNum, field: "Capex", raw: rawCapex, reason: e.message }); }

      let opex;
      const rawOpex = get("opex");
      try { opex = parseCurrencyStrict(rawOpex); if (opex < 0) throw new Error("Valor negativo"); }
      catch (e) { lineErrs.push({ line: lineNum, field: "Opex", raw: rawOpex, reason: e.message }); }

      let term_months;
      const rawTerm = get("term_months");
      const parsedTerm = parseInt(rawTerm.replace(/\D/g, ""), 10);
      if (!rawTerm) lineErrs.push({ line: lineNum, field: "Prazo", raw: rawTerm, reason: "Prazo não pode ser vazio" });
      else if (!Number.isInteger(parsedTerm) || parsedTerm <= 0) lineErrs.push({ line: lineNum, field: "Prazo", raw: rawTerm, reason: `Prazo deve ser inteiro positivo: "${rawTerm}"` });
      else term_months = parsedTerm;

      let date;
      const rawDate = get("date");
      try { date = parseDate(rawDate); }
      catch (e) { lineErrs.push({ line: lineNum, field: "Data", raw: rawDate, reason: e.message }); }

      let commission = 0;
      const rawCommission = get("commission");
      if (rawCommission !== "") {
        try { commission = parseCurrencyOptional(rawCommission); }
        catch (e) { lineErrs.push({ line: lineNum, field: "Comissão", raw: rawCommission, reason: `${e.message} (opcional — deixe vazia para R$ 0,00)` }); }
      }

      if (lineErrs.length > 0) { rowErrors.push(...lineErrs); return; }
      validRows.push({ id: Date.now() + li + Math.random(), name: rawTitle, capex, opex, term: term_months, date, commission, total_value: capex + (opex * term_months) });
    });
    return { rows: validRows, errs: rowErrors };
  }

  function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => setCsvText(ev.target.result);
    reader.readAsText(file, "UTF-8");
  }

  function doPreview() {
    const { rows, errs } = parseCSV(csvText);
    setParsed(rows); setErrors(errs);
    const dups = findDuplicates(rows);
    setDuplicates(dups); setRemovedDups(new Set());
    setStep("preview");
  }

  function doImport() { onImport(parsed.filter((_, i) => !removedDups.has(i))); setStep("done"); }
  function toggleRemoveDup(idx) { setRemovedDups(prev => { const next = new Set(prev); if (next.has(idx)) next.delete(idx); else next.add(idx); return next; }); }

  const finalCount = parsed.filter((_, i) => !removedDups.has(i)).length;
  const stepList = [["tutorial","1. Tutorial"],["paste","2. Arquivo"],["preview","3. Prévia"],["done","4. Pronto"]];
  const stepColor = { tutorial:"#3B82F6", paste:"#EAB308", preview:"#A855F7", done:"#22C55E" };

  return (
    <Modal open={open} onClose={handleClose} maxWidth={600}>
      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:18 }}>
        <div>
          <h3 style={{ margin:0,fontSize:16,fontWeight:700 }}>Importar Planilha CSV</h3>
          <p style={{ margin:"3px 0 0",fontSize:12,color:"#64748B" }}>Adicione múltiplos contratos de uma vez</p>
        </div>
        <button onClick={handleClose} style={{ background:"none",border:"none",color:"#64748B",fontSize:18,cursor:"pointer" }}>✕</button>
      </div>
      <div style={{ display:"flex",gap:5,marginBottom:20,flexWrap:"wrap" }}>
        {stepList.map(([s,l]) => (
          <div key={s} style={{ flex:1,minWidth:60,padding:"6px 4px",borderRadius:6,textAlign:"center",fontSize:10,fontWeight:step===s?700:400,background:step===s?`${stepColor[s]}20`:"#1E293B",color:step===s?stepColor[s]:"#475569",border:`1px solid ${step===s?stepColor[s]+"55":"#1E293B"}`,transition:"all 0.2s" }}>{l}</div>
        ))}
      </div>

      {step === "tutorial" && (
        <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
          <div style={{ background:"#0F172A",borderRadius:10,padding:16,border:"1px solid #1E293B" }}>
            <p style={{ margin:"0 0 10px",fontSize:12,color:"#94A3B8",fontWeight:600 }}>Colunas do CSV</p>
            <div style={{ overflowX:"auto" }}>
              <table style={{ width:"100%",borderCollapse:"collapse",fontSize:11 }}>
                <thead><tr>{["Coluna","Tipo","Obrigatória","Exemplo"].map(h=><th key={h} style={{ padding:"7px 10px",background:"#1E293B",color:"#64748B",textAlign:"left",fontWeight:600 }}>{h}</th>)}</tr></thead>
                <tbody>
                  {[["Contrato","Texto","Sim","Prefeitura de SP"],["Capex","Moeda (R$)","Sim","150000,00"],["Opex","Moeda/mês (R$)","Sim","8000,00"],["Prazo","Número inteiro","Sim","24"],["Data","DD/MM/AAAA","Sim","15/03/2025"],["Comissão","Moeda (R$)","Não","5000,00 ou vazio"]].map(([c,t,req,e],i)=>(
                    <tr key={i} style={{ borderBottom:"1px solid #1E293B" }}>
                      <td style={{ padding:"7px 10px",color:"#3B82F6",fontFamily:"'Space Mono',monospace",fontSize:10 }}>{c}</td>
                      <td style={{ padding:"7px 10px",color:"#94A3B8" }}>{t}</td>
                      <td style={{ padding:"7px 10px",color:req==="Sim"?"#F1F5F9":"#64748B",fontWeight:req==="Sim"?600:400 }}>{req}</td>
                      <td style={{ padding:"7px 10px",color:"#64748B",fontFamily:"'Space Mono',monospace",fontSize:10 }}>{e}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div style={{ background:"#0F172A",borderRadius:10,padding:16,border:"1px solid #1E293B" }}>
            <p style={{ margin:"0 0 8px",fontSize:12,color:"#94A3B8",fontWeight:600 }}>Exemplo de arquivo válido</p>
            <pre style={{ margin:0,fontSize:10,color:"#22C55E",background:"#080F1C",padding:"10px 12px",borderRadius:6,overflowX:"auto",lineHeight:1.9,fontFamily:"'Space Mono',monospace" }}>{`Contrato;Capex;Opex;Prazo;Data;Comissão\nPrefeitura de SP;150.000,00;8.000,00;24;15/03/2025;5.000,00\nBanco Itaú;0,00;12.000,00;12;01/04/2025;\nPetrobras;250.000,00;15.000,00;36;20/05/2025;12.000,00`}</pre>
          </div>
          <div style={{ background:"#0D1A0A",borderRadius:10,padding:14,border:"1px solid #22C55E33" }}>
            <p style={{ margin:0,fontSize:11,color:"#94A3B8",lineHeight:1.9 }}>
              <span style={{ color:"#22C55E",fontWeight:700 }}>✓</span> Separador: vírgula <code style={{color:"#EAB308"}}>,</code> ou ponto-e-vírgula <code style={{color:"#EAB308"}}>;</code><br/>
              <span style={{ color:"#22C55E",fontWeight:700 }}>✓</span> Moeda: <code style={{color:"#EAB308"}}>7.384,38</code> — ponto de milhar, vírgula decimal<br/>
              <span style={{ color:"#22C55E",fontWeight:700 }}>✓</span> Data: obrigatória no formato <code style={{color:"#EAB308"}}>DD/MM/AAAA</code><br/>
              <span style={{ color:"#22C55E",fontWeight:700 }}>✓</span> Comissão: <b>opcional</b> — se vazia ou ausente, será R$ 0,00<br/>
              <span style={{ color:"#22C55E",fontWeight:700 }}>✓</span> Detecção de duplicatas: contratos repetidos serão sinalizados<br/>
              <span style={{ color:"#F87171",fontWeight:700 }}>✗</span> Linhas com erro <b>não são importadas</b>
            </p>
          </div>
          <button onClick={() => setStep("paste")} style={{ background:"#3B82F6",border:"none",color:"#fff",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:700 }}>Entendi, próximo →</button>
        </div>
      )}

      {step === "paste" && (
        <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
          <div onClick={() => fileRef.current?.click()} style={{ border:"2px dashed #334155",borderRadius:10,padding:"22px 16px",textAlign:"center",cursor:"pointer",transition:"border-color 0.2s",background:"#0F172A" }}
            onMouseEnter={e=>e.currentTarget.style.borderColor="#3B82F6"}
            onMouseLeave={e=>e.currentTarget.style.borderColor="#334155"}
            onDragOver={e=>{e.preventDefault();e.currentTarget.style.borderColor="#3B82F6"}}
            onDrop={e=>{e.preventDefault();e.currentTarget.style.borderColor="#334155";const file=e.dataTransfer.files[0];if(!file)return;const reader=new FileReader();reader.onload=ev=>setCsvText(ev.target.result);reader.readAsText(file,"UTF-8");}}>
            <p style={{ margin:0,fontSize:13,color:"#94A3B8",fontWeight:600 }}>Clique para selecionar .csv</p>
            <p style={{ margin:"3px 0 0",fontSize:11,color:"#475569" }}>ou arraste e solte aqui</p>
            <input ref={fileRef} type="file" accept=".csv,.txt" style={{ display:"none" }} onChange={handleFile} />
          </div>
          <div style={{ display:"flex",alignItems:"center",gap:10 }}>
            <div style={{ flex:1,height:1,background:"#1E293B" }} />
            <span style={{ fontSize:11,color:"#475569" }}>ou cole abaixo</span>
            <div style={{ flex:1,height:1,background:"#1E293B" }} />
          </div>
          <textarea value={csvText} onChange={e=>setCsvText(e.target.value)} rows={6}
            placeholder={"Contrato;Capex;Opex;Prazo;Data;Comissão\nPrefeitura de SP;150.000,00;8.000,00;24;15/03/2025;5.000,00"}
            style={{ ...inputStyle,resize:"vertical",fontFamily:"'Space Mono',monospace",fontSize:11,lineHeight:1.8 }} />
          <div style={{ display:"flex",gap:10 }}>
            <button onClick={() => setStep("tutorial")} style={{ flex:1,background:"#1E293B",border:"none",color:"#94A3B8",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13 }}>← Voltar</button>
            <button onClick={doPreview} disabled={!csvText.trim()} style={{ flex:2,background:csvText.trim()?"#EAB308":"#1E293B",border:"none",color:csvText.trim()?"#0F172A":"#475569",padding:"11px",borderRadius:8,cursor:csvText.trim()?"pointer":"not-allowed",fontSize:13,fontWeight:700 }}>Visualizar →</button>
          </div>
        </div>
      )}

      {step === "preview" && (
        <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
          {errors.length > 0 && (
            <div style={{ background:"#2D1B1B",border:"1px solid #7F1D1D",borderRadius:10,padding:14 }}>
              <p style={{ margin:"0 0 8px",fontSize:12,fontWeight:700,color:"#F87171" }}>⚠ {errors.length} erro(s) encontrado(s) — linhas ignoradas</p>
              <div style={{ maxHeight:120,overflowY:"auto",display:"flex",flexDirection:"column",gap:4 }}>
                {errors.map((e,i) => (
                  <p key={i} style={{ margin:0,fontSize:11,color:"#FCA5A5",fontFamily:"'Space Mono',monospace" }}>
                    {e.line?`Linha ${e.line}`:"—"}{e.field?` · ${e.field}`:""}:{" "}{e.reason}{e.raw?` (recebido: "${e.raw}")`:""}
                  </p>
                ))}
              </div>
            </div>
          )}
          {duplicates.length > 0 && (
            <div style={{ background:"#1A1500",border:"1px solid #EAB30844",borderRadius:10,padding:14 }}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6 }}>
                <p style={{ margin:0,fontSize:12,fontWeight:700,color:"#EAB308" }}>⚠ {duplicates.length} duplicata(s) detectada(s)</p>
                <button onClick={() => setRemovedDups(new Set(duplicates))} style={{ background:"#EAB30820",border:"1px solid #EAB30844",color:"#EAB308",padding:"3px 10px",borderRadius:6,cursor:"pointer",fontSize:10,fontWeight:700 }}>Remover todas</button>
              </div>
              <p style={{ margin:0,fontSize:11,color:"#94A3B8" }}>Contratos idênticos já existem. Clique nos itens abaixo para incluir/excluir.</p>
            </div>
          )}
          {parsed.length === 0 ? (
            <p style={{ color:"#475569",fontSize:13,textAlign:"center",padding:"20px 0" }}>Nenhuma linha válida encontrada.</p>
          ) : (
            <>
              <p style={{ margin:0,fontSize:12,color:"#94A3B8" }}>{finalCount} de {parsed.length} contrato(s) serão importados</p>
              <div style={{ maxHeight:240,overflowY:"auto",display:"flex",flexDirection:"column",gap:6 }}>
                {parsed.map((r,i) => {
                  const isDup = duplicates.includes(i);
                  const isRemoved = removedDups.has(i);
                  return (
                    <div key={i} onClick={isDup ? () => toggleRemoveDup(i) : undefined}
                      style={{ background:isRemoved?"#0F172A":isDup?"#1A1500":"#0F172A",border:`1px solid ${isRemoved?"#1E293B":isDup?"#EAB30844":"#1E293B"}`,borderRadius:8,padding:"10px 14px",cursor:isDup?"pointer":"default",opacity:isRemoved?0.4:1,transition:"all 0.2s" }}>
                      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:6 }}>
                        <div>
                          <p style={{ margin:0,fontSize:13,fontWeight:600 }}>{r.name}</p>
                          <p style={{ margin:"2px 0 0",fontSize:11,color:"#64748B" }}>{r.date} · {r.term}m · Comissão: {fmt(r.commission)}</p>
                        </div>
                        <div style={{ textAlign:"right" }}>
                          <p style={{ margin:0,fontSize:12,fontFamily:"'Space Mono',monospace",color:"#3B82F6" }}>{fmt(r.total_value)}</p>
                          {isDup && <span style={{ fontSize:10,color:isRemoved?"#475569":"#EAB308",fontWeight:600 }}>{isRemoved?"Excluída ✕":"Duplicata ↩"}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <div style={{ display:"flex",gap:10 }}>
            <button onClick={() => setStep("paste")} style={{ flex:1,background:"#1E293B",border:"none",color:"#94A3B8",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13 }}>← Voltar</button>
            <button onClick={doImport} disabled={finalCount===0} style={{ flex:2,background:finalCount>0?"#22C55E":"#1E293B",border:"none",color:finalCount>0?"#0F172A":"#475569",padding:"11px",borderRadius:8,cursor:finalCount>0?"pointer":"not-allowed",fontSize:13,fontWeight:700 }}>
              Importar {finalCount} contrato{finalCount!==1?"s":""}
            </button>
          </div>
        </div>
      )}

      {step === "done" && (
        <div style={{ textAlign:"center",padding:"20px 0" }}>
          <div style={{ fontSize:48,marginBottom:16 }}>✅</div>
          <h3 style={{ margin:"0 0 8px",fontSize:18,fontWeight:700 }}>Importado com sucesso!</h3>
          <p style={{ color:"#64748B",fontSize:13,margin:"0 0 24px" }}>Os contratos foram adicionados à sua base.</p>
          <button onClick={handleClose} style={{ background:"#22C55E",border:"none",color:"#0F172A",padding:"12px 28px",borderRadius:8,cursor:"pointer",fontSize:14,fontWeight:700 }}>Concluir</button>
        </div>
      )}
    </Modal>
  );
}

const ALL_PERIODS = ["Mês","Trimestre","Ano","Todo período","Personalizado"];

function PeriodFilter({ value, onChange, valState, onValChange, customRangeState, onCustomRangeChange, allDatesRange, yearList }) {
    return (
      <div style={{ display:"flex",gap:6,alignItems:"flex-start",flexWrap:"wrap" }}>
        <div style={{ display:"flex",background:"#111827",borderRadius:8,border:"1px solid #1E293B",overflow:"hidden",flexShrink:0,flexWrap:"wrap" }}>
          {ALL_PERIODS.map(p => (
            <button key={p} onClick={() => onChange(p)} style={{ background:value===p?"#3B82F6":"transparent",border:"none",color:value===p?"#fff":"#64748B",padding:"7px 12px",cursor:"pointer",fontSize:11,fontWeight:600,transition:"all 0.2s",whiteSpace:"nowrap" }}>{p}</button>
          ))}
        </div>
        {value === "Mês" && <>
          <select value={valState.month} onChange={e=>onValChange(v=>({...v,month:+e.target.value}))} style={{...inputStyle,width:"auto"}}>
            {MONTHS.map((m,i)=><option key={i} value={i}>{m}</option>)}
          </select>
          <select value={valState.year} onChange={e=>onValChange(v=>({...v,year:+e.target.value}))} style={{...inputStyle,width:"auto"}}>
            {yearList.map(y=><option key={y}>{y}</option>)}
          </select>
        </>}
        {value === "Trimestre" && <>
          <select value={valState.quarter} onChange={e=>onValChange(v=>({...v,quarter:+e.target.value}))} style={{...inputStyle,width:"auto"}}>
            {QUARTERS.map((q,i)=><option key={i} value={i}>{q}</option>)}
          </select>
          <select value={valState.year} onChange={e=>onValChange(v=>({...v,year:+e.target.value}))} style={{...inputStyle,width:"auto"}}>
            {yearList.map(y=><option key={y}>{y}</option>)}
          </select>
        </>}
        {value === "Ano" && (
          <select value={valState.year} onChange={e=>onValChange(v=>({...v,year:+e.target.value}))} style={{...inputStyle,width:"auto"}}>
            {yearList.map(y=><option key={y}>{y}</option>)}
          </select>
        )}
        {value === "Personalizado" && (
          <div style={{ display:"flex",alignItems:"center",gap:8,flexWrap:"wrap" }}>
            <div style={{ display:"flex",alignItems:"center",gap:6 }}>
              <span style={{ fontSize:11,color:"#64748B",fontWeight:600 }}>De</span>
              <input type="date" value={customRangeState.start} 
                onChange={e=>onCustomRangeChange(r=>({...r,start:e.target.value}))} 
                /* Removemos o onClick para você poder clicar nos números e digitar normalmente! */
                /* Aumentamos a largura para 145px e forçamos o calendário claro (light) */
                style={{...inputStyle, width:145, colorScheme:"light", cursor:"text", fontFamily:"'Space Mono',monospace"}} />
            </div>
            <div style={{ display:"flex",alignItems:"center",gap:6 }}>
              <span style={{ fontSize:11,color:"#64748B",fontWeight:600 }}>até</span>
              <input type="date" value={customRangeState.end} 
                onChange={e=>onCustomRangeChange(r=>({...r,end:e.target.value}))} 
                style={{...inputStyle, width:145, colorScheme:"light", cursor:"text", fontFamily:"'Space Mono',monospace"}} />
            </div>
          </div>
        )}
        {value === "Todo período" && allDatesRange?.start && (
          <span style={{ fontSize:11,color:"#64748B",padding:"8px 10px",background:"#111827",borderRadius:8,border:"1px solid #1E293B" }}>
            {allDatesRange.start} → {allDatesRange.end}
          </span>
        )}
      </div>
    );
  }

function InsightWidget({ id, title, sub, allContracts, yearList, defaultPeriod = "Todo período", renderContent }) {
  const storageKey = `keepi_widget_${id}`;
  // Busca a memória salva ou usa vazio
  const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");

  const [period, setPeriod] = useState(saved.period || defaultPeriod);
  const [periodVal, setPeriodVal] = useState(saved.periodVal || { month: new Date().getMonth(), quarter: Math.floor(new Date().getMonth()/3), year: new Date().getFullYear() });
  const [customRange, setCustomRange] = useState(saved.customRange || { start: today(), end: today() });

  // Toda vez que você mudar o filtro, ele salva silenciosamente no seu navegador
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify({ period, periodVal, customRange }));
  }, [period, periodVal, customRange, storageKey]);

  const localFiltered = useMemo(() => {
    return allContracts.filter(c => {
      const d = new Date(c.date + "T12:00:00");
      const y = d.getFullYear(), m = d.getMonth(), q = Math.floor(m/3);
      if (period === "Mês")         return y === periodVal.year && m === periodVal.month;
      if (period === "Trimestre")   return y === periodVal.year && q === periodVal.quarter;
      if (period === "Ano")         return y === periodVal.year;
      if (period === "Todo período") return true;
      if (period === "Personalizado") {
        const ds = customRange.start, de = customRange.end;
        if (!ds || !de) return true;
        return c.date >= ds && c.date <= de;
      }
      return true;
    });
  }, [allContracts, period, periodVal, customRange]);

  return (
    <div style={{ background:"#111827", borderRadius:12, border:"1px solid #1E293B", padding:22, display:"flex", flexDirection:"column", gap:16, flex:1, minWidth:320 }}>
      {/* Cabeçalho do Widget com Filtro Embutido */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", flexWrap:"wrap", gap:14 }}>
        <div>
          <h3 style={{ margin:"0 0 4px", fontSize:14, fontWeight:700, color:"#F1F5F9" }}>{title}</h3>
          <p style={{ margin:0, fontSize:11, color:"#64748B" }}>{sub}</p>
        </div>
        {/* Renderiza o filtro com tamanho reduzido para não engolir o layout */}
        <div style={{ transform: "scale(0.9)", transformOrigin: "top right" }}>
          {PeriodFilter({ value: period, onChange: setPeriod, valState: periodVal, onValChange: setPeriodVal, customRangeState: customRange, onCustomRangeChange: setCustomRange, allDatesRange: {start:null, end:null}, yearList: yearList })}
        </div>
      </div>
      
      {/* Renderiza o miolo (o gráfico) injetando a lista filtrada */}
      <div style={{ flex:1, display:"flex", flexDirection:"column", justifyContent:"center" }}>
        {renderContent(localFiltered, period, periodVal)}
      </div>
    </div>
  );
}

function QualidadeReceitaContent({ localData, lPeriod, lPeriodVal }) {
  const [viewMode, setViewMode] = useState("combined");
  const [hiddenOpex, setHiddenOpex] = useState(false);
  const [hiddenCapex, setHiddenCapex] = useState(false);
  const [hiddenTotal, setHiddenTotal] = useState(false);

  const totalValue = (c) => (c.capex||0) + (c.opex||0) * (c.term||0);
  const opexTotal = localData.reduce((a,c) => a + (c.opex||0), 0);
  const capexTotal = localData.reduce((a,c) => a + (c.capex||0), 0);
  const tcvTotal = localData.reduce((a,c) => a + totalValue(c), 0);
  
  const buckets = {};
  
  // PREENCHIMENTO DA RÉGUA DE TEMPO (Evita gráficos espremidos e datas fora de ordem)
  if (lPeriod === "Ano") {
    for (let i=0; i<12; i++) buckets[i] = { label: MONTHS[i], opex:0, capex:0, total:0 };
  } else if (lPeriod === "Trimestre") {
    const start = (lPeriodVal?.quarter || 0) * 3;
    for (let i=0; i<3; i++) buckets[start+i] = { label: MONTHS[start+i], opex:0, capex:0, total:0 };
  } else if (lPeriod === "Todo período" || lPeriod === "Personalizado") {
    if (localData.length > 0) {
      const dates = localData.map(c => new Date(c.date + "T12:00:00"));
      const minD = new Date(Math.min(...dates));
      const maxD = new Date(Math.max(...dates));
      const diff = (maxD.getFullYear() - minD.getFullYear()) * 12 + (maxD.getMonth() - minD.getMonth());
      if (diff > 1) { // Só preenche se o intervalo for maior que 1 mês
        let curr = new Date(minD.getFullYear(), minD.getMonth(), 1);
        const end = new Date(maxD.getFullYear(), maxD.getMonth(), 1);
        while (curr <= end) {
          const k = `${curr.getFullYear()}-${String(curr.getMonth()+1).padStart(2,'0')}`;
          buckets[k] = { label: `${MONTHS[curr.getMonth()]} ${String(curr.getFullYear()).slice(2)}`, opex:0, capex:0, total:0 };
          curr.setMonth(curr.getMonth() + 1);
        }
      }
    }
  }

  // POPULANDO COM OS DADOS REAIS
  localData.forEach(c => {
    const d = new Date(c.date + "T12:00:00"); let k, label;
    if (lPeriod === "Mês") { k = d.getDate(); label = `Dia ${k}`; }
    else if (lPeriod === "Trimestre" || lPeriod === "Ano") { k = d.getMonth(); label = MONTHS[k]; }
    else { k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; label = `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; }
    
    if (!buckets[k]) buckets[k] = { label, opex:0, capex:0, total:0 };
    buckets[k].opex += (c.opex||0); buckets[k].capex += (c.capex||0); buckets[k].total += totalValue(c);
  });

  const sortRule = (a, b) => (lPeriod.includes("Todo") || lPeriod === "Personalizado") ? a.localeCompare(b) : Number(a) - Number(b);
  const chartData = Object.keys(buckets).sort(sortRule).map(k => buckets[k]);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20, marginTop:10, flex: 1, width: "100%" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", flexWrap:"wrap", gap:16 }}>
        <div style={{ display:"flex", gap:12, flexWrap:"wrap", flex: 1 }}>
          <div style={{ flex:1, minWidth:120, background:"#0F172A", padding:"12px 16px", borderRadius:8, border:"1px solid #22C55E33" }}>
            <p style={{ margin:"0 0 4px", fontSize:10, color:"#64748B", textTransform:"uppercase" }}>OPEX</p>
            <p style={{ margin:0, fontSize:20, fontFamily:"monospace", fontWeight:700, color:"#22C55E" }}>{fmt(opexTotal)}</p>
          </div>
          <div style={{ flex:1, minWidth:120, background:"#0F172A", padding:"12px 16px", borderRadius:8, border:"1px solid #EAB30833" }}>
            <p style={{ margin:"0 0 4px", fontSize:10, color:"#64748B", textTransform:"uppercase" }}>CAPEX</p>
            <p style={{ margin:0, fontSize:20, fontFamily:"monospace", fontWeight:700, color:"#EAB308" }}>{fmt(capexTotal)}</p>
          </div>
          <div style={{ flex:1, minWidth:120, background:"#0F172A", padding:"12px 16px", borderRadius:8, border:"1px solid #3B82F633" }}>
            <p style={{ margin:"0 0 4px", fontSize:10, color:"#64748B", textTransform:"uppercase" }}>TCV</p>
            <p style={{ margin:0, fontSize:20, fontFamily:"monospace", fontWeight:700, color:"#3B82F6" }}>{fmt(tcvTotal)}</p>
          </div>
        </div>
        <div style={{ display:"flex",background:"#1E293B",borderRadius:8,border:"1px solid #334155",overflow:"hidden",padding:3 }}>
          {[["combined","Juntos"],["separated","Separados"]].map(([m,l]) => (
            <button key={m} onClick={() => setViewMode(m)} style={{ background:viewMode===m?"#3B82F6":"transparent",border:"none",color:viewMode===m?"#fff":"#94A3B8",padding:"6px 14px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600,transition:"all 0.2s" }}>{l}</button>
          ))}
        </div>
      </div>

      {viewMode === "combined" ? (
        <div style={{ width: "100%" }}>
          <MultiLineChart data={chartData} lines={[{ key:'total', name:'TCV', color:'#3B82F6' }, { key:'opex', name:'OPEX', color:'#22C55E' }, { key:'capex', name:'CAPEX', color:'#EAB308' }]} height={280} />
        </div>
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:16, width: "100%" }}>
          
          {hiddenOpex ? (
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",background:"#0F172A",padding:"10px 16px",borderRadius:8,border:"1px solid #1E293B" }}>
              <div style={{ display:"flex", alignItems:"center", gap: 10 }}><div style={{ width:8, height:8, borderRadius:2, background:"#22C55E" }} /><span style={{ fontSize:12,color:"#64748B", fontWeight:600 }}>Evolução de OPEX</span></div>
              <button onClick={() => setHiddenOpex(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"6px 14px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600 }}>Mostrar</button>
            </div>
          ) : (
            <div style={{ background:"#0F172A", padding:"16px 20px", borderRadius:8, border:"1px solid #22C55E33", width:"100%" }}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
                <span style={{ fontSize:12,color:"#F1F5F9",fontWeight:700,display:"flex",alignItems:"center",gap:8 }}><div style={{ width:8, height:8, borderRadius:2, background:"#22C55E" }} /> Evolução de OPEX</span>
                <button onClick={() => setHiddenOpex(true)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"5px 12px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600,display:"flex",alignItems:"center",gap:6 }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg> Minimizar</button>
              </div>
              <MultiLineChart data={chartData} lines={[{ key:'opex', name:'OPEX', color:'#22C55E' }]} height={180} />
            </div>
          )}

          {hiddenCapex ? (
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",background:"#0F172A",padding:"10px 16px",borderRadius:8,border:"1px solid #1E293B" }}>
              <div style={{ display:"flex", alignItems:"center", gap: 10 }}><div style={{ width:8, height:8, borderRadius:2, background:"#EAB308" }} /><span style={{ fontSize:12,color:"#64748B", fontWeight:600 }}>Evolução de CAPEX</span></div>
              <button onClick={() => setHiddenCapex(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"6px 14px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600 }}>Mostrar</button>
            </div>
          ) : (
            <div style={{ background:"#0F172A", padding:"16px 20px", borderRadius:8, border:"1px solid #EAB30833", width:"100%" }}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
                <span style={{ fontSize:12,color:"#F1F5F9",fontWeight:700,display:"flex",alignItems:"center",gap:8 }}><div style={{ width:8, height:8, borderRadius:2, background:"#EAB308" }} /> Evolução de CAPEX</span>
                <button onClick={() => setHiddenCapex(true)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"5px 12px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600,display:"flex",alignItems:"center",gap:6 }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg> Minimizar</button>
              </div>
              <MultiLineChart data={chartData} lines={[{ key:'capex', name:'CAPEX', color:'#EAB308' }]} height={180} />
            </div>
          )}

          {hiddenTotal ? (
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%",background:"#0F172A",padding:"10px 16px",borderRadius:8,border:"1px solid #1E293B" }}>
              <div style={{ display:"flex", alignItems:"center", gap: 10 }}><div style={{ width:8, height:8, borderRadius:2, background:"#3B82F6" }} /><span style={{ fontSize:12,color:"#64748B", fontWeight:600 }}>Evolução de TCV</span></div>
              <button onClick={() => setHiddenTotal(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"6px 14px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600 }}>Mostrar</button>
            </div>
          ) : (
            <div style={{ background:"#0F172A", padding:"16px 20px", borderRadius:8, border:"1px solid #3B82F633", width:"100%" }}>
              <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
                <span style={{ fontSize:12,color:"#F1F5F9",fontWeight:700,display:"flex",alignItems:"center",gap:8 }}><div style={{ width:8, height:8, borderRadius:2, background:"#3B82F6" }} /> Evolução de TCV</span>
                <button onClick={() => setHiddenTotal(true)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"5px 12px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600,display:"flex",alignItems:"center",gap:6 }}><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg> Minimizar</button>
              </div>
              <MultiLineChart data={chartData} lines={[{ key:'total', name:'TCV', color:'#3B82F6' }]} height={180} />
            </div>
          )}
        </div>
      )}
      <p style={{ fontSize:11, color:"#64748B", lineHeight:1.6, margin: 0, background:"#1E293B33", padding:"10px 12px", borderRadius:6 }}>
        <b>Leitura rápida:</b> Você trouxe <b>{fmt(opexTotal)}</b> de receita recorrente para o caixa mensal e <b>{fmt(capexTotal)}</b> de taxas únicas, que no prazo dos contratos se transformará em <b>{fmt(tcvTotal)}</b> de faturamento total.
      </p>
    </div>
  );
}

// --- NOVO: Componente Independente da Evolução de Comissões ---
function EvolucaoComissoesContent({ localData, lPeriod, lPeriodVal, totalValue }) {
  // O estado que controla a visibilidade da linha de Receita Líquida
  const [hiddenNetRev, setHiddenNetRev] = useState(false);

  const buckets = {};
  if (lPeriod === "Ano") {
    for (let i=0; i<12; i++) buckets[i] = { label: MONTHS[i], comm:0, netRev:0 };
  } else if (lPeriod === "Trimestre") {
    const start = (lPeriodVal?.quarter || 0) * 3;
    for (let i=0; i<3; i++) buckets[start+i] = { label: MONTHS[start+i], comm:0, netRev:0 };
  } else if (lPeriod === "Todo período" || lPeriod === "Personalizado") {
    let minD, maxD;
    if (lPeriod === "Personalizado" && lPeriodVal?.start && lPeriodVal?.end) {
      minD = new Date(lPeriodVal.start + "T12:00:00");
      maxD = new Date(lPeriodVal.end + "T12:00:00");
    } else if (localData.length > 0) {
      const dates = localData.map(c => new Date(c.date + "T12:00:00"));
      minD = new Date(Math.min(...dates));
      maxD = new Date(Math.max(...dates));
    }
    if (minD && maxD) {
      const diff = (maxD.getFullYear() - minD.getFullYear()) * 12 + (maxD.getMonth() - minD.getMonth());
      if (diff > 0) {
        let curr = new Date(minD.getFullYear(), minD.getMonth(), 1);
        const end = new Date(maxD.getFullYear(), maxD.getMonth(), 1);
        while (curr <= end) {
          const k = `${curr.getFullYear()}-${String(curr.getMonth()+1).padStart(2,'0')}`;
          buckets[k] = { label: `${MONTHS[curr.getMonth()]} ${String(curr.getFullYear()).slice(2)}`, comm:0, netRev:0 };
          curr.setMonth(curr.getMonth() + 1);
        }
      }
    }
  }

  localData.forEach(c => {
    const d = new Date(c.date + "T12:00:00"); let k, label;
    if (lPeriod === "Mês") { k = d.getDate(); label = `Dia ${k}`; }
    else if (lPeriod === "Trimestre" || lPeriod === "Ano") { k = d.getMonth(); label = MONTHS[k]; }
    else { k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; label = `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; }
    if (!buckets[k]) buckets[k] = { label, comm: 0, netRev: 0 };
    const comm = c.commission || 0;
    const tv = totalValue(c);
    buckets[k].comm += comm;
    buckets[k].netRev += Math.max(tv - comm, 0);
  });

  if (Object.keys(buckets).length === 0) return <p style={{color:"#475569", fontSize:12}}>Sem dados.</p>;

  const sortRule = (a, b) => (lPeriod.includes("Todo") || lPeriod === "Personalizado") ? a.localeCompare(b) : Number(a) - Number(b);
  const chartData = Object.keys(buckets).sort(sortRule).map(k => buckets[k]);
  const totalComm = localData.reduce((a,c) => a + (c.commission||0), 0);

  // MÁGICA: Se estiver oculto, passa só a linha amarela. Se não, passa as duas!
  const activeLines = hiddenNetRev 
    ? [{ key: 'comm', name: 'Comissão', color: '#EAB308' }] 
    : [{ key: 'netRev', name: 'Receita Líquida', color: '#3B82F6' }, { key: 'comm', name: 'Comissão', color: '#EAB308' }];

  return (
    <div style={{ display:"flex", flexDirection:"column", flex: 1, width: "100%", position: "relative" }}>
      
      {/* Container superior com o Card e o Botão Ocultar/Mostrar */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", width: "100%", zIndex: 10, position: "relative" }}>
        <div style={{ background:"#0F172A", padding:"8px 12px", borderRadius:8, border:"1px solid #EAB30833", display:"inline-block" }}>
          <p style={{ margin:"0 0 2px", fontSize:10, color:"#64748B", textTransform:"uppercase" }}>Total em Comissões</p>
          <p style={{ margin:0, fontSize:18, fontFamily:"monospace", fontWeight:700, color:"#EAB308" }}>{fmt(totalComm)}</p>
        </div>
        
        {/* O Botão de Alternância */}
        <button onClick={() => setHiddenNetRev(!hiddenNetRev)} style={{ background:"#1E293B",border:"1px solid #334155",color:hiddenNetRev?"#EAB308":"#94A3B8",padding:"6px 12px",borderRadius:6,cursor:"pointer",fontSize:11,fontWeight:600,transition:"all 0.2s", display:"flex", alignItems:"center", gap:6 }}>
          {hiddenNetRev ? "Mostrar Receita Líquida" : "Ocultar Receita Líquida"}
        </button>
      </div>
      
      {/* O Gráfico */}
      <div style={{ width: "100%", transform: "translateY(-25px)" }}>
        <MultiLineChart 
          data={chartData} 
          lines={activeLines} 
          height={320} 
          axisFontSize={22}
          axisColor="#F1F5F9"
        />
      </div>
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

function MainApp({ user, onLogout, onUserUpdate, onEnterAdmin, isAdmin }) {
  const userId = user.id;
  const username = user.user_metadata?.username || user.email || "Usuário";

  // Estados principais
  const [screen, setScreen] = useState("dashboard");
  const [contracts, setContracts] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editId, setEditId] = useState(null);

  // --- ESTADOS DA LINHA RÁPIDA ---
  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [quickName, setQuickName] = useState("");

  // ... (mantenha os que já existem)

  // --- ESTADOS E LÓGICA DE ORDENAÇÃO DA TABELA ---
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'desc' });

  function handleSort(key, defaultDir) {
    setSortConfig(prev => {
      // Se clicou na MESMA coluna que já está ativa
      if (prev.key === key) {
        // Passo 2: Se estava na direção inicial, inverte
        if (prev.direction === defaultDir) {
          return { key, direction: defaultDir === 'asc' ? 'desc' : 'asc' };
        }
        // Passo 3: Se já inverteu, o terceiro clique "desliga" a ordenação (volta pro mais recente)
        return { key: null, direction: 'desc' };
      }
      // Passo 1: Nova coluna clicada, aplica a direção padrão dela
      return { key, direction: defaultDir };
    });
  }
  // ---------------------------------------------------------

  // ----------------------------------------------

  // Função que passa o foco para o próximo campo da tabela
  const triggerNext = useCallback((currentId, currentField) => {
    const fields = ["name", "date", "capex", "opex", "term", "commission"];
    const idx = fields.indexOf(currentField);
    if (idx < fields.length - 1) {
      const nextId = `cell-${currentId}-${fields[idx+1]}`;
      document.getElementById(nextId)?.dispatchEvent(new Event('force-edit'));
    }
  }, []);

  // Salva o Nome inicial e já aciona a data do novo contrato
  async function submitQuickAdd() {
    if (!quickName.trim()) { setIsQuickAdding(false); return; } // Se cancelou ou deixou vazio, só fecha
    const payload = { name: quickName.trim(), date: today(), capex: 0, opex: 0, term: 12, commission: 0 };
    try {
      const inserted = await insertContract(userId, payload);
      setContracts(prev => [inserted, ...prev]);
      setIsQuickAdding(false);
      setQuickName("");
      // Após 100ms (tempo pro React desenhar a linha nova), foca no campo de DATA
      setTimeout(() => triggerNext(inserted.id, "name"), 100);
    } catch (e) { console.error("Erro no quick add:", e); }
  }
  // ------------------------------

  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showAdminEntry, setShowAdminEntry] = useState(false);

  // Estados de Dashboard / Filtros
  const [period, setPeriod] = useState("Todo período");
  const [periodVal, setPeriodVal] = useState(() => { const n = new Date(); return { month: n.getMonth(), quarter: Math.floor(n.getMonth()/3), year: n.getFullYear() }; });
  const [customRange, setCustomRange] = useState({ start: today(), end: today() });
  const [kpiHidden, setKpiHidden] = useState({});

  // Estados de Metas
  const [metaTotal, setMetaTotal] = useState(2000000);
  const [metaOpex, setMetaOpex] = useState(1000000);
  const [metaCapex, setMetaCapex] = useState(500000);
  const [editingMetaTotal, setEditingMetaTotal] = useState(false);
  const [editingMetaOpex, setEditingMetaOpex] = useState(false);
  const [editingMetaCapex, setEditingMetaCapex] = useState(false);
  const [metaHiddenTotal, setMetaHiddenTotal] = useState(false);
  const [metaHiddenOpex, setMetaHiddenOpex] = useState(false);
  const [metaHiddenCapex, setMetaHiddenCapex] = useState(false);
  const [metaViewMode, setMetaViewMode] = useState("separate");

  // Estados de Insights
  const [insightsPeriod, setInsightsPeriod] = useState("Ano");
  const [insightsPeriodVal, setInsightsPeriodVal] = useState(() => { const n = new Date(); return { year: n.getFullYear(), month: n.getMonth(), quarter: Math.floor(n.getMonth()/3) }; });
  const [insightsCustomRange, setInsightsCustomRange] = useState({ start: today(), end: today() });

  // ── HOOKS unconditionally ──
  const metaInput = useCurrencyInput(metaTotal);
  const metaOInput = useCurrencyInput(metaOpex);
  const metaCInput = useCurrencyInput(metaCapex);

  const capexInput = useCurrencyInput(0);
  const opexInput  = useCurrencyInput(0);
  const commInput  = useCurrencyInput(0);

  const [form, setForm] = useState({ name:"", date:today(), term:12 });
  const [isMobile, setIsMobile] = useState(() => { try { return window.innerWidth < 640; } catch { return false; } });

  // ── Sincronizar UI de moedas após fetch / changes ──
  useEffect(() => { metaInput.setValue(metaTotal); }, [metaTotal]);
  useEffect(() => { metaOInput.setValue(metaOpex); }, [metaOpex]);
  useEffect(() => { metaCInput.setValue(metaCapex); }, [metaCapex]);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  // ── Hydration Supabase ──
  useEffect(() => {
    async function hydrate() {
      setLoadingData(true);
      try {
        const [contractsData, prefs] = await Promise.all([
          fetchContracts(userId),
          fetchPreferences(userId),
        ]);
        setContracts(contractsData);
        if (prefs.period) setPeriod(prefs.period);
        if (prefs.periodVal) setPeriodVal(prefs.periodVal);
        if (prefs.customRange) setCustomRange(prefs.customRange);
        if (prefs.kpiHidden) setKpiHidden(prefs.kpiHidden);
        if (prefs.metaTotal != null) setMetaTotal(prefs.metaTotal);
        if (prefs.metaOpex != null) setMetaOpex(prefs.metaOpex);
        if (prefs.metaCapex != null) setMetaCapex(prefs.metaCapex);
        if (prefs.metaHiddenTotal != null) setMetaHiddenTotal(prefs.metaHiddenTotal);
        if (prefs.metaHiddenOpex != null) setMetaHiddenOpex(prefs.metaHiddenOpex);
        if (prefs.metaHiddenCapex != null) setMetaHiddenCapex(prefs.metaHiddenCapex);
        if (prefs.metaViewMode) setMetaViewMode(prefs.metaViewMode);
        if (prefs.insightsPeriod) setInsightsPeriod(prefs.insightsPeriod);
        if (prefs.insightsPeriodVal) setInsightsPeriodVal(prefs.insightsPeriodVal);
        if (prefs.insightsCustomRange) setInsightsCustomRange(prefs.insightsCustomRange);
      } catch (e) { console.error("Hydrate error:", e); }
      setLoadingData(false);
    }
    hydrate();
  }, [userId]);

  // ── Persist preferences Supabase ──
  const prefsToSave = useMemo(() => ({
    period, periodVal, customRange, kpiHidden,
    metaTotal, metaOpex, metaCapex,
    metaHiddenTotal, metaHiddenOpex, metaHiddenCapex,
    metaViewMode, insightsPeriod, insightsPeriodVal, insightsCustomRange,
  }), [period, periodVal, customRange, kpiHidden, metaTotal, metaOpex, metaCapex, metaHiddenTotal, metaHiddenOpex, metaHiddenCapex, metaViewMode, insightsPeriod, insightsPeriodVal, insightsCustomRange]);

  useEffect(() => {
    if (loadingData) return;
    const timer = setTimeout(() => { savePreferences(userId, prefsToSave).catch(console.error); }, 800);
    return () => clearTimeout(timer);
  }, [prefsToSave, loadingData, userId]);

  const allDatesRange = useMemo(() => {
    if (contracts.length === 0) return { start: null, end: null };
    const dates = contracts.map(c => c.date).sort();
    return { start: dates[0], end: dates[dates.length - 1] };
  }, [contracts]);

  const yearList = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const contractYears = contracts.map(c => new Date(c.date+"T12:00:00").getFullYear());
    const minYear = contractYears.length ? Math.min(...contractYears) : currentYear - 2;
    const maxYear = Math.max(currentYear + 1, ...contractYears);
    const years = [];
    for (let y = minYear; y <= maxYear; y++) years.push(y);
    return years;
  }, [contracts]);

  const filtered = useMemo(() => {
    return contracts.filter(c => {
      const d = new Date(c.date + "T12:00:00");
      const y = d.getFullYear(), m = d.getMonth(), q = Math.floor(m/3);
      if (period === "Mês")         return y === periodVal.year && m === periodVal.month;
      if (period === "Trimestre")   return y === periodVal.year && q === periodVal.quarter;
      if (period === "Ano")         return y === periodVal.year;
      if (period === "Todo período") return true;
      if (period === "Personalizado") {
        const ds = customRange.start, de = customRange.end;
        if (!ds || !de) return true;
        return c.date >= ds && c.date <= de;
      }
      return true;
    });
  }, [contracts, period, periodVal, customRange]);

  // ── Funções de Cálculo e Filtros (useMemos) ──
  const totalValue = useCallback((c) => (c.capex||0) + (c.opex||0) * (c.term||0), []);
  const commissionVal = useCallback((c) => c.commission || 0, []);
  const commPctOf = useCallback((c) => totalValue(c) ? (commissionVal(c)/totalValue(c))*100 : 0, [totalValue, commissionVal]);

  // Essa variável 'sortedFiltered' é quem vai alimentar a tabela agora, em vez da 'filtered'
  const sortedFiltered = useMemo(() => {
    let sortableItems = [...filtered];
    if (!sortConfig.key) return sortableItems;

    sortableItems.sort((a, b) => {
      let valA, valB;
      if (sortConfig.key === 'totalValue') { valA = totalValue(a); valB = totalValue(b); }
      else if (sortConfig.key === 'commPct') { valA = commPctOf(a); valB = commPctOf(b); }
      else { valA = a[sortConfig.key]; valB = b[sortConfig.key]; }

      if (sortConfig.key === 'name') {
        const strA = String(valA || "").toLowerCase();
        const strB = String(valB || "").toLowerCase();
        return sortConfig.direction === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
      }
      
      if (sortConfig.key === 'date') {
        const dateA = String(valA || "");
        const dateB = String(valB || "");
        return sortConfig.direction === 'desc' 
          ? (dateB > dateA ? 1 : dateB < dateA ? -1 : 0)
          : (dateA > dateB ? 1 : dateA < dateB ? -1 : 0);
      }

      const numA = Number(valA) || 0;
      const numB = Number(valB) || 0;
      return sortConfig.direction === 'desc' ? numB - numA : numA - numB;
    });

    return sortableItems;
  }, [filtered, sortConfig, totalValue, commPctOf]);
  // ---------------------------------------------------------

  const totalSold    = filtered.reduce((a,c) => a + totalValue(c), 0);
  const totalCapex   = filtered.reduce((a,c) => a + (c.capex||0), 0);
  const totalOpex    = filtered.reduce((a,c) => a + (c.opex||0), 0);
  const totalComm    = filtered.reduce((a,c) => a + commissionVal(c), 0);
  const commPct      = totalSold ? (totalComm / totalSold) * 100 : 0;
  const ticketMedio  = filtered.length ? totalSold / filtered.length : 0;

  const dashboardTrend = useMemo(() => {
    // 1. Agrupa o que de fato tem venda
    const buckets = {};
    filtered.forEach(c => {
      const d = new Date(c.date + "T12:00:00");
      let k;
      if (period === "Mês") k = d.getDate();
      else if (period === "Trimestre" || period === "Ano") k = d.getMonth();
      else k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      buckets[k] = (buckets[k] || 0) + totalValue(c);
    });

    // 2. Cria a linha do tempo perfeita baseada no filtro selecionado
    const trendData = [];
    if (period === "Mês") {
      const days = new Date(periodVal.year, periodVal.month + 1, 0).getDate();
      for (let i = 1; i <= days; i++) trendData.push(buckets[i] || 0); // Todos os dias do mês
    } 
    else if (period === "Trimestre") {
      const start = periodVal.quarter * 3;
      for (let i = 0; i < 3; i++) trendData.push(buckets[start + i] || 0); // 3 meses
    } 
    else if (period === "Ano") {
      for (let i = 0; i < 12; i++) trendData.push(buckets[i] || 0); // 12 meses
    } 
    else {
      // Todo período ou Personalizado: Cria os meses do menor ao maior
      if (filtered.length === 0) return [0,0];
      const dates = filtered.map(c => new Date(c.date + "T12:00:00"));
      const minDate = new Date(Math.min(...dates));
      const maxDate = new Date(Math.max(...dates));
      
      let curr = new Date(minDate.getFullYear(), minDate.getMonth(), 1);
      const end = new Date(maxDate.getFullYear(), maxDate.getMonth(), 1);
      
      while (curr <= end) {
        const k = `${curr.getFullYear()}-${String(curr.getMonth() + 1).padStart(2, '0')}`;
        trendData.push(buckets[k] || 0);
        curr.setMonth(curr.getMonth() + 1);
      }
    }
    
    if (trendData.length === 1) return [trendData[0], trendData[0]];
    return trendData.length > 0 ? trendData : [0, 0];
  }, [filtered, period, periodVal, totalValue]);

    
  const insightsFiltered = useMemo(() => {
    return contracts.filter(c => {
      const d = new Date(c.date + "T12:00:00");
      const y = d.getFullYear(), m = d.getMonth(), q = Math.floor(m/3);
      if (insightsPeriod === "Mês")         return y === insightsPeriodVal.year && m === insightsPeriodVal.month;
      if (insightsPeriod === "Trimestre")   return y === insightsPeriodVal.year && q === insightsPeriodVal.quarter;
      if (insightsPeriod === "Ano")         return y === insightsPeriodVal.year;
      if (insightsPeriod === "Todo período") return true;
      if (insightsPeriod === "Personalizado") {
        const ds = insightsCustomRange.start, de = insightsCustomRange.end;
        if (!ds || !de) return true;
        return c.date >= ds && c.date <= de;
      }
      return true;
    });
  }, [contracts, insightsPeriod, insightsPeriodVal, insightsCustomRange]);

  const insightsData = useMemo(() => {
    const bm = {};
    insightsFiltered.forEach(c => {
      const d = new Date(c.date + "T12:00:00");
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      if (!bm[k]) bm[k] = { year: d.getFullYear(), month: d.getMonth(), sold:0, comm:0, count:0, capex:0, opex:0 };
      bm[k].sold  += totalValue(c);
      bm[k].comm  += commissionVal(c);
      bm[k].count += 1;
      bm[k].capex += c.capex||0;
      bm[k].opex  += c.opex||0;
    });
    if (insightsPeriod === "Todo período" || insightsPeriod === "Personalizado") {
      return Object.values(bm).sort((a,b) => a.year!==b.year?a.year-b.year:a.month-b.month).map(d => ({
        label: `${MONTHS[d.month]}/${String(d.year).slice(2)}`,
        sold: d.sold, comm: d.comm, count: d.count, capex: d.capex, opex: d.opex,
        ticket: d.count ? d.sold/d.count : 0
      }));
    }
    const year = insightsPeriodVal.year;
    return Array.from({length:12}, (_,i) => {
      const k = `${year}-${i}`;
      return { label: MONTHS[i], sold: bm[k]?.sold||0, comm: bm[k]?.comm||0, count: bm[k]?.count||0, capex: bm[k]?.capex||0, opex: bm[k]?.opex||0, ticket: bm[k]?.count?(bm[k].sold/bm[k].count):0 };
    });
  }, [insightsFiltered, insightsPeriod, insightsPeriodVal, totalValue, commissionVal]);

  const ranked     = [...filtered].sort((a,b) => totalValue(b) - totalValue(a));
  const top3Months = [...insightsData].filter(d => d.sold > 0).sort((a,b) => b.sold - a.sold).slice(0,3);

  const yrSold   = insightsFiltered.reduce((a,c) => a+totalValue(c), 0);
  const yrComm   = insightsFiltered.reduce((a,c) => a+commissionVal(c), 0);
  const yrTicket = insightsFiltered.length ? yrSold/insightsFiltered.length : 0;

  const periodLabel = useMemo(() => {
    if (period === "Todo período") {
      if (!allDatesRange.start) return "Todo período";
      return `${allDatesRange.start} → ${allDatesRange.end}`;
    }
    if (period === "Personalizado") return `${customRange.start} → ${customRange.end}`;
    if (period === "Mês") return `${MONTHS[periodVal.month]}/${periodVal.year}`;
    if (period === "Trimestre") return `${QUARTERS[periodVal.quarter]} ${periodVal.year}`;
    return String(periodVal.year);
  }, [period, periodVal, customRange, allDatesRange]);

  const insightsPeriodLabel = useMemo(() => {
    if (insightsPeriod === "Todo período") return allDatesRange.start ? `${allDatesRange.start} → ${allDatesRange.end}` : "Todo período";
    if (insightsPeriod === "Personalizado") return `${insightsCustomRange.start} → ${insightsCustomRange.end}`;
    if (insightsPeriod === "Mês") return `${MONTHS[insightsPeriodVal.month]}/${insightsPeriodVal.year}`;
    if (insightsPeriod === "Trimestre") return `${QUARTERS[insightsPeriodVal.quarter]} ${insightsPeriodVal.year}`;
    return String(insightsPeriodVal.year);
  }, [insightsPeriod, insightsPeriodVal, insightsCustomRange, allDatesRange]);

  // ── Ações CRUD ──
  async function submitContract() {
    if (!form.name.trim()) return;
    const payload = { name: form.name.trim(), date: form.date, capex: capexInput.value, opex: opexInput.value, term: parseInt(form.term)||12, commission: commInput.value };
    try {
      if (editId) {
        await updateContract(userId, editId, payload);
        setContracts(prev => prev.map(x => x.id === editId ? { ...x, ...payload } : x));
        setEditId(null);
      } else {
        const inserted = await insertContract(userId, payload);
        setContracts(prev => [inserted, ...prev]);
      }
    } catch (e) { console.error("submitContract error:", e); }
    resetForm(); setShowModal(false);
  }

  function resetForm() { setForm({ name:"", date:today(), term:12 }); capexInput.reset(); opexInput.reset(); commInput.reset(); }

  function openEdit(c) {
    setEditId(c.id);
    setForm({ name:c.name, date:c.date, term:c.term });
    capexInput.setValue(c.capex); opexInput.setValue(c.opex); commInput.setValue(c.commission||0);
    setShowModal(true);
  }

  async function deleteContract(id) {
    try {
      await deleteContractDB(userId, id);
      setContracts(prev => prev.filter(c => c.id !== id));
    } catch (e) { console.error("deleteContract error:", e); }
  }

  async function updateInline(id, field, value) {
    try {
      await updateContract(userId, id, { [field]: value });
      setContracts(prev => prev.map(c => c.id === id ? { ...c, [field]: value } : c));
    } catch (e) { console.error("updateInline error:", e); }
  }

  async function handleImport(rows) {
    try {
      const inserted = await bulkInsertContracts(userId, rows);
      setContracts(prev => [...inserted, ...prev]);
    } catch (e) { console.error("handleImport error:", e); }
  }

  function toggleKpi(key) { setKpiHidden(prev => ({ ...prev, [key]: !prev[key] })); }

  function KpiCardHideable({ id, label, value, sub, color, spark }) {
    const hidden = kpiHidden[id];
    return (
      <div style={{ background:"#111827",borderRadius:12,padding:"16px 18px",border:"1px solid #1E293B",display:"flex",flexDirection:"column",gap:5,position:"relative",overflow:"hidden",minWidth:0 }}>
        <div style={{ position:"absolute",top:0,left:0,width:3,height:"100%",background:color,borderRadius:"12px 0 0 12px" }} />
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center" }}>
          <span style={{ fontSize:10,color:"#64748B",letterSpacing:"0.08em",textTransform:"uppercase" }}>{label}</span>
          <button onClick={() => toggleKpi(id)} title={hidden?"Mostrar":"Ocultar"} style={{ background:"none",border:"none",cursor:"pointer",color:"#334155",fontSize:12,lineHeight:1,padding:"2px 4px",borderRadius:4,transition:"color 0.2s" }}
            onMouseEnter={e=>e.currentTarget.style.color="#64748B"}
            onMouseLeave={e=>e.currentTarget.style.color="#334155"}>
            <EyeIcon open={!hidden} />
          </button>
        </div>
        <span style={{ fontSize:18,fontWeight:700,color:"#F1F5F9",fontFamily:"'Space Mono',monospace",filter:hidden?"blur(10px)":"none",transition:"filter 0.3s",userSelect:hidden?"none":"auto",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{value}</span>
        {/* Container do gráfico levemente mais alto (40px) e largo (60%) */}
        <div style={{ display:"flex",justifyContent:"flex-start",alignItems:"flex-end",gap:10, minHeight: 40, marginTop: 4 }}>
          {spark && (
            <div style={{ width: "60%", height: 36, flexShrink: 0 }}>
              <Sparkline data={spark} color={color} />
            </div>
          )}
          {sub && <span style={{ fontSize:11,color:"#64748B",filter:hidden?"blur(8px)":"none",transition:"filter 0.3s", whiteSpace:"nowrap", marginBottom: 2 }}>{sub}</span>}
        </div>
      </div>
    );
}

  // ── WAIT FOR HYDRATION ──
  if (loadingData) {
    return (
      <div style={{ minHeight:"100vh",background:"#0F172A",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:16 }}>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap');html,body{margin:0;padding:0;background-color:#0F172A;}*{box-sizing:border-box}`}</style>
        <div style={{ width:36,height:36,borderRadius:10,background:"linear-gradient(135deg,#22C55E,#16A34A)",display:"flex",alignItems:"center",justifyContent:"center" }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        </div>
        <p style={{ color:"#64748B",fontFamily:"'DM Sans',sans-serif",fontSize:14 }}>Carregando seus dados...</p>
      </div>
    );
  }

  return (
    <div style={{ minHeight:"100vh",background:"#0F172A",color:"#F1F5F9",fontFamily:"'DM Sans','Segoe UI',sans-serif",display:"flex",flexDirection:"column" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap');
        html, body { margin: 0; padding: 0; background-color: #0F172A; }
        *{box-sizing:border-box}
        ::-webkit-scrollbar{width:5px;height:5px}
        ::-webkit-scrollbar-track{background:#0F172A}
        ::-webkit-scrollbar-thumb{background:#1E293B;border-radius:3px}
        input:focus,textarea:focus,select:focus{border-color:#3B82F6!important;box-shadow:0 0 0 3px rgba(59,130,246,.12);outline:none}
        input[type="date"]::-webkit-calendar-picker-indicator{filter:invert(1) brightness(2);cursor:pointer;opacity:0.7}
        .row-hover:hover{background:#161F30!important}
        .del-btn{opacity:0;transition:opacity .2s}
        .row-hover:hover .del-btn{opacity:1}
        select option{background:#111827;color:#F1F5F9}
        .meta-menu-btn:hover{background:#1E293B!important}
        @media(max-width:1024px){
          .responsive-grid-kpis{grid-template-columns:1fr 1fr!important}
        }
        @media(max-width:639px){
          .responsive-grid-kpis{grid-template-columns:1fr!important}
          .responsive-meta-flex{flex-direction:column!important}
          .responsive-meta-gauge{flex:none!important;width:100%!important;display:flex;justify-content:center}
          .responsive-insights-2col{grid-template-columns:1fr!important}
        }
      `}</style>

      {/* Nav */}
      <header style={{ padding:"0 24px",height:54,display:"flex",alignItems:"center",justifyContent:"space-between",borderBottom:"1px solid #1E293B",background:"rgba(17,24,39,0.92)",backdropFilter:"blur(10px)",position:"sticky",top:0,zIndex:50,gap:8 }}>
        <div style={{ display:"flex",alignItems:"center",gap:10,flexShrink:0 }}>
          <div style={{ width:8,height:8,borderRadius:"50%",background:"#22C55E",boxShadow:"0 0 10px #22C55E88" }} />
          <span style={{ fontWeight:700,fontSize:15,letterSpacing:"-0.02em" }}>KeePI</span>
        </div>
        <nav style={{ display:"flex",gap:4 }}>
          {[["dashboard","Dashboard"],["insights","Insights"]].map(([id,label]) => (
            <button key={id} onClick={() => setScreen(id)} style={{ background:screen===id?"#1E293B":"transparent",border:"none",color:screen===id?"#F1F5F9":"#64748B",padding:"6px 14px",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:500,transition:"all 0.2s",whiteSpace:"nowrap" }}>{label}</button>
          ))}
        </nav>
        <div style={{ display:"flex",alignItems:"center",gap:8,flexShrink:0 }}>
          <button onClick={() => setShowImport(true)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"6px 12px",borderRadius:8,cursor:"pointer",fontSize:12,fontWeight:500,display:"flex",alignItems:"center",gap:6,transition:"all 0.2s",whiteSpace:"nowrap" }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
            {!isMobile && "Importar CSV"}
          </button>
          <UserMenu username={username} onLogout={onLogout} onOpenEdit={() => setShowEditProfile(true)} onOpenAdmin={() => setShowAdminEntry(true)} isAdmin={isAdmin} />
        </div>
      </header>

      {/* Container principal centralizado e com limite de largura */}
      <div style={{ flex:1,padding:"22px 24px 88px",width:"100%",maxWidth:1280,margin:"0 auto" }}>

        {/* ═══════════════ DASHBOARD ═══════════════ */}
        {screen === "dashboard" && (
          <div style={{ display:"flex",flexDirection:"column",gap:18 }}>

            {/* Period filter chamado como função para não perder o foco */}
            {PeriodFilter({
              value: period, onChange: setPeriod,
              valState: periodVal, onValChange: setPeriodVal,
              customRangeState: customRange, onCustomRangeChange: setCustomRange,
              allDatesRange: allDatesRange,
              yearList: yearList
            })}

            {/* KPIs Consolidados (Tudo na mesma linha) */}
            <div>
              <p style={{ margin:"0 0 8px",fontSize:11,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.08em",fontWeight:700 }}>Visão Geral</p>
              <div className="responsive-grid-kpis" style={{ display:"grid",gridTemplateColumns:"2.2fr 1fr 1.4fr 1.6fr 1fr",gap:12 }}>
                <KpiCardHideable id="totalSold"  label="Total Vendido"  value={fmt(totalSold)}  color="#3B82F6" spark={dashboardTrend} />
                <KpiCardHideable id="contracts"  label="Contratos"      value={filtered.length} sub={`${contracts.length} no total`} color="#22C55E" />
                <KpiCardHideable id="ticket"     label="Ticket Médio"   value={fmt(ticketMedio)} sub="receita ÷ contratos" color="#F97316" />
                <KpiCardHideable id="commission" label="Comissão Total" value={fmt(totalComm)}  color="#EAB308" />
                <KpiCardHideable id="commPct"    label="% Comissão"     value={fmtPct(commPct)} sub="sobre valor" color="#A855F7" />
              </div>
            </div>

            {/* ── Metas ── */}
            <div style={{ display:"flex",flexDirection:"column",gap:16 }}>
              {/* Meta header + view toggle */}
              <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8 }}>
                <p style={{ margin:0,fontSize:11,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.08em",fontWeight:700 }}>Metas do Período</p>
                {/* Botões do Toggle mais visíveis e robustos */}
                <div style={{ display:"flex",background:"#1E293B",borderRadius:8,border:"1px solid #334155",overflow:"hidden",padding:3 }}>
                  {[["separate","Separadas"],["combined","Combinada"]].map(([m,l]) => (
                    <button key={m} onClick={() => setMetaViewMode(m)} style={{ background:metaViewMode===m?"#3B82F6":"transparent",border:"none",color:metaViewMode===m?"#fff":"#94A3B8",padding:"6px 16px",borderRadius:6,cursor:"pointer",fontSize:12,fontWeight:600,transition:"all 0.2s" }}>{l}</button>
                  ))}
                </div>
              </div>

              {metaViewMode === "combined" ? (
                /* Combined view — all 3 gauges side by side */
                <div style={{ background:"#111827",borderRadius:12,border:"1px solid #1E293B",padding:isMobile?"14px":"20px 24px" }}>
                  <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16 }}>
                    <span style={{ fontSize:12,fontWeight:700 }}>Metas — Visão Combinada</span>
                    <span style={{ fontSize:11,color:"#64748B" }}>{periodLabel}</span>
                  </div>
                  <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:24 }}>
                    {/* Total */}
                    {!metaHiddenTotal && (
                      <div style={{ textAlign:"center" }}>
                        <div style={{ display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginBottom:8 }}>
                          <span style={{ fontSize:9,fontWeight:700,padding:"2px 7px",borderRadius:10,background:"#3B82F622",color:"#3B82F6",border:"1px solid #3B82F644" }}>TOTAL</span>
                          <button onClick={() => setMetaHiddenTotal(true)} style={{ background:"none",border:"none",cursor:"pointer",color:"#334155",fontSize:9 }}>ocultar</button>
                        </div>
                        <Gauge value={totalSold} max={metaTotal} forceColor="#3B82F6"/>
                        <p style={{ margin:"4px 0 2px",fontWeight:700,fontFamily:"'Space Mono',monospace",fontSize:13,color:"#3B82F6" }}>{fmt(totalSold)}</p>
                        <p style={{ margin:0,fontSize:10,color:"#64748B" }}>de {fmt(metaTotal)}</p>
                      </div>
                    )}
                    {/* OPEX */}
                    {!metaHiddenOpex && (
                      <div style={{ textAlign:"center" }}>
                        <div style={{ display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginBottom:8 }}>
                          <span style={{ fontSize:9,fontWeight:700,padding:"2px 7px",borderRadius:10,background:"#22C55E22",color:"#22C55E",border:"1px solid #22C55E44" }}>OPEX</span>
                          <button onClick={() => setMetaHiddenOpex(true)} style={{ background:"none",border:"none",cursor:"pointer",color:"#334155",fontSize:9 }}>ocultar</button>
                        </div>
                        <Gauge value={totalOpex} max={metaOpex} forceColor="#22C55E" />
                        <p style={{ margin:"4px 0 2px",fontWeight:700,fontFamily:"'Space Mono',monospace",fontSize:13,color:"#22C55E" }}>{fmt(totalOpex)}</p>
                        <p style={{ margin:0,fontSize:10,color:"#64748B" }}>de {fmt(metaOpex)}</p>
                      </div>
                    )}
                    {/* CAPEX */}
                    {!metaHiddenCapex && (
                      <div style={{ textAlign:"center" }}>
                        <div style={{ display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginBottom:8 }}>
                          <span style={{ fontSize:9,fontWeight:700,padding:"2px 7px",borderRadius:10,background:"#EAB30822",color:"#EAB308",border:"1px solid #EAB30844" }}>CAPEX</span>
                          <button onClick={() => setMetaHiddenCapex(true)} style={{ background:"none",border:"none",cursor:"pointer",color:"#334155",fontSize:9 }}>ocultar</button>
                        </div>
                        <Gauge value={totalCapex} max={metaCapex} />
                        <p style={{ margin:"4px 0 2px",fontWeight:700,fontFamily:"'Space Mono',monospace",fontSize:13,color:"#EAB308" }}>{fmt(totalCapex)}</p>
                        <p style={{ margin:0,fontSize:10,color:"#64748B" }}>de {fmt(metaCapex)}</p>
                      </div>
                    )}
                  </div>
                  {/* Show buttons for hidden metas */}
                  {(metaHiddenTotal||metaHiddenOpex||metaHiddenCapex) && (
                    <div style={{ display:"flex",gap:8,marginTop:12,flexWrap:"wrap" }}>
                      {metaHiddenTotal && <button onClick={() => setMetaHiddenTotal(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#64748B",padding:"4px 10px",borderRadius:6,cursor:"pointer",fontSize:10 }}>Mostrar Total</button>}
                      {metaHiddenOpex  && <button onClick={() => setMetaHiddenOpex(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#64748B",padding:"4px 10px",borderRadius:6,cursor:"pointer",fontSize:10 }}>Mostrar OPEX</button>}
                      {metaHiddenCapex && <button onClick={() => setMetaHiddenCapex(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#64748B",padding:"4px 10px",borderRadius:6,cursor:"pointer",fontSize:10 }}>Mostrar CAPEX</button>}
                    </div>
                  )}
                </div>
              ) : (
                /* Separate view (Agora com largura controlada e centralizada) */
                <div style={{ display:"flex",flexDirection:"column",gap:16,alignItems:"center" }}>
                  
                  {/* Meta Total */}
                  {metaHiddenTotal ? (
                    <div style={{ display:"flex",alignItems:"center",gap:10,width:"100%",maxWidth:900,background:"#111827",padding:"12px 20px",borderRadius:12,border:"1px solid #1E293B" }}>
                      <span style={{ fontSize:12,color:"#64748B" }}>Meta Total oculta</span>
                      <button onClick={() => setMetaHiddenTotal(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"6px 14px",borderRadius:8,cursor:"pointer",fontSize:11,fontWeight:600 }}>Mostrar</button>
                    </div>
                  ) : (
                    <div style={{ width:"100%",maxWidth:900,background:"#111827",borderRadius:12,border:"1px solid #1E293B",padding:isMobile?"14px 14px":"18px 26px" }}>
                      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14 }}>
                        <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                          <span style={{ fontSize:10,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.08em" }}>Meta Total</span>
                          <span style={{ fontSize:9,fontWeight:700,padding:"2px 7px",borderRadius:10,background:"#3B82F622",color:"#3B82F6",border:"1px solid #3B82F644" }}>TOTAL</span>
                        </div>
                        <button onClick={() => setMetaHiddenTotal(true)} className="meta-menu-btn" style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"5px 12px",borderRadius:8,cursor:"pointer",fontSize:11,fontWeight:600,display:"flex",alignItems:"center",gap:6 }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg> Minimizar
                        </button>
                      </div>
                      <div className="responsive-meta-flex" style={{ display:"flex",flexWrap:"wrap",gap:28,alignItems:"center" }}>
                        <div className="responsive-meta-gauge" style={{ flex:"0 0 250px" }}><Gauge value={totalSold} max={metaTotal} forceColor=" #3B82F6"/></div>
                        <div style={{ flex:1,minWidth:140 }}>
                          {editingMetaTotal ? (
                            <input type="number" defaultValue={metaTotal} autoFocus onBlur={e=>{setMetaTotal(+e.target.value||metaTotal);setEditingMetaTotal(false);}} onKeyDown={e=>{if(e.key==="Enter")e.target.blur();}} style={{...inputStyle,fontSize:22,fontWeight:700,fontFamily:"'Space Mono',monospace",width:"100%",maxWidth:200,marginBottom:6}} />
                          ) : (
                            <p onClick={() => setEditingMetaTotal(true)} style={{ fontSize:isMobile?18:24,fontWeight:700,fontFamily:"'Space Mono',monospace",margin:"0 0 4px",cursor:"pointer",color:"#F1F5F9",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" }}>
                              {fmt(metaTotal)} <span style={{ fontSize:12,color:"#3B82F6",fontWeight:500,background:"#3B82F622",padding:"2px 8px",borderRadius:6 }}>✎ editar</span>
                            </p>
                          )}
                          <p style={{ color:"#3B82F6",fontSize:17,margin:"0 0 10px",fontWeight:500 }}>Receita Total: {fmt(totalSold)}</p>
                          <div style={{ background:"#1E293B",borderRadius:6,height:8,overflow:"hidden" }}>
                            <div style={{ height:"100%",borderRadius:6,width:`${Math.min((totalSold/metaTotal)*100,100)}%`,background:"#3B82F6",transition:"width 0.7s cubic-bezier(.4,0,.2,1)" }} />
                          </div>
                          <p style={{ color:"#64748B",fontSize:12,margin:"8px 0 0" }}>Faltam {fmt(Math.max(metaTotal-totalSold,0))}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Meta OPEX */}
                  {metaHiddenOpex ? (
                    <div style={{ display:"flex",alignItems:"center",gap:10,width:"100%",maxWidth:900,background:"#111827",padding:"12px 20px",borderRadius:12,border:"1px solid #1E293B" }}>
                      <span style={{ fontSize:12,color:"#64748B" }}>Meta OPEX oculta</span>
                      <button onClick={() => setMetaHiddenOpex(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"6px 14px",borderRadius:8,cursor:"pointer",fontSize:11,fontWeight:600 }}>Mostrar</button>
                    </div>
                  ) : (
                    <div style={{ width:"100%",maxWidth:900,background:"#111827",borderRadius:12,border:"1px solid #22C55E33",padding:isMobile?"14px 14px":"18px 26px" }}>
                      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14 }}>
                        <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                          <span style={{ fontSize:10,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.08em" }}>Meta OPEX</span>
                          <span style={{ fontSize:9,fontWeight:700,padding:"2px 7px",borderRadius:10,background:"#22C55E22",color:"#22C55E",border:"1px solid #22C55E44" }}>RECORRENTE</span>
                        </div>
                        <button onClick={() => setMetaHiddenOpex(true)} className="meta-menu-btn" style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"5px 12px",borderRadius:8,cursor:"pointer",fontSize:11,fontWeight:600,display:"flex",alignItems:"center",gap:6 }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg> Minimizar
                        </button>
                      </div>
                      <div className="responsive-meta-flex" style={{ display:"flex",flexWrap:"wrap",gap:28,alignItems:"center" }}>
                        <div className="responsive-meta-gauge" style={{ flex:"0 0 250px" }}><Gauge value={totalOpex} max={metaOpex} forceColor="#22C55E" /></div>
                        <div style={{ flex:1,minWidth:140 }}>
                          {editingMetaOpex ? (
                            <input type="number" defaultValue={metaOpex} autoFocus onBlur={e=>{setMetaOpex(+e.target.value||metaOpex);setEditingMetaOpex(false);}} onKeyDown={e=>{if(e.key==="Enter")e.target.blur();}} style={{...inputStyle,fontSize:22,fontWeight:700,fontFamily:"'Space Mono',monospace",width:"100%",maxWidth:200,marginBottom:6}} />
                          ) : (
                            <p onClick={() => setEditingMetaOpex(true)} style={{ fontSize:isMobile?18:24,fontWeight:700,fontFamily:"'Space Mono',monospace",margin:"0 0 4px",cursor:"pointer",color:"#F1F5F9",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" }}>
                              {fmt(metaOpex)} <span style={{ fontSize:12,color:"#22C55E",fontWeight:500,background:"#22C55E22",padding:"2px 8px",borderRadius:6 }}>✎ editar</span>
                            </p>
                          )}
                          <p style={{ color:"#22C55E",fontSize:17,margin:"0 0 10px",fontWeight:500 }}>OPEX Total: {fmt(totalOpex)}</p>
                          <div style={{ background:"#1E293B",borderRadius:6,height:8,overflow:"hidden" }}>
                            <div style={{ height:"100%",borderRadius:6,width:`${Math.min((totalOpex/metaOpex)*100,100)}%`,background:"#22C55E",transition:"width 0.7s cubic-bezier(.4,0,.2,1)" }} />
                          </div>
                          <p style={{ color:"#64748B",fontSize:12,margin:"8px 0 0" }}>Faltam {fmt(Math.max(metaOpex-totalOpex,0))}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Meta CAPEX */}
                  {metaHiddenCapex ? (
                    <div style={{ display:"flex",alignItems:"center",gap:10,width:"100%",maxWidth:900,background:"#111827",padding:"12px 20px",borderRadius:12,border:"1px solid #1E293B" }}>
                      <span style={{ fontSize:12,color:"#64748B" }}>Meta CAPEX oculta</span>
                      <button onClick={() => setMetaHiddenCapex(false)} style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"6px 14px",borderRadius:8,cursor:"pointer",fontSize:11,fontWeight:600 }}>Mostrar</button>
                    </div>
                  ) : (
                    <div style={{ width:"100%",maxWidth:900,background:"#111827",borderRadius:12,border:"1px solid #EAB30833",padding:isMobile?"14px 14px":"18px 26px" }}>
                      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14 }}>
                        <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                          <span style={{ fontSize:10,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.08em" }}>Meta CAPEX</span>
                          <span style={{ fontSize:9,fontWeight:700,padding:"2px 7px",borderRadius:10,background:"#EAB30822",color:"#EAB308",border:"1px solid #EAB30844" }}>NÃO RECORRENTE</span>
                        </div>
                        <button onClick={() => setMetaHiddenCapex(true)} className="meta-menu-btn" style={{ background:"#1E293B",border:"1px solid #334155",color:"#94A3B8",padding:"5px 12px",borderRadius:8,cursor:"pointer",fontSize:11,fontWeight:600,display:"flex",alignItems:"center",gap:6 }}>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg> Minimizar
                        </button>
                      </div>
                      <div className="responsive-meta-flex" style={{ display:"flex",flexWrap:"wrap",gap:28,alignItems:"center" }}>
                        <div className="responsive-meta-gauge" style={{ flex:"0 0 250px" }}><Gauge value={totalCapex} max={metaCapex} /></div>
                        <div style={{ flex:1,minWidth:140 }}>
                          {editingMetaCapex ? (
                            <input type="number" defaultValue={metaCapex} autoFocus onBlur={e=>{setMetaCapex(+e.target.value||metaCapex);setEditingMetaCapex(false);}} onKeyDown={e=>{if(e.key==="Enter")e.target.blur();}} style={{...inputStyle,fontSize:22,fontWeight:700,fontFamily:"'Space Mono',monospace",width:"100%",maxWidth:200,marginBottom:6}} />
                          ) : (
                            <p onClick={() => setEditingMetaCapex(true)} style={{ fontSize:isMobile?18:24,fontWeight:700,fontFamily:"'Space Mono',monospace",margin:"0 0 4px",cursor:"pointer",color:"#F1F5F9",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" }}>
                              {fmt(metaCapex)} <span style={{ fontSize:12,color:"#EAB308",fontWeight:500,background:"#EAB30822",padding:"2px 8px",borderRadius:6 }}>✎ editar</span>
                            </p>
                          )}
                          <p style={{ color:"#EAB308",fontSize:17,margin:"0 0 10px",fontWeight:500 }}>CAPEX Total: {fmt(totalCapex)}</p>
                          <div style={{ background:"#1E293B",borderRadius:6,height:8,overflow:"hidden" }}>
                            <div style={{ height:"100%",borderRadius:6,width:`${Math.min((totalCapex/metaCapex)*100,100)}%`,background:totalCapex>=metaCapex?"#22C55E":totalCapex/metaCapex>=0.6?"#EAB308":"#3B82F6",transition:"width 0.7s cubic-bezier(.4,0,.2,1)" }} />
                          </div>
                          <p style={{ color:"#64748B",fontSize:12,margin:"8px 0 0" }}>Faltam {fmt(Math.max(metaCapex-totalCapex,0))}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Contract table */}
            {/* Título e Botão Nova Linha */}
            <div style={{ background:"#111827",borderRadius:12,border:"1px solid #1E293B",overflow:"hidden" }}>
              <div style={{ padding:"13px 18px",borderBottom:"1px solid #1E293B",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:6 }}>
                <span style={{ fontWeight:600,fontSize:14 }}>
                  Contratos
                  <span style={{ marginLeft:8,fontSize:12,fontWeight:400,color:"#64748B" }}>({filtered.length} · {periodLabel})</span>
                </span>
                <button onClick={() => { setIsQuickAdding(true); setQuickName(""); }} style={{ background:"#22C55E",border:"none",color:"#0F172A",padding:"6px 14px",borderRadius:8,cursor:"pointer",fontSize:12,fontWeight:700,display:"flex",alignItems:"center",gap:6,transition:"all 0.2s" }} onMouseEnter={e=>e.currentTarget.style.transform="scale(1.05)"} onMouseLeave={e=>e.currentTarget.style.transform="scale(1)"}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Nova Linha
                </button>
              </div>

              {filtered.length === 0 && !isQuickAdding ? (
                <div onClick={() => setShowImport(true)} style={{ padding:"40px 20px",textAlign:"center",color:"#475569",cursor:"pointer",transition:"background 0.2s" }} onMouseEnter={e=>e.currentTarget.style.background="#0D1826"} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                  <p style={{ margin:0,fontSize:13 }}>Nenhum contrato neste período.</p>
                  <p style={{ margin:"6px 0 0",fontSize:12,color:"#3B82F6",fontWeight:500 }}>Clique aqui para importar um CSV ou use o botão Nova Linha acima.</p>
                </div>
              ) : (
                <div style={{ overflowX:"auto" }}>
                  <table style={{ width:"100%",borderCollapse:"collapse",fontSize:13,minWidth:500 }}>
                    <thead>
                      <tr style={{ borderBottom:"1px solid #1E293B" }}>
                        {[
                          { label: "Nome", key: "name", dir: "asc" },
                          { label: "Data", key: "date", dir: "desc" },
                          { label: "CAPEX", key: "capex", dir: "desc" },
                          { label: "OPEX/mês", key: "opex", dir: "desc" },
                          { label: "Prazo", key: "term", dir: "desc" },
                          { label: "Valor Total", key: "totalValue", dir: "desc" },
                          { label: "Comissão (R$)", key: "commission", dir: "desc" },
                          { label: "% Comissão", key: "commPct", dir: "desc" },
                          { label: "", key: null }
                        ].map(col => (
                          <th 
                            key={col.label} 
                            onClick={() => col.key && handleSort(col.key, col.dir)}
                            style={{ 
                              padding:"10px 14px",textAlign:"left",color: sortConfig.key === col.key ? "#F1F5F9" : "#64748B",
                              fontWeight: sortConfig.key === col.key ? 700 : 500, fontSize:10,textTransform:"uppercase",
                              letterSpacing:"0.06em",whiteSpace:"nowrap", cursor: col.key ? "pointer" : "default",
                              userSelect: "none", transition: "color 0.2s"
                            }}
                            title={col.key ? "Clique para ordenar" : ""}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              {col.label}
                              {sortConfig.key === col.key && (
                                <span style={{ color: "#3B82F6", fontSize: 12, fontWeight: 800 }}>
                                  {sortConfig.direction === 'asc' ? '↑' : '↓'}
                                </span>
                              )}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {/* --- LINHA DE CADASTRO RÁPIDO --- */}
                      {isQuickAdding && (
                        <tr style={{ background:"#0A1A10", borderBottom:"1px solid #22C55E44" }}>
                          <td style={{ padding:"11px 14px" }}>
                            <input 
                              autoFocus value={quickName} onChange={e => setQuickName(e.target.value)} 
                              onBlur={submitQuickAdd} onKeyDown={e => e.key === 'Enter' && submitQuickAdd()}
                              placeholder="Nome (Obrigatório)" 
                              style={{ ...inputStyle, width:140, padding:"4px 8px", fontSize:12, borderColor: "#22C55E", boxShadow:"0 0 0 2px rgba(34,197,94,0.2)" }} 
                            />
                          </td>
                          <td style={{ padding:"11px 14px", opacity:0.4, fontSize:12, color:"#64748B" }}>{today().split('-').reverse().join('/')}</td>
                          <td style={{ padding:"11px 14px", opacity:0.4, fontSize:12, color:"#EAB308", fontFamily:"monospace" }}>R$ 0,00</td>
                          <td style={{ padding:"11px 14px", opacity:0.4, fontSize:12, color:"#22C55E", fontFamily:"monospace" }}>R$ 0,00</td>
                          <td style={{ padding:"11px 14px", opacity:0.4, fontSize:12, color:"#64748B" }}>12m</td>
                          <td style={{ padding:"11px 14px", opacity:0.4, fontSize:12, color:"#3B82F6", fontFamily:"monospace" }}>R$ 0,00</td>
                          <td style={{ padding:"11px 14px", opacity:0.4, fontSize:12, color:"#EAB308", fontFamily:"monospace" }}>R$ 0,00</td>
                          <td style={{ padding:"11px 14px", opacity:0.4, fontSize:12, color:"#A855F7", fontFamily:"monospace" }}>—</td>
                          <td style={{ padding:"11px 14px" }}><span style={{fontSize:10, color:"#22C55E", fontWeight:700, whiteSpace:"nowrap"}}>Tecle ENTER</span></td>
                        </tr>
                      )}
                      
                      {/* --- LINHAS DA TABELA (TODAS EDITÁVEIS COM 2 CLIQUES) --- */}
                      {sortedFiltered.map(c => {
                        const tv = totalValue(c);
                        return (
                          <tr key={c.id} className="row-hover" style={{ borderBottom:"1px solid #0F172A",transition:"background 0.15s" }}>
                            <td style={{ padding:"11px 14px",fontWeight:500,maxWidth:140,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>
                              <InlineCell value={c.name} onChange={v=>updateInline(c.id,"name",v)} onNext={()=>triggerNext(c.id,"name")} cellId={`cell-${c.id}-name`} />
                            </td>
                            <td style={{ padding:"11px 14px",color:"#64748B",fontSize:12,whiteSpace:"nowrap" }}>
                              <InlineCell value={c.date} type="date" onChange={v=>updateInline(c.id,"date",v)} onNext={()=>triggerNext(c.id,"date")} cellId={`cell-${c.id}-date`} />
                            </td>
                            <td style={{ padding:"11px 14px" }}>
                              <InlineCurrencyCell value={c.capex||0} color="#EAB308" onChange={v=>updateInline(c.id,"capex",v)} onNext={()=>triggerNext(c.id,"capex")} cellId={`cell-${c.id}-capex`} />
                            </td>
                            <td style={{ padding:"11px 14px" }}>
                              <InlineCurrencyCell value={c.opex||0} color="#22C55E" onChange={v=>updateInline(c.id,"opex",v)} onNext={()=>triggerNext(c.id,"opex")} cellId={`cell-${c.id}-opex`} />
                            </td>
                            <td style={{ padding:"11px 14px",color:"#64748B",fontSize:12 }}>
                              <InlineCell value={c.term} type="number" onChange={v=>updateInline(c.id,"term",parseInt(v)||0)} onNext={()=>triggerNext(c.id,"term")} cellId={`cell-${c.id}-term`} />
                            </td>
                            <td style={{ padding:"11px 14px",fontFamily:"'Space Mono',monospace",color:"#3B82F6",fontSize:12 }}>{fmt(tv)}</td>
                            <td style={{ padding:"11px 14px" }}>
                              <InlineCurrencyCell value={commissionVal(c)} color="#EAB308" onChange={v=>updateInline(c.id,"commission",v)} onNext={()=>triggerNext(c.id,"commission")} cellId={`cell-${c.id}-commission`} />
                            </td>
                            <td style={{ padding:"11px 14px",color:"#A855F7",fontSize:12,fontFamily:"'Space Mono',monospace" }}>{tv>0?fmtPct(commPctOf(c)):"—"}</td>
                            <td style={{ padding:"11px 14px",display:"flex",gap:6 }}>
                              <button onClick={()=>openEdit(c)} style={{ background:"#1E293B",border:"none",color:"#94A3B8",padding:"4px 10px",borderRadius:6,cursor:"pointer",fontSize:11 }}>✎</button>
                              <button className="del-btn" onClick={()=>deleteContract(c.id)} style={{ background:"#2D1B1B",border:"none",color:"#F87171",padding:"4px 10px",borderRadius:6,cursor:"pointer",fontSize:11 }}>✕</button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════ INSIGHTS (NOVO LAYOUT WIDGETS) ═══════════════ */}
        {screen === "insights" && (
          <div style={{ display:"flex",flexDirection:"column",gap:18 }}>
            
            {/* O Filtro Global fica apenas para a linha de Macro-KPIs do ano */}
            <div style={{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap", marginBottom: 4 }}>
              <span style={{ fontSize:12, fontWeight:700, color:"#94A3B8", textTransform:"uppercase", letterSpacing:"0.05em" }}>Filtro Macro (Topo):</span>
              {PeriodFilter({ value: insightsPeriod, onChange: setInsightsPeriod, valState: insightsPeriodVal, onValChange: setInsightsPeriodVal, customRangeState: insightsCustomRange, onCustomRangeChange: setInsightsCustomRange, allDatesRange: allDatesRange, yearList: yearList })}
            </div>

            {/* Year KPIs */}
            <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:11 }}>
              <KpiCard label="Vendas no Período"    value={fmt(yrSold)}                           color="#3B82F6" />
              <KpiCard label="Comissão no Período"  value={fmt(yrComm)}                           color="#EAB308" />
              <KpiCard label="Contratos Fechados"   value={insightsFiltered.length}               color="#22C55E" />
              <KpiCard label="% Comissão Média"     value={fmtPct(yrSold?yrComm/yrSold*100:0)}   color="#A855F7" />
            </div>

            {/* Grid Principal de 2 Colunas para os Relatórios */}
            <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
              
              {/* === SEÇÃO 1: MACRO ANÁLISES (OCUPAM A TELA TODA) === */}
              <div style={{ gridColumn: "1 / -1", display: "flex" }}>
                <InsightWidget id="qualidade_receita" title="Qualidade da Receita: OPEX vs CAPEX vs TCV" sub="Entenda a composição do seu faturamento ao longo do tempo" allContracts={contracts} yearList={yearList} defaultPeriod="Todo período" 
                  renderContent={(localData, lPeriod, lPeriodVal) => (
                    <QualidadeReceitaContent localData={localData} lPeriod={lPeriod} lPeriodVal={lPeriodVal} />
                  )} 
                />
              </div>

              {/* Widget 2: Composição de Faturamento */}
              <div style={{ gridColumn: "1 / -1", display: "flex" }}>
                <InsightWidget id="composicao_fat" title="Composição de Faturamento" sub="Quais contratos formaram a receita do período" allContracts={contracts} yearList={yearList} defaultPeriod="Todo período"
                  renderContent={(localData, lPeriod, lPeriodVal) => {
                    const buckets = {};
                    
                    // --- O SEGREDO: PREENCHER OS MESES VAZIOS PRIMEIRO ---
                    if (lPeriod === "Ano") {
                      for (let i=0; i<12; i++) buckets[i] = { label: MONTHS[i], segments: [] };
                    } else if (lPeriod === "Trimestre") {
                      const start = (lPeriodVal?.quarter || 0) * 3;
                      for (let i=0; i<3; i++) buckets[start+i] = { label: MONTHS[start+i], segments: [] };
                    } else if (lPeriod === "Todo período" || lPeriod === "Personalizado") {
                      let minD, maxD;
                      if (lPeriod === "Personalizado" && lPeriodVal?.start && lPeriodVal?.end) {
                        minD = new Date(lPeriodVal.start + "T12:00:00");
                        maxD = new Date(lPeriodVal.end + "T12:00:00");
                      } else if (localData.length > 0) {
                        const dates = localData.map(c => new Date(c.date + "T12:00:00"));
                        minD = new Date(Math.min(...dates));
                        maxD = new Date(Math.max(...dates));
                      }

                      if (minD && maxD) {
                        const diff = (maxD.getFullYear() - minD.getFullYear()) * 12 + (maxD.getMonth() - minD.getMonth());
                        if (diff > 0) { // Se for mais de 1 mês de diferença, desenha a régua inteira vazia
                          let curr = new Date(minD.getFullYear(), minD.getMonth(), 1);
                          const end = new Date(maxD.getFullYear(), maxD.getMonth(), 1);
                          while (curr <= end) {
                            const k = `${curr.getFullYear()}-${String(curr.getMonth()+1).padStart(2,'0')}`;
                            buckets[k] = { label: `${MONTHS[curr.getMonth()]} ${String(curr.getFullYear()).slice(2)}`, segments: [] };
                            curr.setMonth(curr.getMonth() + 1);
                          }
                        }
                      }
                    }
                  
                    // -------------------------------------------------------

                    // Agora joga os dados reais em cima da régua
                    localData.forEach(c => {
                      const d = new Date(c.date + "T12:00:00"); let k, label;
                      if (lPeriod === "Mês") { k = d.getDate(); label = `Dia ${k}`; }
                      else if (lPeriod === "Trimestre" || lPeriod === "Ano") { k = d.getMonth(); label = MONTHS[k]; }
                      else { k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; label = `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; }
                      
                      if (!buckets[k]) buckets[k] = { label, segments: [] };
                      buckets[k].segments.push({ label: c.name, value: totalValue(c) });
                    });

                    if (Object.keys(buckets).length === 0) return <p style={{color:"#475569", fontSize:12}}>Sem dados.</p>;

                    const sortRule = (a, b) => (lPeriod.includes("Todo") || lPeriod === "Personalizado") ? a.localeCompare(b) : Number(a) - Number(b);
                    const pal = ["#3B82F6", "#8B5CF6", "#EC4899", "#EAB308", "#F97316", "#22C55E", "#06B6D4"];
                    
                    const chartData = Object.keys(buckets).sort(sortRule).map(k => {
                      const obj = buckets[k];
                      const sortedSegs = obj.segments.sort((a,b)=>b.value - a.value);
                      const topSegs = sortedSegs.slice(0, 4);
                      const others = sortedSegs.slice(4).reduce((a,s)=>a+s.value, 0);
                      
                      const segments = topSegs.map((s, i) => ({ ...s, color: pal[i % pal.length] }));
                      if (others > 0) segments.push({ label: "Outros", value: others, color: "#334155" });
                      
                      return { label: obj.label, segments };
                    });

                    return <StackedBarChart data={chartData} height={200} />;
                  }}
                />
              </div>

              <InsightWidget id="evolucao_comissoes" title="Evolução de Comissões" sub="Acompanhe o crescimento das comissões vs Receita Líquida" allContracts={contracts} yearList={yearList} defaultPeriod="Todo período"
                renderContent={(localData, lPeriod, lPeriodVal) => (
                  <EvolucaoComissoesContent 
                    localData={localData} 
                    lPeriod={lPeriod} 
                    lPeriodVal={lPeriodVal} 
                    totalValue={totalValue} 
                  />
                )}
              />

              {/* === SEÇÃO 2: COMISSÕES (LADO A LADO) === */}
              <InsightWidget id="distribuicao_caixa" title="Distribuição de Caixa" sub="Proporção de Receita Bruta retida vs Comissão Paga" allContracts={contracts} yearList={yearList} defaultPeriod="Todo período"
                renderContent={(localData) => {
                  const s = localData.reduce((a,c)=>a+totalValue(c), 0);
                  const c = localData.reduce((a,c)=>a+commissionVal(c), 0);
                  return (
                    <div style={{ flex:1, display:"flex", alignItems:"center", padding: "10px 0" }}>
                      <DonutChart label={fmtPct(s?c/s*100:0)} sub="comissão" segments={[
                        { label:"Comissão Paga", value:c, color:"#EAB308" },
                        { label:"Receita Retida", value:Math.max(s-c,0), color:"#3B82F6" },
                      ]} />
                    </div>
                  );
                }}
              />

              {/* === SEÇÃO 3: RANKINGS (LADO A LADO) === */}
              <InsightWidget id="ranking_contratos" title="Ranking de Contratos" sub="Os maiores contratos fechados no período" allContracts={contracts} yearList={yearList} defaultPeriod="Ano"
                renderContent={(localData) => <WidgetContractRanking localData={localData} totalValue={totalValue} />}
              />

              <InsightWidget id="ranking_periodos" title="Melhores Períodos" sub="Sua performance histórica agrupada" allContracts={contracts} yearList={yearList} defaultPeriod="Trimestre"
                renderContent={(localData, lPeriod) => <WidgetPeriodRanking localData={localData} lPeriod={lPeriod} totalValue={totalValue} />}
              />

            </div>
          </div>
        )}
      </div>

      {/* FAB */}
      <button onClick={()=>{setEditId(null);resetForm();setShowModal(true);}} style={{ position:"fixed",bottom:28,right:24,zIndex:60,background:"#22C55E",border:"none",borderRadius:"50%",width:56,height:56,fontSize:28,color:"#0F172A",cursor:"pointer",boxShadow:"0 4px 20px rgba(34,197,94,.45)",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:700,transition:"transform 0.2s,box-shadow 0.2s" }}
        onMouseEnter={e=>{e.currentTarget.style.transform="scale(1.1)";e.currentTarget.style.boxShadow="0 6px 28px rgba(34,197,94,.6)";}}
        onMouseLeave={e=>{e.currentTarget.style.transform="scale(1)";e.currentTarget.style.boxShadow="0 4px 20px rgba(34,197,94,.45)";}}
      >+</button>

      {/* Contract modal */}
      <Modal open={showModal} onClose={null}>
        <h3 style={{ margin:"0 0 20px",fontSize:16,fontWeight:700 }}>{editId?"Editar Contrato":"Novo Contrato"}</h3>
        <div style={{ display:"flex",flexDirection:"column",gap:14 }}>
          <Field label="Nome do cliente / contrato">
            <input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="Ex: Prefeitura de SP" style={inputStyle} autoFocus />
          </Field>
          <Field label="Data de início">
            <input type="date" value={form.date} onChange={e=>setForm(f=>({...f,date:e.target.value}))} style={{...inputStyle,colorScheme:"dark"}} />
          </Field>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:12 }}>
            <Field label="CAPEX (R$)">
              <input value={capexInput.raw} onChange={capexInput.onChange} placeholder="0,00" style={inputStyle} inputMode="numeric" />
            </Field>
            <Field label="OPEX/mês (R$)">
              <input value={opexInput.raw} onChange={opexInput.onChange} placeholder="0,00" style={inputStyle} inputMode="numeric" />
            </Field>
          </div>
          <Field label="Prazo (meses)">
            <input type="number" value={form.term} onChange={e=>setForm(f=>({...f,term:e.target.value}))} min={1} style={inputStyle} />
          </Field>
          <Field label="Comissão (R$) — opcional">
            <input value={commInput.raw} onChange={commInput.onChange} placeholder="0,00" style={inputStyle} inputMode="numeric" />
          </Field>
          <div style={{ background:"#0F172A",borderRadius:8,padding:"12px 14px",border:"1px solid #1E293B" }}>
            <span style={{ fontSize:10,color:"#64748B",textTransform:"uppercase",letterSpacing:"0.08em" }}>Valor total do contrato</span>
            <p style={{ margin:"5px 0 0",fontFamily:"'Space Mono',monospace",color:"#22C55E",fontSize:20,fontWeight:700 }}>
              {fmt(capexInput.value + opexInput.value*(parseInt(form.term)||0))}
            </p>
          </div>
          <div style={{ display:"flex",gap:10,marginTop:4 }}>
            <button onClick={()=>{setShowModal(false);setEditId(null);resetForm();}} style={{ flex:1,background:"#1E293B",border:"none",color:"#94A3B8",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13 }}>Cancelar</button>
            <button onClick={submitContract} style={{ flex:2,background:"#22C55E",border:"none",color:"#0F172A",padding:"11px",borderRadius:8,cursor:"pointer",fontSize:13,fontWeight:700 }}>{editId?"Salvar Alterações":"Adicionar Contrato"}</button>
          </div>
        </div>
      </Modal>

      <ImportModal open={showImport} onClose={()=>setShowImport(false)} onImport={handleImport} existingContracts={contracts} />

      <EditProfileModal
        open={showEditProfile}
        onClose={() => setShowEditProfile(false)}
        user={user}
        onUserUpdate={onUserUpdate}
      />

      <AdminEntryModal
        open={showAdminEntry}
        onClose={() => setShowAdminEntry(false)}
        onEnter={onEnterAdmin}
      />
    </div>
  );
}


// ─── Root ─────────────────────────────────────────────────────────────────────

function App() {
  const [authUser, setAuthUser] = useState(null);
  const [isAdmin, setIsAdmin]   = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    // 1. Timer de Segurança: Se em 4s o banco não responder, libera a tela
    const timeout = setTimeout(() => {
      if (loading) setLoading(false);
    }, 4000);

    const initSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          setAuthUser(session.user);
          // Tenta verificar admin, mas não trava se der erro
          try {
            const admin = await checkIsAdmin(session.user.id);
            setIsAdmin(admin);
          } catch (e) {
            setIsAdmin(false);
          }
        }
      } catch (err) {
        console.error("Erro na sessão:", err);
      } finally {
        // 2. O 'finally' garante que o loading pare, independente de erro ou sucesso
        setLoading(false);
        clearTimeout(timeout);
      }
    };

    initSession();

    // Ouve mudanças (login/logout)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        setAuthUser(session.user);
        checkIsAdmin(session.user.id).then(setIsAdmin).catch(() => setIsAdmin(false));
      } else {
        setAuthUser(null);
        setIsAdmin(false);
        setShowAdmin(false);
      }
    });

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, []);

  async function handleLogin(user) {
    setAuthUser(user);
    const admin = await checkIsAdmin(user.id).catch(() => false);
    setIsAdmin(admin);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setAuthUser(null);
    setIsAdmin(false);
    setShowAdmin(false);
  }

  function handleUserUpdate(updatedUser) { setAuthUser(updatedUser); }
  function handleEnterAdmin() { setShowAdmin(true); }

  if (loading) {
    return (
      <div style={{ minHeight:"100vh",background:"#0F172A",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:16 }}>
        <style>{`html,body{margin:0;padding:0;background-color:#0F172A;}`}</style>
        <p style={{ color:"#475569",fontFamily:"sans-serif",fontSize:14 }}>Verificando sessão...</p>
      </div>
    );
  }

  if (!authUser) return <AuthScreen onLogin={handleLogin} />;
  if (showAdmin && isAdmin) return <AdminPanel currentUser={authUser} onClose={() => setShowAdmin(false)} />;
  
  return (
    <MainApp
      user={authUser}
      onLogout={handleLogout}
      onUserUpdate={handleUserUpdate}
      onEnterAdmin={handleEnterAdmin}
      isAdmin={isAdmin}
    />
  );
}

export default App;