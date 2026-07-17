/* ===================================================================
   IoT Sensor Network — Visual Drag-and-Drop Canvas
   Arduino-style sensor nodes, SVG wires, live ML data flow
   =================================================================== */

const IoTSensorNetworkModule = (() => {

    // ── Physical sensor catalogue (Arduino / real-world devices) ─────────────
    const SENSOR_CATALOGUE = [
        { type:'ph',          label:'pH Sensor',          hw:'Arduino pH-4502C',  icon:'🧪', color:'#00d4ff', unit:'',     min:4,   max:11,  safe:[6.5,8.5],  key:'ph',        default:7.2  },
        { type:'temp',        label:'Temperature',        hw:'DS18B20 Probe',     icon:'🌡️', color:'#ef4444', unit:'°C',   min:0,   max:50,  safe:[10,30],    key:'temp',      default:22   },
        { type:'turbidity',   label:'Turbidity',          hw:'SEN0189 Turbidity', icon:'🌊', color:'#f59e0b', unit:'NTU',  min:0,   max:100, safe:[0,5],      key:'turbidity', default:2.0  },
        { type:'tds',         label:'TDS / Conductivity', hw:'TDS-3 Meter',       icon:'💧', color:'#8b5cf6', unit:'mg/L', min:0,   max:2000,safe:[0,500],    key:'tds',       default:250  },
        { type:'do2',         label:'Dissolved O₂',       hw:'Atlas DO Probe',    icon:'🫧', color:'#10b981', unit:'mg/L', min:0,   max:15,  safe:[6,14],     key:'do2',       default:8.0  },
        { type:'chlorine',    label:'Chlorine',           hw:'CL2 Amperometric',  icon:'⚗️', color:'#ec4899', unit:'mg/L', min:0,   max:10,  safe:[0.2,4.0],  key:'chlorine',  default:1.0  },
        { type:'conductivity',label:'Conductivity',       hw:'EC Probe K=1.0',    icon:'⚡', color:'#f97316', unit:'µS/cm',min:0,   max:3000,safe:[50,1500],  key:'conductivity',default:375},
        { type:'hardness',    label:'Water Hardness',     hw:'Hardness Titrator', icon:'🪨', color:'#94a3b8', unit:'mg/L', min:0,   max:1000,safe:[0,300],    key:'hardness',  default:100  },
        { type:'rainfall',    label:'Rainfall',           hw:'Tipping Bucket RG', icon:'🌧️', color:'#3b82f6', unit:'mm',   min:0,   max:200, safe:[0,50],     key:'rainfall',  default:0    },
        { type:'humidity',    label:'Humidity',           hw:'DHT22 Sensor',      icon:'💦', color:'#06b6d4', unit:'%',    min:0,   max:100, safe:[30,80],    key:'humidity',  default:60   },
    ];

    const ML_MODELS = [
        { id:'health',     label:'Health Risk',       icon:'🏥', endpoint:'health',     type:'classifier', color:'#10b981' },
        { id:'anomaly',    label:'Anomaly Detection', icon:'🚨', endpoint:'anomaly',    type:'anomaly',    color:'#ef4444' },
        { id:'short-term', label:'Short-Term Risk',   icon:'🔮', endpoint:'short-term', type:'regression', color:'#f59e0b' },
        { id:'degradation',label:'Degradation',       icon:'🌱', endpoint:'degradation',type:'regression', color:'#84cc16' },
        { id:'pollution',  label:'Pollution Index',   icon:'🏭', endpoint:'pollution',  type:'classifier', color:'#f97316' },
        { id:'disease',    label:'Disease Risk',      icon:'🦠', endpoint:'disease',    type:'multi',      color:'#ec4899' },
        { id:'community',  label:'Outbreak Risk',     icon:'👥', endpoint:'community',  type:'regression', color:'#a78bfa' },
        { id:'geo',        label:'Geo-Spread Risk',   icon:'📍', endpoint:'geo',        type:'regression', color:'#38bdf8' },
        { id:'usage',      label:'Scarcity Index',    icon:'💧', endpoint:'usage',      type:'regression', color:'#22d3ee' },
        { id:'forecast',   label:'Param Forecast',    icon:'🧪', endpoint:'forecast',   type:'forecast',   color:'#818cf8' },
    ];

    // ── Canvas state ──────────────────────────────────────────────────────────
    let nodes      = [];   // { id, kind:'sensor'|'model', x, y, data, streaming, lastResult, history, interval, noiseMode, values }
    let wires      = [];   // { id, fromId, toId }
    let nodeIdSeq  = 1;
    let wireIdSeq  = 1;
    let initialized = false;

    // drag state
    let drag = null;       // { nodeId, ox, oy }
    let wireDrag = null;   // { fromId, x2, y2 }
    let streamTimers = {};
    let sparkCharts  = {};

    // canvas DOM refs
    let canvasEl = null;
    let svgEl    = null;

    // ── Gaussian noise ────────────────────────────────────────────────────────
    function gauss(m, s) {
        const u1 = Math.random(), u2 = Math.random();
        return m + s * Math.sqrt(-2 * Math.log(u1 || 1e-9)) * Math.cos(2 * Math.PI * u2);
    }

    function applyNoise(node) {
        const v = { ...node.values };
        if (node.noiseMode === 'spike' && Math.random() < 0.2) {
            v.turbidity = Math.min(100, v.turbidity + gauss(12, 4));
            v.tds       = Math.min(2000, v.tds + gauss(180, 40));
            v.ph        = Math.max(4, Math.min(11, v.ph + (Math.random() > 0.5 ? 1.4 : -1.4)));
            v.do2       = Math.max(0, v.do2 - gauss(2.5, 0.8));
        } else if (node.noiseMode === 'drift') {
            v.turbidity = Math.min(100, v.turbidity + 0.25);
            v.tds       = Math.min(2000, v.tds + 1.5);
            v.do2       = Math.max(0, v.do2 - 0.04);
            node.values = v;
        } else {
            v.ph        = Math.max(4,  Math.min(11, gauss(v.ph, 0.04)));
            v.turbidity = Math.max(0,  gauss(v.turbidity, 0.18));
            v.tds       = Math.max(0,  gauss(v.tds, 4));
            v.do2       = Math.max(0,  Math.min(15, gauss(v.do2, 0.09)));
            v.temp      = Math.max(0,  Math.min(50, gauss(v.temp, 0.25)));
            v.chlorine  = Math.max(0,  gauss(v.chlorine, 0.04));
        }
        v.conductivity = Math.round(v.tds * 1.5);
        v.hardness     = Math.round(v.tds * 0.4);
        return v;
    }

    // ── ML call ───────────────────────────────────────────────────────────────
    async function callML(modelId, noisy, sourceId) {
        const model = ML_MODELS.find(m => m.id === modelId);
        if (!model) return null;
        const payload = {
            ph: noisy.ph, turbidity: noisy.turbidity, tds: noisy.tds,
            do2: noisy.do2, temp: noisy.temp, chlorine: noisy.chlorine,
            conductivity: noisy.conductivity || 0, hardness: noisy.hardness || 0,
            rainfall: noisy.rainfall || 0, humidity: noisy.humidity || 0,
            source_id: sourceId,
        };
        try {
            const r = await fetch(`/api/predict/${model.endpoint}`, {
                method:'POST', headers:{'Content-Type':'application/json'},
                body: JSON.stringify(payload),
            });
            if (r.ok) return await r.json();
        } catch(e) { /* backend offline */ }
        return null;
    }

    function formatResult(result, modelId) {
        if (!result || result.error) return { label:'—', color:'#64748b', detail:'No response' };
        const model = ML_MODELS.find(m => m.id === modelId);
        if (!model) return { label:'?', color:'#64748b', detail:'' };
        if (model.type === 'classifier') {
            const pred = result.prediction || '?';
            const conf = Math.round((result.confidence || 0) * 100);
            const bad  = ['poor','bad','unsafe','industrial','sewage'].includes(pred.toLowerCase());
            return { label: pred, color: bad ? '#ef4444' : pred.toLowerCase()==='moderate' ? '#f59e0b' : '#10b981', detail:`${conf}% conf`, xai: result.explainability };
        }
        if (model.type === 'anomaly') {
            const det  = result.detected;
            const aType= result.anomaly_type || 'normal';
            return { label: det ? (aType==='contamination_spike'?'⚡ Spike':aType==='sensor_drift'?'📉 Drift':'⚠️ Anomaly') : '✅ Normal',
                     color: det ? (aType==='contamination_spike'?'#ef4444':'#f59e0b') : '#10b981',
                     detail: det ? `${aType.replace('_',' ')} ${Math.round((result.type_confidence||0)*100)}%` : 'clean' };
        }
        if (model.type === 'regression') {
            const val = result.value != null ? result.value.toFixed(1) : '—';
            return { label:`${val}`, color: result.value>60?'#ef4444':result.value>30?'#f59e0b':'#10b981',
                     detail: result.explainability?.primary_factor ? `↑ ${result.explainability.primary_factor}` : '' };
        }
        if (model.type === 'multi') {
            const risks = Object.entries(result).filter(([,v])=>v===true).map(([k])=>k.replace('disease_',''));
            return { label: risks.length ? risks.join(', ') : 'No Risk', color: risks.length?'#ef4444':'#10b981', detail:`${risks.length} risk(s)` };
        }
        if (model.type === 'forecast') {
            const parts = [];
            if (result.ph!=null)        parts.push(`pH ${result.ph.toFixed(2)}`);
            if (result.turbidity!=null) parts.push(`T ${result.turbidity.toFixed(1)}`);
            return { label: parts[0]||'—', color:'#818cf8', detail: parts.slice(1).join(' · ')||'forecast' };
        }
        return { label:'?', color:'#94a3b8', detail:'' };
    }

    // ── Streaming ─────────────────────────────────────────────────────────────
    function startStream(nodeId) {
        const node = nodes.find(n => n.id === nodeId);
        if (!node || node.kind !== 'sensor' || streamTimers[nodeId]) return;
        node.streaming = true;
        streamTimers[nodeId] = setInterval(async () => {
            const noisy = applyNoise(node);
            // find wired model nodes
            const connectedWires = wires.filter(w => w.fromId === nodeId);
            for (const wire of connectedWires) {
                const modelNode = nodes.find(n => n.id === wire.toId && n.kind === 'model');
                if (!modelNode) continue;
                const result    = await callML(modelNode.data.id, noisy, nodeId);
                const formatted = formatResult(result, modelNode.data.id);
                modelNode.lastResult = { raw: result, formatted, timestamp: Date.now() };
                modelNode.history = modelNode.history || [];
                modelNode.history.push({ ts: Date.now(), val: noisy.ph, res: formatted });
                if (modelNode.history.length > 30) modelNode.history.shift();
                refreshModelNode(modelNode.id);
            }
            node.lastNoisy = noisy;
            node.history = node.history || [];
            node.history.push({ ts: Date.now(), val: noisy.ph });
            if (node.history.length > 30) node.history.shift();
            refreshSensorNode(nodeId);
            updateSparkline(nodeId);
            animateWires(nodeId);
        }, node.interval || 3000);
        refreshSensorNode(nodeId);
    }

    function stopStream(nodeId) {
        const node = nodes.find(n => n.id === nodeId);
        if (node) node.streaming = false;
        clearInterval(streamTimers[nodeId]);
        delete streamTimers[nodeId];
        refreshSensorNode(nodeId);
    }

    // ── Wire animation ────────────────────────────────────────────────────────
    function animateWires(fromId) {
        wires.filter(w => w.fromId === fromId).forEach(w => {
            const path = document.getElementById(`wire-path-${w.id}`);
            if (!path) return;
            path.classList.remove('wire-pulse');
            void path.offsetWidth;
            path.classList.add('wire-pulse');
        });
    }
    // ── Node position helpers ─────────────────────────────────────────────────
    function getNodeCenter(nodeId) {
        const el = document.getElementById(`node-${nodeId}`);
        if (!el || !canvasEl) return { x:0, y:0 };
        const cr = canvasEl.getBoundingClientRect();
        const nr = el.getBoundingClientRect();
        return { x: nr.left - cr.left + nr.width / 2, y: nr.top - cr.top + nr.height / 2 };
    }

    function getPortPos(nodeId, side) {
        const el = document.getElementById(`node-${nodeId}`);
        if (!el || !canvasEl) return { x:0, y:0 };
        const cr = canvasEl.getBoundingClientRect();
        const nr = el.getBoundingClientRect();
        if (side === 'right') return { x: nr.right - cr.left, y: nr.top - cr.top + nr.height / 2 };
        return { x: nr.left - cr.left, y: nr.top - cr.top + nr.height / 2 };
    }

    // ── SVG wire drawing ──────────────────────────────────────────────────────
    function buildWirePath(x1, y1, x2, y2) {
        const cx = (x1 + x2) / 2;
        return `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`;
    }

    function redrawWires() {
        if (!svgEl) return;
        let html = '';
        wires.forEach(w => {
            const from = nodes.find(n => n.id === w.fromId);
            const to   = nodes.find(n => n.id === w.toId);
            if (!from || !to) return;
            const p1 = getPortPos(w.fromId, 'right');
            const p2 = getPortPos(w.toId,   'left');
            const isActive = from.streaming;
            const modelColor = to.kind === 'model' ? (to.data.color || '#00d4ff') : '#00d4ff';
            html += `
                <g class="wire-group" id="wire-group-${w.id}">
                    <path id="wire-path-${w.id}"
                        d="${buildWirePath(p1.x, p1.y, p2.x, p2.y)}"
                        fill="none"
                        stroke="${isActive ? modelColor : 'rgba(255,255,255,0.15)'}"
                        stroke-width="${isActive ? 2.5 : 1.5}"
                        stroke-dasharray="${isActive ? 'none' : '6,4'}"
                        class="wire-path ${isActive ? 'wire-active' : ''}"
                    />
                    <circle class="wire-packet ${isActive ? 'packet-run' : ''}"
                        id="wire-pkt-${w.id}" r="4" fill="${modelColor}" opacity="${isActive ? 1 : 0}">
                        <animateMotion dur="${(from.interval||3000)/1000}s" repeatCount="indefinite"
                            path="${buildWirePath(p1.x, p1.y, p2.x, p2.y)}" />
                    </circle>
                    <text x="${(p1.x+p2.x)/2}" y="${(p1.y+p2.y)/2 - 8}"
                        fill="rgba(255,255,255,0.35)" font-size="9" text-anchor="middle"
                        font-family="JetBrains Mono, monospace">
                        ${isActive ? '▶ live' : ''}
                    </text>
                    <path d="${buildWirePath(p1.x, p1.y, p2.x, p2.y)}"
                        fill="none" stroke="transparent" stroke-width="14"
                        class="wire-hitbox" data-wire="${w.id}"
                        onclick="IoTSensorNetworkModule.deleteWire('${w.id}')"
                        style="cursor:pointer;" title="Click to delete wire" />
                </g>`;
        });
        // drag wire preview
        if (wireDrag) {
            const p1 = getPortPos(wireDrag.fromId, 'right');
            html += `<path d="${buildWirePath(p1.x, p1.y, wireDrag.x2, wireDrag.y2)}"
                fill="none" stroke="rgba(0,212,255,0.6)" stroke-width="2" stroke-dasharray="6,3" />`;
        }
        svgEl.innerHTML = html;
    }

    // ── Sparklines ────────────────────────────────────────────────────────────
    function initSparkline(nodeId) {
        const canvas = document.getElementById(`spark-${nodeId}`);
        if (!canvas) return;
        if (sparkCharts[nodeId]) { try { sparkCharts[nodeId].destroy(); } catch(e){} }
        const node = nodes.find(n => n.id === nodeId);
        if (!node) return;
        const hist = (node.history || []).slice(-20);
        sparkCharts[nodeId] = new Chart(canvas, {
            type:'line',
            data:{ labels: hist.map((_,i)=>i),
                   datasets:[{ data: hist.map(h=>h.val||0),
                       borderColor: node.streaming ? '#00d4ff' : '#475569',
                       backgroundColor: node.streaming ? 'rgba(0,212,255,0.08)' : 'transparent',
                       borderWidth:1.5, pointRadius:0, tension:0.4, fill:true }] },
            options:{ responsive:true, maintainAspectRatio:false, animation:false,
                plugins:{ legend:{display:false}, tooltip:{enabled:false} },
                scales:{ x:{display:false}, y:{display:false} } },
        });
    }

    function updateSparkline(nodeId) {
        const chart = sparkCharts[nodeId];
        const node  = nodes.find(n => n.id === nodeId);
        if (!chart || !node) return;
        const hist = (node.history || []).slice(-20);
        chart.data.labels = hist.map((_,i)=>i);
        chart.data.datasets[0].data = hist.map(h=>h.val||0);
        chart.data.datasets[0].borderColor = node.streaming ? '#00d4ff' : '#475569';
        chart.update('none');
    }

    // ── Node DOM refresh (partial, no full re-render) ─────────────────────────
    function refreshSensorNode(nodeId) {
        const node = nodes.find(n => n.id === nodeId);
        if (!node) return;
        const el = document.getElementById(`node-${nodeId}`);
        if (!el) return;
        const isOn = node.streaming;
        const noisy = node.lastNoisy || node.values;
        const cat   = SENSOR_CATALOGUE.find(c => c.type === node.data.type) || SENSOR_CATALOGUE[0];

        // update status dot
        const dot = el.querySelector('.node-status-dot');
        if (dot) { dot.className = `node-status-dot ${isOn ? 'dot-on' : 'dot-off'}`; }

        // update value display
        const valEl = el.querySelector('.node-live-val');
        if (valEl) {
            const v = noisy[cat.key] != null ? noisy[cat.key] : node.values[cat.key];
            const inSafe = v >= cat.safe[0] && v <= cat.safe[1];
            valEl.textContent = `${typeof v==='number' ? v.toFixed(2) : v} ${cat.unit}`;
            valEl.style.color = inSafe ? '#10b981' : '#ef4444';
        }

        // update stream button
        const btn = el.querySelector('.node-stream-btn');
        if (btn) {
            btn.textContent = isOn ? '⏹' : '▶';
            btn.className   = `node-stream-btn ${isOn ? 'btn-stop' : 'btn-start'}`;
        }

        // update border glow
        el.className = `canvas-node sensor-node ${isOn ? 'node-streaming' : ''}`;
        redrawWires();
    }

    function refreshModelNode(nodeId) {
        const node = nodes.find(n => n.id === nodeId);
        if (!node) return;
        const el = document.getElementById(`node-${nodeId}`);
        if (!el) return;
        const res = node.lastResult?.formatted;
        const resEl = el.querySelector('.model-result');
        if (resEl && res) {
            resEl.innerHTML = `<span style="color:${res.color};font-weight:700;font-family:monospace;font-size:0.85rem;">${res.label}</span>
                <span style="color:#64748b;font-size:0.68rem;display:block;margin-top:2px;">${res.detail}</span>`;
        }
        redrawWires();
    }
    // ── Render a sensor node ──────────────────────────────────────────────────
    function renderSensorNodeHTML(node) {
        const cat   = SENSOR_CATALOGUE.find(c => c.type === node.data.type) || SENSOR_CATALOGUE[0];
        const isOn  = node.streaming;
        const noisy = node.lastNoisy || node.values;
        const v     = noisy[cat.key] != null ? noisy[cat.key] : node.values[cat.key];
        const inSafe= v >= cat.safe[0] && v <= cat.safe[1];

        return `
        <div class="canvas-node sensor-node ${isOn ? 'node-streaming' : ''}"
             id="node-${node.id}"
             style="left:${node.x}px;top:${node.y}px;"
             data-id="${node.id}">
            <div class="node-drag-handle" data-drag="${node.id}">
                <span class="node-hw-icon" style="color:${cat.color}">${cat.icon}</span>
                <span class="node-title">${node.data.label || cat.label}</span>
                <span class="node-status-dot ${isOn ? 'dot-on' : 'dot-off'}"></span>
            </div>
            <div class="node-hw-badge">${cat.hw}</div>
            <div class="node-body">
                <div class="node-live-val" style="color:${inSafe?'#10b981':'#ef4444'}">
                    ${typeof v==='number' ? v.toFixed(2) : v} ${cat.unit}
                </div>
                <div class="node-sparkline-wrap">
                    <canvas id="spark-${node.id}" width="100" height="32"></canvas>
                </div>
                <div class="node-noise-row">
                    <select class="node-noise-sel" onchange="IoTSensorNetworkModule.setNoise('${node.id}',this.value)">
                        <option value="normal"  ${node.noiseMode==='normal' ?'selected':''}>🟢 Normal</option>
                        <option value="spike"   ${node.noiseMode==='spike'  ?'selected':''}>🔴 Spike</option>
                        <option value="drift"   ${node.noiseMode==='drift'  ?'selected':''}>🟡 Drift</option>
                    </select>
                    <span class="node-interval">${node.interval}ms</span>
                </div>
                <div class="node-slider-row">
                    <input type="range" min="${cat.min}" max="${cat.max}" step="${cat.type==='tds'?1:0.01}"
                        value="${node.values[cat.key] || cat.default}"
                        class="node-slider"
                        oninput="IoTSensorNetworkModule.setVal('${node.id}','${cat.key}',this.value,this)"
                        style="accent-color:${cat.color}">
                </div>
            </div>
            <div class="node-footer">
                <button class="node-stream-btn ${isOn?'btn-stop':'btn-start'}"
                    onclick="IoTSensorNetworkModule.toggleStream('${node.id}')">
                    ${isOn ? '⏹' : '▶'}
                </button>
                <button class="node-del-btn" onclick="IoTSensorNetworkModule.deleteNode('${node.id}')">✕</button>
            </div>
            <!-- output port -->
            <div class="node-port port-out" data-port-from="${node.id}" title="Drag to connect ML model"></div>
        </div>`;
    }

    // ── Render a model node ───────────────────────────────────────────────────
    function renderModelNodeHTML(node) {
        const model = node.data;
        const res   = node.lastResult?.formatted;
        return `
        <div class="canvas-node model-node"
             id="node-${node.id}"
             style="left:${node.x}px;top:${node.y}px;border-color:${model.color}33;"
             data-id="${node.id}">
            <div class="node-drag-handle" data-drag="${node.id}">
                <span style="font-size:1.2rem;">${model.icon}</span>
                <span class="node-title">${model.label}</span>
            </div>
            <div class="node-hw-badge" style="color:${model.color}">/api/predict/${model.endpoint}</div>
            <div class="node-body">
                <div class="model-result">
                    ${res
                        ? `<span style="color:${res.color};font-weight:700;font-family:monospace;font-size:0.85rem;">${res.label}</span>
                           <span style="color:#64748b;font-size:0.68rem;display:block;margin-top:2px;">${res.detail}</span>`
                        : `<span style="color:#475569;font-size:0.78rem;font-style:italic;">Waiting for data…</span>`
                    }
                </div>
            </div>
            <div class="node-footer">
                <button class="node-del-btn" onclick="IoTSensorNetworkModule.deleteNode('${node.id}')">✕</button>
            </div>
            <!-- input port -->
            <div class="node-port port-in" data-port-to="${node.id}" title="Connect sensor here"></div>
        </div>`;
    }

    // ── Build default layout ──────────────────────────────────────────────────
    function buildDefaultLayout() {
        if (initialized) return;
        initialized = true;

        // Sensor column (left side)
        const sensorDefs = [
            { type:'ph',          model:'health',     noiseMode:'normal', interval:3000, values:{ ph:7.1, turbidity:8.0, tds:380, do2:7.0, temp:24, chlorine:0.3, conductivity:570, hardness:152, rainfall:0, humidity:65 } },
            { type:'temp',        model:'health',     noiseMode:'normal', interval:3000, values:{ ph:7.1, turbidity:8.0, tds:380, do2:7.0, temp:24, chlorine:0.3, conductivity:570, hardness:152, rainfall:0, humidity:65 } },
            { type:'turbidity',   model:'anomaly',    noiseMode:'spike',  interval:2000, values:{ ph:6.8, turbidity:18.0,tds:620, do2:4.5, temp:26, chlorine:0.0, conductivity:930, hardness:248, rainfall:0, humidity:75 } },
            { type:'tds',         model:'pollution',  noiseMode:'spike',  interval:3500, values:{ ph:6.5, turbidity:12.0,tds:520, do2:5.2, temp:25, chlorine:0.1, conductivity:780, hardness:208, rainfall:0, humidity:68 } },
            { type:'do2',         model:'disease',    noiseMode:'normal', interval:4000, values:{ ph:7.2, turbidity:0.8, tds:180, do2:9.0, temp:21, chlorine:2.0, conductivity:270, hardness:72,  rainfall:0, humidity:55 } },
            { type:'chlorine',    model:'short-term', noiseMode:'normal', interval:4000, values:{ ph:7.4, turbidity:3.0, tds:280, do2:8.5, temp:22, chlorine:0.5, conductivity:420, hardness:112, rainfall:0, humidity:70 } },
            { type:'conductivity',model:'degradation',noiseMode:'drift',  interval:5000, values:{ ph:7.6, turbidity:1.5, tds:310, do2:6.5, temp:20, chlorine:0.1, conductivity:465, hardness:124, rainfall:0, humidity:60 } },
            { type:'hardness',    model:'community',  noiseMode:'normal', interval:5000, values:{ ph:7.0, turbidity:4.5, tds:340, do2:7.2, temp:23, chlorine:0.4, conductivity:510, hardness:136, rainfall:2.0,humidity:72 } },
            { type:'rainfall',    model:'geo',        noiseMode:'normal', interval:4500, values:{ ph:7.3, turbidity:2.8, tds:260, do2:8.0, temp:22, chlorine:0.6, conductivity:390, hardness:104, rainfall:0, humidity:63 } },
            { type:'humidity',    model:'forecast',   noiseMode:'normal', interval:5000, values:{ ph:6.8, turbidity:2.5, tds:50,  do2:9.5, temp:22, chlorine:0.0, conductivity:75,  hardness:20,  rainfall:1.5,humidity:80 } },
        ];

        const sensorX = 40;
        const modelX  = 480;
        const rowH    = 170;
        const startY  = 20;

        sensorDefs.forEach((def, i) => {
            const cat = SENSOR_CATALOGUE.find(c => c.type === def.type);
            const sId = `viot-${nodeIdSeq++}`;
            const mId = `viot-${nodeIdSeq++}`;
            const model = ML_MODELS.find(m => m.id === def.model);

            nodes.push({ id:sId, kind:'sensor', x:sensorX, y:startY + i*rowH,
                data:{ type:def.type, label:cat.label },
                streaming:false, interval:def.interval, noiseMode:def.noiseMode,
                values:{ ...def.values }, lastNoisy:null, history:[] });

            nodes.push({ id:mId, kind:'model', x:modelX, y:startY + i*rowH + 30,
                data:model, lastResult:null, history:[] });

            wires.push({ id:`w${wireIdSeq++}`, fromId:sId, toId:mId });
        });
    }
    // ── Main render ───────────────────────────────────────────────────────────
    function render() {
        buildDefaultLayout();
        const container = document.getElementById('page-iot-sensor-network');
        const activeCount = nodes.filter(n => n.kind==='sensor' && n.streaming).length;
        const totalPreds  = nodes.filter(n => n.kind==='model').reduce((s,n)=>(n.history||[]).length+s,0);

        container.innerHTML = `
        <!-- Header -->
        <div class="module-header">
            <div class="module-title-section">
                <h2>📡 Virtual IoT Sensor Network</h2>
                <p class="module-subtitle">Drag sensors & models freely · Drag output port → input port to wire · Click wire to delete</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <div class="iot-net-stat"><span class="iot-status-dot ${activeCount>0?'active':'idle'}"></span>${activeCount} streaming</div>
                <div class="iot-net-stat">📦 ${totalPreds} predictions</div>
                <button class="btn-primary" onclick="IoTSensorNetworkModule.startAll()">▶ Start All</button>
                <button class="btn-secondary" onclick="IoTSensorNetworkModule.stopAll()">⏹ Stop All</button>
                <button class="btn-secondary" onclick="IoTSensorNetworkModule.showAddPanel()">+ Add Node</button>
                <button class="btn-secondary" onclick="IoTSensorNetworkModule.resetLayout()">↺ Reset</button>
            </div>
        </div>

        <!-- Pipeline summary bar -->
        <div class="iot-pipeline-banner" style="margin-bottom:12px;">
            <div class="iot-pipeline-node sensors-node">
                <div class="iot-pn-icon">📡</div>
                <div class="iot-pn-title">Sensors</div>
                <div class="iot-pn-sub">${nodes.filter(n=>n.kind==='sensor').length} nodes</div>
            </div>
            <div class="iot-pipeline-wire ${activeCount>0?'wire-active':''}">
                <div class="iot-wire-line"></div>
                <div class="iot-wire-packet ${activeCount>0?'packet-animate':''}"></div>
                <div class="iot-wire-label">SVG wires</div>
            </div>
            <div class="iot-pipeline-node backend-node">
                <div class="iot-pn-icon">⚡</div>
                <div class="iot-pn-title">FastAPI</div>
                <div class="iot-pn-sub">/api/predict/*</div>
            </div>
            <div class="iot-pipeline-wire ${activeCount>0?'wire-active':''}">
                <div class="iot-wire-line"></div>
                <div class="iot-wire-packet ${activeCount>0?'packet-animate':''}"></div>
                <div class="iot-wire-label">inference</div>
            </div>
            <div class="iot-pipeline-node ml-node">
                <div class="iot-pn-icon">🧠</div>
                <div class="iot-pn-title">ML Models</div>
                <div class="iot-pn-sub">${nodes.filter(n=>n.kind==='model').length} active</div>
            </div>
            <div class="iot-pipeline-wire ${activeCount>0?'wire-active':''}">
                <div class="iot-wire-line"></div>
                <div class="iot-wire-packet ${activeCount>0?'packet-animate':''}"></div>
                <div class="iot-wire-label">XAI result</div>
            </div>
            <div class="iot-pipeline-node result-node">
                <div class="iot-pn-icon">📊</div>
                <div class="iot-pn-title">Predictions</div>
                <div class="iot-pn-sub">${totalPreds} total</div>
            </div>
        </div>

        <!-- Canvas -->
        <div class="iot-canvas-wrap">
            <svg class="iot-canvas-svg" id="iot-svg"></svg>
            <div class="iot-canvas" id="iot-canvas">
                ${nodes.map(n => n.kind==='sensor' ? renderSensorNodeHTML(n) : renderModelNodeHTML(n)).join('')}
            </div>
        </div>

        <!-- Add node panel -->
        <div id="iot-add-panel" class="iot-add-panel" style="display:none;">
            <div class="iot-add-panel-inner">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                    <strong style="font-size:0.95rem;">Add Node</strong>
                    <button onclick="IoTSensorNetworkModule.hideAddPanel()" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-size:1.1rem;">✕</button>
                </div>
                <div style="margin-bottom:10px;font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;">Sensors</div>
                <div class="iot-add-grid">
                    ${SENSOR_CATALOGUE.map(cat => `
                        <button class="iot-add-chip" onclick="IoTSensorNetworkModule.addSensorNode('${cat.type}')" style="border-color:${cat.color}33;">
                            <span>${cat.icon}</span>
                            <span>${cat.label}</span>
                            <span style="font-size:0.62rem;color:var(--text-muted);">${cat.hw}</span>
                        </button>`).join('')}
                </div>
                <div style="margin:14px 0 10px;font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;">ML Models</div>
                <div class="iot-add-grid">
                    ${ML_MODELS.map(m => `
                        <button class="iot-add-chip" onclick="IoTSensorNetworkModule.addModelNode('${m.id}')" style="border-color:${m.color}33;">
                            <span>${m.icon}</span>
                            <span>${m.label}</span>
                        </button>`).join('')}
                </div>
            </div>
        </div>
        `;

        canvasEl = document.getElementById('iot-canvas');
        svgEl    = document.getElementById('iot-svg');

        setTimeout(() => {
            redrawWires();
            nodes.filter(n=>n.kind==='sensor').forEach(n => initSparkline(n.id));
            setupDrag();
            setupPortDrag();
        }, 60);
    }

    // ── Drag-and-drop nodes ───────────────────────────────────────────────────
    function setupDrag() {
        if (!canvasEl) return;
        canvasEl.addEventListener('mousedown', onMouseDown);
        canvasEl.addEventListener('mousemove', onMouseMove);
        canvasEl.addEventListener('mouseup',   onMouseUp);
        canvasEl.addEventListener('mouseleave',onMouseUp);
    }

    function onMouseDown(e) {
        const handle = e.target.closest('[data-drag]');
        if (!handle) return;
        const nodeId = handle.dataset.drag;
        const node   = nodes.find(n => n.id === nodeId);
        if (!node) return;
        const el = document.getElementById(`node-${nodeId}`);
        const cr = canvasEl.getBoundingClientRect();
        drag = { nodeId, ox: e.clientX - cr.left - node.x, oy: e.clientY - cr.top - node.y };
        el.style.zIndex = 100;
        e.preventDefault();
    }

    function onMouseMove(e) {
        if (!drag) return;
        const cr = canvasEl.getBoundingClientRect();
        const node = nodes.find(n => n.id === drag.nodeId);
        if (!node) return;
        node.x = Math.max(0, e.clientX - cr.left - drag.ox);
        node.y = Math.max(0, e.clientY - cr.top  - drag.oy);
        const el = document.getElementById(`node-${drag.nodeId}`);
        if (el) { el.style.left = node.x + 'px'; el.style.top = node.y + 'px'; }
        redrawWires();
    }

    function onMouseUp() {
        if (drag) {
            const el = document.getElementById(`node-${drag.nodeId}`);
            if (el) el.style.zIndex = '';
            drag = null;
        }
    }

    // ── Port drag (wire creation) ─────────────────────────────────────────────
    function setupPortDrag() {
        if (!canvasEl) return;
        canvasEl.addEventListener('mousedown', onPortDown);
        document.addEventListener('mousemove', onPortMove);
        document.addEventListener('mouseup',   onPortUp);
    }

    function onPortDown(e) {
        const port = e.target.closest('[data-port-from]');
        if (!port) return;
        wireDrag = { fromId: port.dataset.portFrom, x2: 0, y2: 0 };
        e.stopPropagation();
        e.preventDefault();
    }

    function onPortMove(e) {
        if (!wireDrag || !canvasEl) return;
        const cr = canvasEl.getBoundingClientRect();
        wireDrag.x2 = e.clientX - cr.left;
        wireDrag.y2 = e.clientY - cr.top;
        redrawWires();
    }

    function onPortUp(e) {
        if (!wireDrag) return;
        const target = e.target.closest('[data-port-to]');
        if (target) {
            const toId = target.dataset.portTo;
            // avoid duplicate wires
            const exists = wires.find(w => w.fromId===wireDrag.fromId && w.toId===toId);
            if (!exists) {
                wires.push({ id:`w${wireIdSeq++}`, fromId:wireDrag.fromId, toId });
            }
        }
        wireDrag = null;
        redrawWires();
    }
    // ── Public API ────────────────────────────────────────────────────────────
    function toggleStream(nodeId) {
        const node = nodes.find(n => n.id === nodeId);
        if (!node) return;
        node.streaming ? stopStream(nodeId) : startStream(nodeId);
    }

    function startAll() {
        nodes.filter(n => n.kind==='sensor' && !n.streaming).forEach(n => startStream(n.id));
    }

    function stopAll() {
        nodes.filter(n => n.kind==='sensor' && n.streaming).forEach(n => stopStream(n.id));
    }

    function setNoise(nodeId, mode) {
        const node = nodes.find(n => n.id === nodeId);
        if (node) node.noiseMode = mode;
    }

    function setVal(nodeId, key, val, inputEl) {
        const node = nodes.find(n => n.id === nodeId);
        if (!node) return;
        node.values[key] = parseFloat(val);
        const valEl = document.querySelector(`#node-${nodeId} .node-live-val`);
        const cat   = SENSOR_CATALOGUE.find(c => c.key === key);
        if (valEl && cat) {
            const v = parseFloat(val);
            const inSafe = v >= cat.safe[0] && v <= cat.safe[1];
            valEl.textContent = `${v.toFixed(2)} ${cat.unit}`;
            valEl.style.color = inSafe ? '#10b981' : '#ef4444';
        }
    }

    function deleteNode(nodeId) {
        stopStream(nodeId);
        if (sparkCharts[nodeId]) { try { sparkCharts[nodeId].destroy(); } catch(e){} delete sparkCharts[nodeId]; }
        nodes  = nodes.filter(n => n.id !== nodeId);
        wires  = wires.filter(w => w.fromId !== nodeId && w.toId !== nodeId);
        const el = document.getElementById(`node-${nodeId}`);
        if (el) el.remove();
        redrawWires();
    }

    function deleteWire(wireId) {
        wires = wires.filter(w => w.id !== wireId);
        redrawWires();
    }

    function addSensorNode(type) {
        const cat = SENSOR_CATALOGUE.find(c => c.type === type) || SENSOR_CATALOGUE[0];
        const id  = `viot-${nodeIdSeq++}`;
        nodes.push({ id, kind:'sensor', x:60, y:60 + nodes.length * 30,
            data:{ type, label:cat.label },
            streaming:false, interval:3000, noiseMode:'normal',
            values:{ ph:7.2, turbidity:2.0, tds:250, do2:8.0, temp:22, chlorine:1.0,
                     conductivity:375, hardness:100, rainfall:0, humidity:60,
                     [cat.key]: cat.default },
            lastNoisy:null, history:[] });
        hideAddPanel();
        const canvas = document.getElementById('iot-canvas');
        if (canvas) {
            const div = document.createElement('div');
            div.innerHTML = renderSensorNodeHTML(nodes[nodes.length-1]);
            canvas.appendChild(div.firstElementChild);
            setTimeout(() => { initSparkline(id); redrawWires(); }, 30);
        }
    }

    function addModelNode(modelId) {
        const model = ML_MODELS.find(m => m.id === modelId);
        if (!model) return;
        const id = `viot-${nodeIdSeq++}`;
        nodes.push({ id, kind:'model', x:500, y:60 + nodes.length * 30,
            data:model, lastResult:null, history:[] });
        hideAddPanel();
        const canvas = document.getElementById('iot-canvas');
        if (canvas) {
            const div = document.createElement('div');
            div.innerHTML = renderModelNodeHTML(nodes[nodes.length-1]);
            canvas.appendChild(div.firstElementChild);
            setTimeout(() => redrawWires(), 30);
        }
    }

    function showAddPanel() {
        const p = document.getElementById('iot-add-panel');
        if (p) p.style.display = 'flex';
    }

    function hideAddPanel() {
        const p = document.getElementById('iot-add-panel');
        if (p) p.style.display = 'none';
    }

    function resetLayout() {
        stopAll();
        Object.keys(sparkCharts).forEach(id => { try { sparkCharts[id].destroy(); } catch(e){} });
        sparkCharts  = {};
        streamTimers = {};
        nodes        = [];
        wires        = [];
        nodeIdSeq    = 1;
        wireIdSeq    = 1;
        initialized  = false;
        render();
    }

    function update() {
        if (document.getElementById('page-iot-sensor-network')?.classList.contains('active')) {
            redrawWires();
        }
    }

    return { render, update, toggleStream, startAll, stopAll, setNoise, setVal,
             deleteNode, deleteWire, addSensorNode, addModelNode,
             showAddPanel, hideAddPanel, resetLayout };
})();