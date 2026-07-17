/* ===================================================================
   Module 1: Short-Term Water Risk Prediction
   Predicts water safety for next 24-72 hours
   =================================================================== */

const ShortTermRiskModule = (() => {
    let chart = null;
    let initialized = false;

    function render() {
        const container = document.getElementById('page-short-term-risk');
        const sourceId = DataEngine.SOURCES[0].id;
        const prediction = PredictionEngine.predictShortTermRisk(sourceId);

        const riskColor = prediction.overallRisk >= 60 ? 'danger' : prediction.overallRisk >= 35 ? 'warning' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🔮 Short-Term Water Risk Prediction</h2>
                    <p class="module-subtitle">Forecasting water safety for the next 24–72 hours based on parameter trends and anomaly detection</p>
                </div>
                <div class="module-status-badge ${riskColor}">
                    <span>${prediction.overallRisk >= 60 ? '⚠️' : prediction.overallRisk >= 35 ? '⚡' : '✅'}</span>
                    <span>${prediction.riskLabel}</span>
                </div>
            </div>

            <div class="module-grid">
                <div class="card">
                    <div class="card-header">
                        <h3>Risk Timeline</h3>
                    </div>
                    <div class="risk-timeline">
                        <div class="timeline-item">
                            <span class="timeline-period">24H</span>
                            <div class="timeline-bar-container">
                                <div class="timeline-bar ${prediction.risk24h === 'high' ? 'danger' : prediction.risk24h === 'medium' ? 'warning' : 'safe'}" 
                                     style="width: ${prediction.risk24h === 'high' ? 85 : prediction.risk24h === 'medium' ? 55 : 25}%"></div>
                            </div>
                            <span class="timeline-risk-label pred-status ${prediction.risk24h === 'high' ? 'danger' : prediction.risk24h === 'medium' ? 'warning' : 'safe'}">${prediction.risk24h.toUpperCase()}</span>
                        </div>
                        <div class="timeline-item">
                            <span class="timeline-period">48H</span>
                            <div class="timeline-bar-container">
                                <div class="timeline-bar ${prediction.risk48h === 'high' ? 'danger' : prediction.risk48h === 'medium' ? 'warning' : 'safe'}" 
                                     style="width: ${prediction.risk48h === 'high' ? 90 : prediction.risk48h === 'medium' ? 60 : 30}%"></div>
                            </div>
                            <span class="timeline-risk-label pred-status ${prediction.risk48h === 'high' ? 'danger' : prediction.risk48h === 'medium' ? 'warning' : 'safe'}">${prediction.risk48h.toUpperCase()}</span>
                        </div>
                        <div class="timeline-item">
                            <span class="timeline-period">72H</span>
                            <div class="timeline-bar-container">
                                <div class="timeline-bar ${prediction.risk72h === 'high' ? 'danger' : prediction.risk72h === 'medium' ? 'warning' : 'safe'}" 
                                     style="width: ${prediction.risk72h === 'high' ? 95 : prediction.risk72h === 'medium' ? 65 : 35}%"></div>
                            </div>
                            <span class="timeline-risk-label pred-status ${prediction.risk72h === 'high' ? 'danger' : prediction.risk72h === 'medium' ? 'warning' : 'safe'}">${prediction.risk72h.toUpperCase()}</span>
                        </div>
                    </div>

                    <div class="insight-cards mt-16">
                        ${prediction.details.map(d => `
                            <div class="insight-card">
                                <span class="insight-icon">${d.trend === 'rising' ? '📈' : d.trend === 'falling' ? '📉' : '➡️'}</span>
                                <span class="insight-text">
                                    <strong>${d.label}</strong>: Current ${d.current} → Projected ${d.projected24h} (24h). 
                                    Trend: <span class="text-${d.riskScore >= 50 ? 'danger' : d.riskScore >= 25 ? 'warning' : 'safe'}">${d.trend}</span>
                                    ${d.zScore > 2 ? ' | ⚠️ Anomaly detected (Z=' + d.zScore + ')' : ''}
                                </span>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Risk Gauge</h3>
                    </div>
                    <div class="risk-gauge">
                        <div class="gauge-circle">
                            <svg width="160" height="160">
                                <circle cx="80" cy="80" r="70" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="10"/>
                                <circle cx="80" cy="80" r="70" fill="none" 
                                    stroke="${prediction.overallRisk >= 60 ? '#ef4444' : prediction.overallRisk >= 35 ? '#f59e0b' : '#10b981'}" 
                                    stroke-width="10" stroke-linecap="round"
                                    stroke-dasharray="${prediction.overallRisk * 4.4} 440"
                                    style="transition: stroke-dasharray 1s ease"/>
                            </svg>
                            <span class="gauge-value text-${riskColor}">${prediction.overallRisk}</span>
                        </div>
                        <span class="gauge-label">Overall Risk Score (0-100)</span>
                    </div>

                    <div class="card-header mt-16">
                        <h3>Parameter Risk Breakdown</h3>
                    </div>
                    <div class="source-bars">
                        ${prediction.details.map(d => `
                            <div class="source-bar-item">
                                <div class="source-bar-header">
                                    <span class="source-bar-name">${d.label}</span>
                                    <span class="source-bar-pct text-${d.riskScore >= 50 ? 'danger' : d.riskScore >= 25 ? 'warning' : 'safe'}">${d.riskScore}%</span>
                                </div>
                                <div class="source-bar-track">
                                    <div class="source-bar-fill" style="width: ${d.riskScore}%; background: ${d.riskScore >= 50 ? 'var(--gradient-danger)' : d.riskScore >= 25 ? 'var(--gradient-warning)' : 'var(--gradient-success)'}"></div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Parameter Trend Analysis (72h)</h3>
                    <span class="card-badge badge-live">LIVE</span>
                </div>
                <div class="chart-container" style="height:300px">
                    <canvas id="str-trend-chart"></canvas>
                </div>
            </div>
        `;

        renderTrendChart(sourceId);
        initialized = true;
    }

    function renderTrendChart(sourceId) {
        const recent = DataEngine.getRecentData(sourceId, 72);
        if (recent.length < 5) return;

        const ctx = document.getElementById('str-trend-chart');
        if (!ctx) return;

        if (chart) chart.destroy();

        const labels = recent.map(r => new Date(r.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit' }));

        chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'pH',
                        data: recent.map(r => r.pH),
                        borderColor: '#00d4ff',
                        backgroundColor: 'rgba(0, 212, 255, 0.1)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 0,
                        borderWidth: 2,
                    },
                    {
                        label: 'Turbidity (NTU)',
                        data: recent.map(r => r.turbidity),
                        borderColor: '#f59e0b',
                        backgroundColor: 'rgba(245, 158, 11, 0.1)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 0,
                        borderWidth: 2,
                        yAxisID: 'y1',
                    },
                    {
                        label: 'TDS (mg/L)',
                        data: recent.map(r => r.tds),
                        borderColor: '#8b5cf6',
                        backgroundColor: 'rgba(139, 92, 246, 0.1)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 0,
                        borderWidth: 2,
                        yAxisID: 'y2',
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { labels: { color: '#94a3b8', font: { family: 'Inter' } } },
                },
                scales: {
                    x: {
                        ticks: { color: '#64748b', font: { size: 10 }, maxTicksLimit: 12 },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y: {
                        position: 'left',
                        title: { display: true, text: 'pH', color: '#00d4ff' },
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y1: {
                        position: 'right',
                        title: { display: true, text: 'Turbidity (NTU)', color: '#f59e0b' },
                        ticks: { color: '#64748b' },
                        grid: { display: false },
                    },
                    y2: {
                        display: false,
                    },
                },
            },
        });
    }

    function update() {
        if (initialized && document.getElementById('page-short-term-risk').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
