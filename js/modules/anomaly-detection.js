const AnomalyDetectionModule = (() => {
    let chart = null;

    function render() {
        const container = document.getElementById('page-anomaly-detection');
        const sourceId = DataEngine.SOURCES[0].id;
        const detection = PredictionEngine.detectAnomalies(sourceId);

        const statusColor = detection.criticalCount > 0 ? 'danger' : detection.count > 5 ? 'warning' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🚨 Anomaly Detection</h2>
                    <p class="module-subtitle">Real-time detection of unusual sensor behavior using Z-score analysis and moving average deviation</p>
                </div>
                <div class="module-status-badge ${statusColor}">
                    <span>${detection.criticalCount > 0 ? '🔴' : detection.count > 5 ? '🟡' : '🟢'}</span>
                    <span>${detection.criticalCount > 0 ? detection.criticalCount + ' Critical Anomalies' : detection.count > 0 ? detection.count + ' Anomalies Detected' : 'No Anomalies'}</span>
                </div>
            </div>

            <div class="degrade-stat-row">
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${detection.count}</div>
                    <div class="degrade-stat-label">Total Anomalies (48h)</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-danger">${detection.criticalCount}</div>
                    <div class="degrade-stat-label">Critical Severity</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value ${detection.hasActiveAnomalies ? 'text-warning' : 'text-safe'}">${detection.hasActiveAnomalies ? 'YES' : 'NO'}</div>
                    <div class="degrade-stat-label">Active (Last Hour)</div>
                </div>
            </div>

            <div class="module-grid">
                <div class="card">
                    <div class="card-header">
                        <h3>Anomaly Scatter Plot</h3>
                        <span class="card-badge badge-live">LIVE</span>
                    </div>
                    <div class="chart-container" style="height:320px">
                        <canvas id="anomaly-scatter-chart"></canvas>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Anomaly Log</h3>
                        <span class="card-badge badge-count">${detection.anomalies.length}</span>
                    </div>
                    <div class="anomaly-log">
                        ${detection.anomalies.length > 0 ? detection.anomalies.map(a => `
                            <div class="anomaly-entry ${a.severity}">
                                <span class="anomaly-time">${new Date(a.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
                                <span class="anomaly-param" style="color: ${a.severity === 'critical' ? 'var(--accent-red)' : a.severity === 'warning' ? 'var(--accent-yellow)' : 'var(--accent-cyan)'}">${a.label}</span>
                                <span class="anomaly-msg">${a.message}</span>
                                <span class="anomaly-deviation" style="background: ${a.severity === 'critical' ? 'rgba(239,68,68,0.15)' : a.severity === 'warning' ? 'rgba(245,158,11,0.15)' : 'rgba(0,212,255,0.15)'}; color: ${a.severity === 'critical' ? 'var(--accent-red)' : a.severity === 'warning' ? 'var(--accent-yellow)' : 'var(--accent-cyan)'}">
                                    Z: ${a.zScore > 0 ? '+' : ''}${a.zScore}
                                </span>
                            </div>
                        `).join('') : `
                            <div style="text-align:center; padding:40px; color:var(--text-muted);">
                                <span style="font-size:2rem;">✅</span>
                                <p style="margin-top:8px;">No anomalies detected in the last 48 hours</p>
                            </div>
                        `}
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>All Sources — Anomaly Summary</h3>
                </div>
                <div class="param-status-grid" style="grid-template-columns: repeat(3, 1fr);">
                    ${DataEngine.SOURCES.map(src => {
                        const det = PredictionEngine.detectAnomalies(src.id);
                        return `
                            <div class="param-item" style="flex-direction:column; align-items:flex-start; gap:6px;">
                                <span class="param-name" style="font-weight:600; color:var(--text-primary);">📍 ${src.name}</span>
                                <div style="display:flex; justify-content:space-between; width:100%;">
                                    <span class="text-xs text-muted">Anomalies</span>
                                    <span class="font-mono font-bold ${det.count > 5 ? 'text-danger' : det.count > 0 ? 'text-warning' : 'text-safe'}">${det.count}</span>
                                </div>
                                <div style="display:flex; justify-content:space-between; width:100%;">
                                    <span class="text-xs text-muted">Critical</span>
                                    <span class="font-mono font-bold ${det.criticalCount > 0 ? 'text-danger' : 'text-safe'}">${det.criticalCount}</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Detection Methodology</h3>
                </div>
                <div class="insight-cards">
                    <div class="insight-card">
                        <span class="insight-icon">📐</span>
                        <span class="insight-text">
                            <strong>Z-Score Analysis:</strong> Each reading is compared against the 48-hour statistical baseline. 
                            Values with |Z| > 2.0 are flagged. Critical threshold: |Z| > 3.0.
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">📉</span>
                        <span class="insight-text">
                            <strong>Moving Average Deviation:</strong> 6-point moving average tracks expected values. 
                            Deviations exceeding 2.5σ from the moving average trigger anomaly alerts.
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">⚡</span>
                        <span class="insight-text">
                            <strong>Real-time Processing:</strong> Sensor data is analyzed every 5 seconds. 
                            Anomalies are classified as: <span class="text-info">Info</span> (Z > 2.0), 
                            <span class="text-warning">Warning</span> (Z > 2.5), <span class="text-danger">Critical</span> (Z > 3.0).
                        </span>
                    </div>
                </div>
            </div>
        `;

        renderScatterChart(detection, sourceId);
    }

    function renderScatterChart(detection, sourceId) {
        const ctx = document.getElementById('anomaly-scatter-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        const recent = DataEngine.getRecentData(sourceId, 48);
        const m = PredictionEngine.mean(recent.map(r => r.pH));
        const s = PredictionEngine.stddev(recent.map(r => r.pH));

        const normalPoints = [];
        const anomalyPoints = [];

        recent.forEach((r, i) => {
            const z = s > 0 ? (r.pH - m) / s : 0;
            const point = { x: i, y: r.pH };
            if (Math.abs(z) > 2.0) {
                anomalyPoints.push(point);
            } else {
                normalPoints.push(point);
            }
        });

        chart = new Chart(ctx, {
            type: 'scatter',
            data: {
                datasets: [
                    {
                        label: 'Normal',
                        data: normalPoints,
                        backgroundColor: 'rgba(0, 212, 255, 0.4)',
                        borderColor: '#00d4ff',
                        pointRadius: 3,
                        borderWidth: 1,
                    },
                    {
                        label: 'Anomaly',
                        data: anomalyPoints,
                        backgroundColor: 'rgba(239, 68, 68, 0.6)',
                        borderColor: '#ef4444',
                        pointRadius: 6,
                        borderWidth: 2,
                        pointStyle: 'triangle',
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: '#94a3b8' } },
                    annotation: {
                        annotations: {
                            meanLine: {
                                type: 'line', yMin: m, yMax: m,
                                borderColor: 'rgba(255,255,255,0.2)', borderDash: [3, 3], borderWidth: 1,
                                label: { display: true, content: `Mean: ${m.toFixed(2)}`, color: '#94a3b8', font: { size: 9 }, position: 'start' },
                            },
                            upper2: {
                                type: 'line', yMin: m + 2 * s, yMax: m + 2 * s,
                                borderColor: 'rgba(245,158,11,0.3)', borderDash: [4, 4], borderWidth: 1,
                                label: { display: true, content: '+2σ', color: '#f59e0b', font: { size: 9 }, position: 'start' },
                            },
                            lower2: {
                                type: 'line', yMin: m - 2 * s, yMax: m - 2 * s,
                                borderColor: 'rgba(245,158,11,0.3)', borderDash: [4, 4], borderWidth: 1,
                                label: { display: true, content: '-2σ', color: '#f59e0b', font: { size: 9 }, position: 'start' },
                            },
                        },
                    },
                },
                scales: {
                    x: {
                        title: { display: true, text: 'Reading Index', color: '#94a3b8' },
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y: {
                        title: { display: true, text: 'pH Value', color: '#94a3b8' },
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-anomaly-detection').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
