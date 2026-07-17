/* ===================================================================
   Module: Admin Panel / Control System
   Threshold management, sensor control, Digital Twin concept
   =================================================================== */

const AdminPanelModule = (() => {

    // Simulated state
    let sensorStates = {};
    let thresholds = {};
    let alertSensitivity = 'medium';

    function initState() {
        DataEngine.SOURCES.forEach(src => {
            if (!sensorStates[src.id]) {
                sensorStates[src.id] = { online: true, lastCalibration: Date.now() - Math.random() * 30 * 86400000 };
            }
        });
        if (Object.keys(thresholds).length === 0) {
            thresholds = {
                pH: { min: 6.5, max: 8.5 },
                turbidity: { min: 0, max: 5 },
                tds: { min: 0, max: 500 },
                dissolvedOxygen: { min: 6, max: 14 },
                temperature: { min: 10, max: 30 },
                chlorine: { min: 0.2, max: 4.0 },
            };
        }
    }

    function toggleSensor(srcId) {
        sensorStates[srcId].online = !sensorStates[srcId].online;
        render();
    }

    function setSensitivity(level) {
        alertSensitivity = level;
        render();
    }

    function render() {
        initState();
        const container = document.getElementById('page-admin-panel');

        const onlineCount = Object.values(sensorStates).filter(s => s.online).length;
        const totalCount = Object.values(sensorStates).length;

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>⚙️ Admin Panel & Control System</h2>
                    <p class="module-subtitle">System configuration, sensor management, threshold controls, and Digital Twin operations</p>
                </div>
                <div class="module-status-badge safe">
                    <span>🤖</span>
                    <span>Digital Twin Active</span>
                </div>
            </div>

            <!-- Digital Twin Banner -->
            <div class="dt-banner">
                <div class="dt-banner-content">
                    <div class="dt-banner-icon">🤖</div>
                    <div class="dt-banner-text">
                        <h3>Digital Twin System</h3>
                        <p>This system operates as a <strong>Digital Twin</strong> of a real water monitoring network, allowing testing, prediction, and scenario analysis even without physical deployment. 
                        All ${DataEngine.SOURCES.length} virtual sensors simulate real-world behavior with seasonal patterns, anomalies, and degradation trends.</p>
                    </div>
                    <div class="dt-banner-stats">
                        <div class="dt-stat">
                            <span class="dt-stat-value">${DataEngine.SOURCES.length}</span>
                            <span class="dt-stat-label">Virtual Sensors</span>
                        </div>
                        <div class="dt-stat">
                            <span class="dt-stat-value">${(DataEngine.historicalData.length / 1000).toFixed(0)}K</span>
                            <span class="dt-stat-label">Data Points</span>
                        </div>
                        <div class="dt-stat">
                            <span class="dt-stat-value">14</span>
                            <span class="dt-stat-label">AI Modules</span>
                        </div>
                    </div>
                </div>
            </div>

            <div class="module-grid mt-16">
                <!-- Sensor Control -->
                <div class="card">
                    <div class="card-header">
                        <h3>🛰️ Sensor Control</h3>
                        <span class="card-badge badge-count">${onlineCount}/${totalCount} Online</span>
                    </div>
                    <div class="sensor-list">
                        ${DataEngine.SOURCES.map(src => {
                            const state = sensorStates[src.id];
                            const daysSinceCal = Math.floor((Date.now() - state.lastCalibration) / 86400000);
                            return `
                                <div class="sensor-item ${state.online ? '' : 'sensor-offline'}">
                                    <div class="sensor-info">
                                        <div class="sensor-name">
                                            <span class="live-dot" style="width:8px; height:8px; ${state.online ? 'background:var(--accent-green); box-shadow:0 0 6px rgba(16,185,129,0.4);' : 'background:var(--accent-red); animation:none;'}"></span>
                                            <strong>${src.name}</strong>
                                        </div>
                                        <div class="sensor-meta">
                                            <span class="text-xs text-muted">Type: ${src.type}</span>
                                            <span class="text-xs text-muted">Cal: ${daysSinceCal}d ago</span>
                                        </div>
                                    </div>
                                    <button class="sensor-toggle ${state.online ? 'toggle-on' : 'toggle-off'}" onclick="AdminPanelModule.toggleSensor('${src.id}')">
                                        ${state.online ? 'ON' : 'OFF'}
                                    </button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- Threshold Configuration -->
                <div class="card">
                    <div class="card-header">
                        <h3>📏 Threshold Configuration</h3>
                    </div>
                    <div class="threshold-list">
                        ${Object.keys(thresholds).map(param => {
                            const t = thresholds[param];
                            const safe = DataEngine.SAFE_RANGES[param];
                            return `
                                <div class="threshold-item">
                                    <div class="threshold-header">
                                        <span class="threshold-name">${safe?.label || param}</span>
                                        <span class="text-xs text-muted">${safe?.unit || ''}</span>
                                    </div>
                                    <div class="threshold-values">
                                        <div class="threshold-input-group">
                                            <label class="text-xs text-muted">Min</label>
                                            <div class="threshold-display">${t.min}</div>
                                        </div>
                                        <div class="threshold-range-bar">
                                            <div class="threshold-range-fill" style="left: ${(t.min / (t.max * 2)) * 100}%; width: ${((t.max - t.min) / (t.max * 2)) * 100}%;"></div>
                                        </div>
                                        <div class="threshold-input-group">
                                            <label class="text-xs text-muted">Max</label>
                                            <div class="threshold-display">${t.max}</div>
                                        </div>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>

            <div class="module-grid mt-16">
                <!-- Alert Sensitivity -->
                <div class="card">
                    <div class="card-header">
                        <h3>🔔 Alert Sensitivity</h3>
                    </div>
                    <div class="sensitivity-controls">
                        <div class="sensitivity-options">
                            <button class="sensitivity-btn ${alertSensitivity === 'low' ? 'active' : ''}" onclick="AdminPanelModule.setSensitivity('low')">
                                <span class="sens-icon">🟢</span>
                                <span class="sens-label">Low</span>
                                <span class="sens-desc">Only critical alerts (Z > 3.0)</span>
                            </button>
                            <button class="sensitivity-btn ${alertSensitivity === 'medium' ? 'active' : ''}" onclick="AdminPanelModule.setSensitivity('medium')">
                                <span class="sens-icon">🟡</span>
                                <span class="sens-label">Medium</span>
                                <span class="sens-desc">Warnings + Critical (Z > 2.0)</span>
                            </button>
                            <button class="sensitivity-btn ${alertSensitivity === 'high' ? 'active' : ''}" onclick="AdminPanelModule.setSensitivity('high')">
                                <span class="sens-icon">🔴</span>
                                <span class="sens-label">High</span>
                                <span class="sens-desc">All deviations (Z > 1.5)</span>
                            </button>
                        </div>
                        <div class="insight-card mt-16">
                            <span class="insight-icon">ℹ️</span>
                            <span class="insight-text">
                                Current sensitivity: <strong>${alertSensitivity.toUpperCase()}</strong>. 
                                ${alertSensitivity === 'low' ? 'Only severe anomalies will trigger notifications. Suitable for stable environments.' :
                                  alertSensitivity === 'medium' ? 'Balanced detection — catches most issues without excessive alerts. Recommended for typical operations.' :
                                  'Maximum sensitivity — will detect even minor deviations. Best for critical monitoring periods.'}
                            </span>
                        </div>
                    </div>
                </div>

                <!-- System Status -->
                <div class="card">
                    <div class="card-header">
                        <h3>💻 System Status</h3>
                    </div>
                    <div class="system-status-list">
                        <div class="sys-status-item">
                            <span class="sys-status-name">Data Engine</span>
                            <span class="pred-status safe">RUNNING</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Prediction Engine</span>
                            <span class="pred-status safe">RUNNING</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Anomaly Detector</span>
                            <span class="pred-status safe">ACTIVE</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Weather Integration</span>
                            <span class="pred-status safe">CONNECTED</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Community Reports</span>
                            <span class="pred-status safe">SYNCED</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Alert System</span>
                            <span class="pred-status safe">ACTIVE</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Digital Twin Core</span>
                            <span class="pred-status safe">OPERATIONAL</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Refresh Rate</span>
                            <span class="font-mono text-sm text-info">5 sec</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Historical Buffer</span>
                            <span class="font-mono text-sm text-info">${(DataEngine.historicalData.length).toLocaleString()} rows</span>
                        </div>
                        <div class="sys-status-item">
                            <span class="sys-status-name">Uptime</span>
                            <span class="font-mono text-sm text-safe">${Math.floor(performance.now() / 60000)} min</span>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    function update() {
        if (document.getElementById('page-admin-panel').classList.contains('active')) {
            render();
        }
    }

    return { render, update, toggleSensor, setSensitivity };
})();
