/* ===================================================================
   Alert Center — Automated Real Notification System
   - Add/edit/remove recipients with name, email, phone, role
   - Per-recipient channel toggles (email / SMS / push)
   - Per-recipient severity filter (critical only / high+ / all)
   - Auto-dispatch: watches sensor data every tick, fires automatically
   - In-browser Web Push notifications (no server needed)
   - Real delivery log with timestamps and status
   =================================================================== */

const AlertCenterModule = (() => {

    // ── Storage keys ──────────────────────────────────────────────────────────
    const KEY_RECIPIENTS  = 'aq_recipients';
    const KEY_RULES       = 'aq_alert_rules';
    const KEY_LOG         = 'aq_dispatch_log';
    const KEY_AUTO        = 'aq_auto_dispatch';
    const KEY_SEEN        = 'aq_seen_alerts';

    // ── State ─────────────────────────────────────────────────────────────────
    let serverConfig   = null;
    let autoInterval   = null;
    let dispatchLog    = [];
    let seenAlertIds   = new Set();
    let currentTab     = 'alerts';

    // ── Persistence helpers ───────────────────────────────────────────────────
    const load  = (k, def) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? def; } catch { return def; } };
    const save  = (k, v)   => localStorage.setItem(k, JSON.stringify(v));

    function loadRecipients()  { return load(KEY_RECIPIENTS, []); }
    function saveRecipients(v) { save(KEY_RECIPIENTS, v); }
    function loadRules()       { return load(KEY_RULES, defaultRules()); }
    function saveRules(v)      { save(KEY_RULES, v); }
    function isAutoOn()        { return load(KEY_AUTO, false); }
    function setAuto(v)        { save(KEY_AUTO, v); }

    function defaultRules() {
        return [
            { id:'r1', name:'Unsafe Water Quality', enabled:true, condition:'wqi_below', threshold:60,  severity:'critical', channels:['email','sms','push'] },
            { id:'r2', name:'Extreme pH',           enabled:true, condition:'ph_extreme', threshold:0,   severity:'critical', channels:['email','sms','push'] },
            { id:'r3', name:'High Turbidity',       enabled:true, condition:'turbidity_above', threshold:10, severity:'high', channels:['email','push'] },
            { id:'r4', name:'Low Dissolved O₂',     enabled:true, condition:'do_below', threshold:5,    severity:'high',     channels:['email','push'] },
            { id:'r5', name:'Critical Anomaly',     enabled:true, condition:'anomaly_critical', threshold:0, severity:'critical', channels:['email','sms','push'] },
            { id:'r6', name:'High TDS',             enabled:true, condition:'tds_above', threshold:800, severity:'medium',   channels:['email'] },
            { id:'r7', name:'Heavy Rainfall',       enabled:true, condition:'rainfall_above', threshold:20, severity:'medium', channels:['email','push'] },
        ];
    }

    // ── Alert generation ──────────────────────────────────────────────────────
    function generateAlerts() {
        const readings = DataEngine.currentReadings;
        const rules    = loadRules().filter(r => r.enabled);
        const alerts   = [];
        const now      = Date.now();

        DataEngine.SOURCES.forEach(src => {
            const reading = readings[src.id];
            if (!reading) return;
            const wqi      = DataEngine.computeWQI(reading);
            const anomalies= PredictionEngine.detectAnomalies(src.id);

            rules.forEach(rule => {
                let triggered = false;
                let title = '', message = '';

                switch (rule.condition) {
                    case 'wqi_below':
                        triggered = wqi < rule.threshold;
                        title   = `⚠️ Unsafe Water — ${src.name}`;
                        message = `WQI at ${wqi}/100 (threshold: ${rule.threshold}) at ${src.name}. Water is NOT safe for consumption.`;
                        break;
                    case 'ph_extreme':
                        triggered = reading.pH < 6.0 || reading.pH > 9.5;
                        title   = `🧪 Extreme pH — ${src.name}`;
                        message = `pH at ${reading.pH.toFixed(2)} (safe: 6.5–8.5) at ${src.name}. ${reading.pH < 6 ? 'Acidic — corrosion risk.' : 'Alkaline — GI risk.'}`;
                        break;
                    case 'turbidity_above':
                        triggered = reading.turbidity > rule.threshold;
                        title   = `🌊 High Turbidity — ${src.name}`;
                        message = `Turbidity at ${reading.turbidity.toFixed(1)} NTU (limit: ${rule.threshold}) at ${src.name}.`;
                        break;
                    case 'do_below':
                        triggered = reading.dissolvedOxygen < rule.threshold;
                        title   = `💨 Low DO₂ — ${src.name}`;
                        message = `Dissolved O₂ at ${reading.dissolvedOxygen.toFixed(2)} mg/L (safe: ≥${rule.threshold}) at ${src.name}.`;
                        break;
                    case 'anomaly_critical':
                        triggered = anomalies.criticalCount > 0;
                        title   = `🚨 Critical Anomaly — ${src.name}`;
                        message = `${anomalies.criticalCount} critical anomaly at ${src.name}. ${anomalies.anomalies[0]?.message || 'Sudden deviation.'}`;
                        break;
                    case 'tds_above':
                        triggered = reading.tds > rule.threshold;
                        title   = `💧 High TDS — ${src.name}`;
                        message = `TDS at ${Math.round(reading.tds)} mg/L (limit: ${rule.threshold}) at ${src.name}.`;
                        break;
                    case 'rainfall_above':
                        triggered = (DataEngine.weatherData.current?.rainfall || 0) > rule.threshold;
                        title   = `🌧️ Heavy Rainfall Advisory`;
                        message = `Rainfall at ${DataEngine.weatherData.current?.rainfall || 0}mm. Turbidity spikes expected in 24–48h.`;
                        break;
                }

                if (triggered) {
                    alerts.push({
                        id: `${rule.id}-${src.id}`,
                        ruleId: rule.id,
                        type: rule.severity === 'critical' ? 'danger' : rule.severity === 'high' ? 'warning' : 'info',
                        severity: rule.severity,
                        title, message,
                        zone: src.name,
                        timestamp: now,
                        channels: rule.channels,
                        acknowledged: false,
                    });
                }
            });
        });

        return alerts.sort((a, b) => {
            const order = { critical:0, high:1, medium:2, low:3 };
            return (order[a.severity] ?? 4) - (order[b.severity] ?? 4);
        });
    }

    // ── Notification delivery ─────────────────────────────────────────────────
    async function callBackend(channel, recipient, subject, message) {
        try {
            const r = await fetch('/api/alerts/notify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ channel, recipient, subject, message }),
            });
            return await r.json();
        } catch (e) {
            return { success: false, message: `Network error: ${e.message}` };
        }
    }

    async function sendPush(title, body) {
        if (!('Notification' in window)) return { success: false, message: 'Browser does not support notifications' };
        if (Notification.permission === 'denied') return { success: false, message: 'Push notifications blocked by browser' };
        if (Notification.permission !== 'granted') {
            const perm = await Notification.requestPermission();
            if (perm !== 'granted') return { success: false, message: 'Push permission denied by user' };
        }
        try {
            new Notification(`AquaPredict: ${title}`, {
                body,
                icon: '/favicon.ico',
                badge: '/favicon.ico',
                tag: 'aquapredict-alert',
                requireInteraction: true,
            });
            return { success: true, message: 'Push notification shown' };
        } catch (e) {
            return { success: false, message: e.message };
        }
    }

    async function dispatchToRecipients(alert, isAuto = false) {
        const recipients = loadRecipients().filter(r => r.active);
        if (recipients.length === 0) {
            if (!isAuto) showToast('⚠️ No active recipients. Add contacts in the Recipients tab.', 'warning');
            return [];
        }

        const results = [];
        const sevOrder = { critical:0, high:1, medium:2, low:3 };

        for (const r of recipients) {
            // Check recipient severity filter
            const minSev = r.minSeverity || 'medium';
            if (sevOrder[alert.severity] > sevOrder[minSev]) continue;

            for (const ch of alert.channels) {
                if (!r.channels?.includes(ch)) continue;

                let res;
                if (ch === 'email' && r.email) {
                    res = await callBackend('email', r.email, alert.title, alert.message);
                } else if (ch === 'sms' && r.phone) {
                    res = await callBackend('sms', r.phone, '', alert.message);
                } else if (ch === 'push') {
                    res = await sendPush(alert.title, alert.message);
                } else {
                    continue;
                }
                results.push({ name: r.name, role: r.role || '', channel: ch, ...res });
            }
        }

        // Log it
        const entry = { ts: Date.now(), alertTitle: alert.title, severity: alert.severity, auto: isAuto, results };
        dispatchLog.unshift(entry);
        if (dispatchLog.length > 50) dispatchLog.pop();
        save(KEY_LOG, dispatchLog.slice(0, 50));

        // Update log panel if visible
        const logEl = document.getElementById('ac-dispatch-log');
        if (logEl) renderLogInto(logEl);

        return results;
    }

    // ── Auto-dispatch engine ──────────────────────────────────────────────────
    function startAutoDispatch() {
        if (autoInterval) return;
        setAuto(true);
        seenAlertIds = new Set(load(KEY_SEEN, []));

        autoInterval = setInterval(async () => {
            const alerts = generateAlerts();
            for (const alert of alerts) {
                if (seenAlertIds.has(alert.id)) continue;
                seenAlertIds.add(alert.id);
                save(KEY_SEEN, [...seenAlertIds].slice(-200));
                await dispatchToRecipients(alert, true);
                showToast(`🔔 Auto-dispatched: ${alert.title}`, alert.type === 'danger' ? 'danger' : 'warning');
            }
            updateAutoStatusBadge();
        }, 15000); // check every 15 seconds

        updateAutoStatusBadge();
        showToast('✅ Auto-dispatch enabled — monitoring every 15s', 'success');
    }

    function stopAutoDispatch() {
        clearInterval(autoInterval);
        autoInterval = null;
        setAuto(false);
        updateAutoStatusBadge();
        showToast('⏹ Auto-dispatch stopped', 'info');
    }

    function updateAutoStatusBadge() {
        const badge = document.getElementById('ac-auto-badge');
        const btn   = document.getElementById('ac-auto-btn');
        const isOn  = !!autoInterval;
        if (badge) {
            badge.textContent = isOn ? '🟢 AUTO ON' : '⚫ AUTO OFF';
            badge.className   = `ac-auto-badge ${isOn ? 'auto-on' : 'auto-off'}`;
        }
        if (btn) {
            btn.textContent = isOn ? '⏹ Stop Auto' : '▶ Start Auto';
            btn.className   = `btn-${isOn ? 'secondary' : 'primary'}`;
        }
    }
    // ── Toast ─────────────────────────────────────────────────────────────────
    function showToast(msg, type = 'info') {
        const old = document.getElementById('ac-toast');
        if (old) old.remove();
        const t = document.createElement('div');
        t.id = 'ac-toast';
        t.className = `ac-toast ac-toast-${type}`;
        t.innerHTML = msg;
        document.body.appendChild(t);
        setTimeout(() => t.classList.add('ac-toast-show'), 10);
        setTimeout(() => { t.classList.remove('ac-toast-show'); setTimeout(() => t.remove(), 400); }, 4000);
    }

    // ── Render helpers ────────────────────────────────────────────────────────
    function renderLogInto(el) {
        if (!dispatchLog.length) {
            el.innerHTML = `<div style="text-align:center;padding:40px;color:var(--text-muted);">No dispatches yet.</div>`;
            return;
        }
        el.innerHTML = dispatchLog.map(e => `
            <div class="ac-log-entry">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                    <span class="ac-log-title">${e.alertTitle}</span>
                    <div style="display:flex;gap:6px;">
                        <span class="ac-severity-badge sev-${e.severity}">${e.severity}</span>
                        ${e.auto ? '<span class="ac-auto-tag">AUTO</span>' : '<span class="ac-auto-tag manual-tag">MANUAL</span>'}
                        <span class="ac-log-time">${new Date(e.ts).toLocaleTimeString()}</span>
                    </div>
                </div>
                ${e.results.map(r => `
                    <div class="ac-log-result ${r.success ? 'log-ok' : 'log-fail'}">
                        ${r.success ? '✅' : '❌'}
                        <strong>${r.name}</strong>${r.role ? ` (${r.role})` : ''}
                        via <span class="notif-ch">${r.channel === 'email' ? '📧' : r.channel === 'sms' ? '📱' : '🔔'} ${r.channel}</span>
                        — ${r.message}
                    </div>`).join('')}
            </div>`).join('');
    }

    function recipientChannelChecks(r, idx) {
        return ['email','sms','push'].map(ch => `
            <label class="ac-ch-check" title="${ch}">
                <input type="checkbox" ${(r.channels||[]).includes(ch) ? 'checked' : ''}
                    onchange="AlertCenterModule.toggleChannel(${idx},'${ch}',this.checked)">
                ${ch === 'email' ? '📧' : ch === 'sms' ? '📱' : '🔔'}
            </label>`).join('');
    }

    // ── Main render ───────────────────────────────────────────────────────────
    async function render() {
        const container = document.getElementById('page-alert-center');
        if (!serverConfig) {
            try {
                const r = await fetch('/api/alerts/config');
                if (r.ok) serverConfig = await r.json();
            } catch {}
        }

        // Restore log from storage
        if (!dispatchLog.length) dispatchLog = load(KEY_LOG, []);

        const alerts     = generateAlerts();
        const recipients = loadRecipients();
        const rules      = loadRules();
        const isOn       = !!autoInterval;
        const unacked    = alerts.length;
        const dangerCount= alerts.filter(a => a.severity === 'critical').length;

        const badge = document.getElementById('badge-alerts');
        if (badge) { badge.style.display = unacked > 0 ? 'inline' : 'none'; badge.textContent = unacked; }

        const emailOk = serverConfig?.email?.configured;
        const smsOk   = serverConfig?.sms?.configured;

        container.innerHTML = `
        <!-- Header -->
        <div class="module-header">
            <div class="module-title-section">
                <h2>📱 Alert & Notification Center</h2>
                <p class="module-subtitle">Automated real-time alerts via Email · SMS · Push — add recipients, set rules, enable auto-dispatch</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <span id="ac-auto-badge" class="ac-auto-badge ${isOn ? 'auto-on' : 'auto-off'}">${isOn ? '🟢 AUTO ON' : '⚫ AUTO OFF'}</span>
                <button id="ac-auto-btn" class="btn-${isOn ? 'secondary' : 'primary'}"
                    onclick="AlertCenterModule.toggleAuto()">
                    ${isOn ? '⏹ Stop Auto' : '▶ Start Auto'}
                </button>
                <div class="module-status-badge ${dangerCount > 0 ? 'danger' : unacked > 0 ? 'warning' : 'safe'}">
                    <span>🔔</span><span>${unacked} Active Alerts</span>
                </div>
            </div>
        </div>

        <!-- KPIs -->
        <div class="degrade-stat-row" style="grid-template-columns:repeat(5,1fr);">
            <div class="degrade-stat"><div class="degrade-stat-value text-danger">${dangerCount}</div><div class="degrade-stat-label">Critical</div></div>
            <div class="degrade-stat"><div class="degrade-stat-value text-warning">${alerts.filter(a=>a.severity==='high').length}</div><div class="degrade-stat-label">High</div></div>
            <div class="degrade-stat"><div class="degrade-stat-value text-info">${alerts.filter(a=>a.severity==='medium').length}</div><div class="degrade-stat-label">Medium</div></div>
            <div class="degrade-stat"><div class="degrade-stat-value text-safe">${recipients.filter(r=>r.active).length}</div><div class="degrade-stat-label">Active Recipients</div></div>
            <div class="degrade-stat"><div class="degrade-stat-value text-info">${dispatchLog.length}</div><div class="degrade-stat-label">Dispatched</div></div>
        </div>

        <!-- Channel status bar -->
        <div class="ac-channel-bar">
            <div class="ac-ch-status ${emailOk ? 'ch-ok' : 'ch-warn'}">
                <span>📧</span>
                <div><strong>Email (SMTP)</strong><span>${emailOk ? serverConfig.email.user : 'Not configured — set SMTP_HOST, SMTP_USER, SMTP_PASS'}</span></div>
                <span class="pred-status ${emailOk ? 'safe' : 'warning'}">${emailOk ? 'READY' : 'SETUP NEEDED'}</span>
            </div>
            <div class="ac-ch-status ${smsOk ? 'ch-ok' : 'ch-warn'}">
                <span>📱</span>
                <div><strong>SMS (Twilio)</strong><span>${smsOk ? `From ${serverConfig.sms.from_number}` : 'Not configured — set TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM'}</span></div>
                <span class="pred-status ${smsOk ? 'safe' : 'warning'}">${smsOk ? 'READY' : 'SETUP NEEDED'}</span>
            </div>
            <div class="ac-ch-status ch-ok">
                <span>🔔</span>
                <div><strong>Push (Browser)</strong><span>Web Notifications API — works in Chrome, Firefox, Edge</span></div>
                <button class="ac-test-btn" onclick="AlertCenterModule.requestPush()">Enable Push</button>
            </div>
        </div>

        <!-- Tabs -->
        <div class="ac-tabs">
            <button class="ac-tab ${currentTab==='alerts'?'active':''}"     onclick="AlertCenterModule.switchTab('alerts',this)">�� Alerts (${alerts.length})</button>
            <button class="ac-tab ${currentTab==='recipients'?'active':''}" onclick="AlertCenterModule.switchTab('recipients',this)">👤 Recipients (${recipients.length})</button>
            <button class="ac-tab ${currentTab==='rules'?'active':''}"      onclick="AlertCenterModule.switchTab('rules',this)">⚙️ Rules (${rules.length})</button>
            <button class="ac-tab ${currentTab==='log'?'active':''}"        onclick="AlertCenterModule.switchTab('log',this)">📋 Log (${dispatchLog.length})</button>
            <button class="ac-tab ${currentTab==='setup'?'active':''}"      onclick="AlertCenterModule.switchTab('setup',this)">🛠️ Setup</button>
        </div>

        <!-- ═══ TAB: ALERTS ═══ -->
        <div id="ac-tab-alerts" class="ac-tab-content" style="display:${currentTab==='alerts'?'block':'none'}">
            ${alerts.length === 0 ? `
                <div style="text-align:center;padding:60px;color:var(--text-muted);">
                    <span style="font-size:3rem;">✅</span>
                    <p style="margin-top:12px;font-size:1rem;">All systems normal — no active alerts</p>
                </div>` :
            `<div style="display:flex;justify-content:flex-end;margin-bottom:10px;gap:8px;">
                <button class="btn-primary" onclick="AlertCenterModule.dispatchAll()">📤 Dispatch All Critical</button>
            </div>
            <div class="alert-feed">
                ${alerts.map((a, i) => `
                    <div class="notif-card notif-${a.type}" style="animation-delay:${i*0.03}s">
                        <div class="notif-header">
                            <span class="notif-title">${a.title}</span>
                            <div style="display:flex;gap:6px;align-items:center;">
                                <span class="ac-severity-badge sev-${a.severity}">${a.severity.toUpperCase()}</span>
                            </div>
                        </div>
                        <div class="notif-body">${a.message}</div>
                        <div class="notif-footer">
                            <div class="notif-channels">
                                ${a.channels.map(ch=>`<span class="notif-ch">${ch==='email'?'📧':ch==='sms'?'📱':'🔔'} ${ch}</span>`).join('')}
                            </div>
                            <span class="notif-meta">📍 ${a.zone}</span>
                            <span class="notif-meta">🕐 ${new Date(a.timestamp).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})}</span>
                            <button class="ac-dispatch-btn" onclick="AlertCenterModule.dispatchOne('${a.id}')">📤 Send Now</button>
                        </div>
                    </div>`).join('')}
            </div>`}
        </div>

        <!-- ═══ TAB: RECIPIENTS ═══ -->
        <div id="ac-tab-recipients" class="ac-tab-content" style="display:${currentTab==='recipients'?'block':'none'}">
            <!-- Add form -->
            <div class="card" style="margin-bottom:16px;">
                <div class="card-header"><h3>➕ Add Recipient</h3></div>
                <div class="ac-add-form">
                    <div class="form-group" style="margin:0;">
                        <label>Full Name *</label>
                        <input id="ac-r-name"  type="text"  class="iot-input" placeholder="e.g. Dr. Priya Sharma">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label>Role / Title</label>
                        <input id="ac-r-role"  type="text"  class="iot-input" placeholder="e.g. Station Officer">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label>Email Address</label>
                        <input id="ac-r-email" type="email" class="iot-input" placeholder="officer@example.com">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label>Phone (E.164)</label>
                        <input id="ac-r-phone" type="tel"   class="iot-input" placeholder="+919876543210">
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label>Min Severity</label>
                        <select id="ac-r-sev" class="iot-select">
                            <option value="critical">Critical only</option>
                            <option value="high">High &amp; above</option>
                            <option value="medium" selected>Medium &amp; above</option>
                            <option value="low">All alerts</option>
                        </select>
                    </div>
                    <div class="form-group" style="margin:0;">
                        <label>Channels</label>
                        <div style="display:flex;gap:10px;padding-top:6px;">
                            <label class="ac-ch-check"><input type="checkbox" id="ac-r-ch-email" checked> 📧 Email</label>
                            <label class="ac-ch-check"><input type="checkbox" id="ac-r-ch-sms">   📱 SMS</label>
                            <label class="ac-ch-check"><input type="checkbox" id="ac-r-ch-push" checked> 🔔 Push</label>
                        </div>
                    </div>
                </div>
                <div style="display:flex;justify-content:flex-end;margin-top:14px;">
                    <button class="btn-primary" onclick="AlertCenterModule.addRecipient()">Add Recipient</button>
                </div>
            </div>

            <!-- Recipient list -->
            <div class="card">
                <div class="card-header">
                    <h3>Recipient List</h3>
                    <span class="card-badge badge-count">${recipients.length} total · ${recipients.filter(r=>r.active).length} active</span>
                </div>
                ${recipients.length === 0 ? `
                    <div style="text-align:center;padding:40px;color:var(--text-muted);">
                        <p style="font-size:1rem;">No recipients yet.</p>
                        <p style="font-size:0.82rem;margin-top:6px;">Add contacts above — they will receive automated alerts when conditions are triggered.</p>
                    </div>` :
                `<div class="ac-recipient-table">
                    <div class="ac-rec-thead">
                        <span>Name / Role</span><span>Contact</span><span>Channels</span><span>Min Severity</span><span>Active</span><span>Actions</span>
                    </div>
                    ${recipients.map((r, i) => `
                        <div class="ac-rec-row ${r.active ? '' : 'rec-inactive'}">
                            <div>
                                <div class="ac-rec-name">${r.name}</div>
                                ${r.role ? `<div class="ac-rec-role">${r.role}</div>` : ''}
                            </div>
                            <div class="ac-rec-contact">
                                ${r.email ? `<span class="notif-ch">📧 ${r.email}</span>` : ''}
                                ${r.phone ? `<span class="notif-ch">📱 ${r.phone}</span>` : ''}
                            </div>
                            <div style="display:flex;gap:4px;flex-wrap:wrap;">
                                ${recipientChannelChecks(r, i)}
                            </div>
                            <div>
                                <select class="node-noise-sel" onchange="AlertCenterModule.setSeverity(${i},this.value)">
                                    <option value="critical" ${r.minSeverity==='critical'?'selected':''}>Critical</option>
                                    <option value="high"     ${r.minSeverity==='high'?'selected':''}>High+</option>
                                    <option value="medium"   ${(!r.minSeverity||r.minSeverity==='medium')?'selected':''}>Medium+</option>
                                    <option value="low"      ${r.minSeverity==='low'?'selected':''}>All</option>
                                </select>
                            </div>
                            <div>
                                <label class="ac-toggle">
                                    <input type="checkbox" ${r.active?'checked':''} onchange="AlertCenterModule.toggleActive(${i})">
                                    <span class="ac-toggle-slider"></span>
                                </label>
                            </div>
                            <div style="display:flex;gap:6px;">
                                <button class="ac-test-btn" onclick="AlertCenterModule.testRecipient(${i})">Test</button>
                                <button class="node-del-btn" onclick="AlertCenterModule.removeRecipient(${i})">✕</button>
                            </div>
                        </div>`).join('')}
                </div>`}
            </div>
        </div>

        <!-- ═══ TAB: RULES ═══ -->
        <div id="ac-tab-rules" class="ac-tab-content" style="display:${currentTab==='rules'?'block':'none'}">
            <div class="card">
                <div class="card-header">
                    <h3>Alert Rules</h3>
                    <button class="btn-secondary" onclick="AlertCenterModule.resetRules()" style="font-size:0.75rem;padding:5px 12px;">↺ Reset Defaults</button>
                </div>
                <div class="ac-rules-list">
                    ${rules.map((rule, i) => `
                        <div class="ac-rule-row ${rule.enabled ? '' : 'rule-disabled'}">
                            <label class="ac-toggle" style="flex-shrink:0;">
                                <input type="checkbox" ${rule.enabled?'checked':''} onchange="AlertCenterModule.toggleRule('${rule.id}')">
                                <span class="ac-toggle-slider"></span>
                            </label>
                            <div class="ac-rule-info">
                                <span class="ac-rule-name">${rule.name}</span>
                                <span class="ac-rule-cond">${ruleConditionLabel(rule)}</span>
                            </div>
                            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                                <span class="ac-severity-badge sev-${rule.severity}">${rule.severity}</span>
                                ${rule.channels.map(ch=>`<span class="notif-ch">${ch==='email'?'📧':ch==='sms'?'📱':'🔔'} ${ch}</span>`).join('')}
                            </div>
                            <div style="display:flex;gap:6px;">
                                <input type="number" class="iot-input" style="width:70px;padding:4px 8px;font-size:0.75rem;"
                                    value="${rule.threshold}" placeholder="threshold"
                                    onchange="AlertCenterModule.setRuleThreshold('${rule.id}',this.value)"
                                    ${['ph_extreme','anomaly_critical'].includes(rule.condition)?'disabled':''}>
                            </div>
                        </div>`).join('')}
                </div>
            </div>
        </div>

        <!-- ═══ TAB: LOG ═══ -->
        <div id="ac-tab-log" class="ac-tab-content" style="display:${currentTab==='log'?'block':'none'}">
            <div class="card">
                <div class="card-header">
                    <h3>📋 Delivery Log</h3>
                    <button class="btn-secondary" onclick="AlertCenterModule.clearLog()" style="font-size:0.75rem;padding:5px 12px;">Clear</button>
                </div>
                <div id="ac-dispatch-log"></div>
            </div>
        </div>

        <!-- ═══ TAB: SETUP ═══ -->
        <div id="ac-tab-setup" class="ac-tab-content" style="display:${currentTab==='setup'?'block':'none'}">
            <div class="module-grid">
                <div class="card">
                    <div class="card-header"><h3>📧 Gmail SMTP Setup</h3></div>
                    <div class="insight-cards">
                        <div class="insight-card"><span class="insight-icon">1️⃣</span><span class="insight-text">Enable 2FA at <strong>myaccount.google.com/security</strong></span></div>
                        <div class="insight-card"><span class="insight-icon">2️⃣</span><span class="insight-text">Create App Password at <strong>myaccount.google.com/apppasswords</strong> → select "Mail"</span></div>
                        <div class="insight-card" style="flex-direction:column;align-items:flex-start;">
                            <code class="ac-code-block">set SMTP_HOST=smtp.gmail.com
set SMTP_PORT=587
set SMTP_USER=your@gmail.com
set SMTP_PASS=xxxx-xxxx-xxxx-xxxx
python server.py</code>
                        </div>
                        <div class="insight-card"><span class="insight-icon">��</span><span class="insight-text">PowerShell: use <code>$env:SMTP_HOST="smtp.gmail.com"</code> before running server.py in the same terminal session.</span></div>
                    </div>
                </div>
                <div class="card">
                    <div class="card-header"><h3>📱 Twilio SMS Setup</h3></div>
                    <div class="insight-cards">
                        <div class="insight-card"><span class="insight-icon">1️⃣</span><span class="insight-text">Sign up free at <strong>twilio.com</strong> — $15 trial credit included</span></div>
                        <div class="insight-card"><span class="insight-icon">2️⃣</span><span class="insight-text">Copy Account SID, Auth Token, and your Twilio phone number from the console</span></div>
                        <div class="insight-card"><span class="insight-icon">3️⃣</span><span class="insight-text">Install: <code>pip install twilio</code></span></div>
                        <div class="insight-card" style="flex-direction:column;align-items:flex-start;">
                            <code class="ac-code-block">set TWILIO_SID=ACxxxxxxxxxxxxxxxx
set TWILIO_TOKEN=your_auth_token
set TWILIO_FROM=+1234567890
python server.py</code>
                        </div>
                        <div class="insight-card"><span class="insight-icon">⚠️</span><span class="insight-text">Trial accounts can only SMS to <strong>verified numbers</strong>. Verify your number in the Twilio console first.</span></div>
                    </div>
                </div>
            </div>
        </div>
        `;

        // Render log
        const logEl = document.getElementById('ac-dispatch-log');
        if (logEl) renderLogInto(logEl);

        // Store alerts for dispatch
        container._alerts = alerts;
    }

    function ruleConditionLabel(rule) {
        const map = {
            wqi_below:       `WQI < ${rule.threshold}`,
            ph_extreme:      `pH < 6.0 or > 9.5`,
            turbidity_above: `Turbidity > ${rule.threshold} NTU`,
            do_below:        `DO₂ < ${rule.threshold} mg/L`,
            anomaly_critical:`Critical anomaly detected`,
            tds_above:       `TDS > ${rule.threshold} mg/L`,
            rainfall_above:  `Rainfall > ${rule.threshold} mm`,
        };
        return map[rule.condition] || rule.condition;
    }
    // ── Tab switching ─────────────────────────────────────────────────────────
    function switchTab(name, btn) {
        currentTab = name;
        document.querySelectorAll('.ac-tab-content').forEach(el => el.style.display = 'none');
        document.querySelectorAll('.ac-tab').forEach(el => el.classList.remove('active'));
        const tab = document.getElementById(`ac-tab-${name}`);
        if (tab) tab.style.display = 'block';
        if (btn) btn.classList.add('active');
        if (name === 'log') {
            const logEl = document.getElementById('ac-dispatch-log');
            if (logEl) renderLogInto(logEl);
        }
    }

    // ── Recipient CRUD ────────────────────────────────────────────────────────
    function addRecipient() {
        const name  = document.getElementById('ac-r-name')?.value.trim();
        const role  = document.getElementById('ac-r-role')?.value.trim();
        const email = document.getElementById('ac-r-email')?.value.trim();
        const phone = document.getElementById('ac-r-phone')?.value.trim();
        const sev   = document.getElementById('ac-r-sev')?.value || 'medium';
        const chEmail= document.getElementById('ac-r-ch-email')?.checked;
        const chSms  = document.getElementById('ac-r-ch-sms')?.checked;
        const chPush = document.getElementById('ac-r-ch-push')?.checked;

        if (!name)              { showToast('Name is required', 'warning'); return; }
        if (!email && !phone)   { showToast('Enter at least an email or phone number', 'warning'); return; }
        if (email && !email.includes('@')) { showToast('Invalid email address', 'warning'); return; }
        if (phone && !phone.startsWith('+')) { showToast('Phone must start with + (E.164 format, e.g. +919876543210)', 'warning'); return; }

        const channels = [];
        if (chEmail) channels.push('email');
        if (chSms)   channels.push('sms');
        if (chPush)  channels.push('push');
        if (!channels.length) { showToast('Select at least one channel', 'warning'); return; }

        const list = loadRecipients();
        list.push({ name, role: role||'', email: email||'', phone: phone||'', channels, minSeverity: sev, active: true });
        saveRecipients(list);
        showToast(`✅ ${name} added as recipient`, 'success');
        render();
        switchTab('recipients', null);
    }

    function removeRecipient(idx) {
        const list = loadRecipients();
        const name = list[idx]?.name;
        list.splice(idx, 1);
        saveRecipients(list);
        showToast(`Removed ${name}`, 'info');
        render();
        switchTab('recipients', null);
    }

    function toggleActive(idx) {
        const list = loadRecipients();
        if (list[idx]) { list[idx].active = !list[idx].active; saveRecipients(list); }
    }

    function toggleChannel(idx, ch, checked) {
        const list = loadRecipients();
        if (!list[idx]) return;
        list[idx].channels = list[idx].channels || [];
        if (checked) { if (!list[idx].channels.includes(ch)) list[idx].channels.push(ch); }
        else         { list[idx].channels = list[idx].channels.filter(c => c !== ch); }
        saveRecipients(list);
    }

    function setSeverity(idx, val) {
        const list = loadRecipients();
        if (list[idx]) { list[idx].minSeverity = val; saveRecipients(list); }
    }

    async function testRecipient(idx) {
        const list = loadRecipients();
        const r = list[idx];
        if (!r) return;
        showToast(`Sending test to ${r.name}…`, 'info');
        const msg = `This is a test notification from AquaPredict Digital Twin. Your alert channel is working correctly. Time: ${new Date().toLocaleTimeString()}`;
        const results = [];
        if ((r.channels||[]).includes('email') && r.email) {
            const res = await callBackend('email', r.email, 'AquaPredict — Test Alert', msg);
            results.push({ ...res, channel:'email' });
            showToast(res.success ? `✅ Test email → ${r.email}` : `❌ Email: ${res.message}`, res.success?'success':'danger');
        }
        if ((r.channels||[]).includes('sms') && r.phone) {
            const res = await callBackend('sms', r.phone, '', msg);
            results.push({ ...res, channel:'sms' });
            showToast(res.success ? `✅ Test SMS → ${r.phone}` : `❌ SMS: ${res.message}`, res.success?'success':'danger');
        }
        if ((r.channels||[]).includes('push')) {
            const res = await sendPush('Test Alert', msg);
            results.push({ ...res, channel:'push' });
        }
        // Log it
        dispatchLog.unshift({ ts: Date.now(), alertTitle: `TEST — ${r.name}`, severity:'low', auto:false, results: results.map(res=>({name:r.name,role:r.role,...res})) });
        save(KEY_LOG, dispatchLog.slice(0,50));
    }

    // ── Rules management ──────────────────────────────────────────────────────
    function toggleRule(ruleId) {
        const rules = loadRules();
        const rule  = rules.find(r => r.id === ruleId);
        if (rule) { rule.enabled = !rule.enabled; saveRules(rules); }
    }

    function setRuleThreshold(ruleId, val) {
        const rules = loadRules();
        const rule  = rules.find(r => r.id === ruleId);
        if (rule) { rule.threshold = parseFloat(val); saveRules(rules); }
    }

    function resetRules() {
        saveRules(defaultRules());
        showToast('Rules reset to defaults', 'info');
        render();
        switchTab('rules', null);
    }

    // ── Dispatch ──────────────────────────────────────────────────────────────
    function dispatchOne(alertId) {
        const container = document.getElementById('page-alert-center');
        const alert = (container?._alerts || []).find(a => a.id === alertId);
        if (!alert) return;
        dispatchToRecipients(alert, false).then(results => {
            const ok = results.filter(r => r.success).length;
            const fail = results.filter(r => !r.success).length;
            if (ok)   showToast(`✅ Sent to ${ok} recipient(s)`, 'success');
            if (fail) showToast(`❌ ${fail} failure(s) — check Setup tab`, 'danger');
            if (!ok && !fail) showToast('⚠️ No matching active recipients for this alert severity', 'warning');
        });
    }

    function dispatchAll() {
        const container = document.getElementById('page-alert-center');
        const criticals = (container?._alerts || []).filter(a => a.severity === 'critical');
        if (!criticals.length) { showToast('No critical alerts to dispatch', 'info'); return; }
        criticals.forEach(a => dispatchToRecipients(a, false));
        showToast(`📤 Dispatching ${criticals.length} critical alert(s)…`, 'warning');
    }

    function toggleAuto() {
        if (autoInterval) stopAutoDispatch();
        else startAutoDispatch();
    }

    async function requestPush() {
        if (!('Notification' in window)) { showToast('Browser does not support push notifications', 'danger'); return; }
        const perm = await Notification.requestPermission();
        if (perm === 'granted') showToast('✅ Push notifications enabled', 'success');
        else showToast('Push notifications blocked — check browser settings', 'danger');
    }

    function clearLog() {
        dispatchLog = [];
        save(KEY_LOG, []);
        const logEl = document.getElementById('ac-dispatch-log');
        if (logEl) renderLogInto(logEl);
        showToast('Log cleared', 'info');
    }

    // ── Update (called every 5s tick) ─────────────────────────────────────────
    function update() {
        if (!document.getElementById('page-alert-center').classList.contains('active')) return;
        // Only re-render the alerts tab content to avoid disrupting user input
        const alerts = generateAlerts();
        const badge = document.getElementById('badge-alerts');
        if (badge) { badge.style.display = alerts.length > 0 ? 'inline' : 'none'; badge.textContent = alerts.length; }
        const container = document.getElementById('page-alert-center');
        if (container) container._alerts = alerts;
        updateAutoStatusBadge();
    }

    // ── Init: restore auto if it was on ──────────────────────────────────────
    if (isAutoOn()) {
        setTimeout(() => startAutoDispatch(), 2000);
    }

    return {
        render, update, switchTab,
        addRecipient, removeRecipient, toggleActive, toggleChannel, setSeverity, testRecipient,
        toggleRule, setRuleThreshold, resetRules,
        dispatchOne, dispatchAll, toggleAuto, requestPush, clearLog,
    };
})();