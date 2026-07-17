/* ===================================================================
   Module 3: Source Degradation Prediction
   Tracks long-term quality and predicts source usability
   =================================================================== */

const SourceDegradationModule = (() => {
    let chart = null;

    function render() {
        const container = document.getElementById('page-source-degradation');
        const sourceId = DataEngine.SOURCES[0].id; // River — likely to show degradation
        const source = DataEngine.SOURCES[0];
        const prediction = PredictionEngine.predictSourceDegradation(sourceId);

        const isDegrading = prediction.degrading;
        const statusColor = isDegrading ? 'danger' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🌱 Source Degradation Prediction</h2>
                    <p class="module-subtitle">Tracking long-term water quality trends for ${source.name} — analyzing 90-day historical patterns</p>
                </div>
                <div class="module-status-badge ${statusColor}">
                    <span>${isDegrading ? '📉' : '✅'}</span>
                    <span>${isDegrading ? 'Degradation Detected' : 'Stable Quality'}</span>
                </div>
            </div>

            <div class="degrade-stat-row">
                <div class="degrade-stat">
                    <div class="degrade-stat-value ${prediction.rate < -1 ? 'text-danger' : prediction.rate < 0 ? 'text-warning' : 'text-safe'}">${prediction.rate > 0 ? '+' : ''}${prediction.rate}</div>
                    <div class="degrade-stat-label">WQI Change / Month</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value ${isDegrading ? 'text-danger' : 'text-safe'}">${prediction.projectedUnusable ? prediction.projectedUnusable + ' days' : 'N/A'}</div>
                    <div class="degrade-stat-label">Est. Time to Unusable</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${prediction.projectedUnusableWeeks ? prediction.projectedUnusableWeeks + ' wks' : '∞'}</div>
                    <div class="degrade-stat-label">Projected Weeks Left</div>
                </div>
            </div>

            <div class="module-grid">
                <div class="card">
                    <div class="card-header">
                        <h3>Water Quality Index Trend (90 Days)</h3>
                    </div>
                    <div class="chart-container" style="height:300px">
                        <canvas id="degrade-wqi-chart"></canvas>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Parameter Trends</h3>
                    </div>
                    <div class="source-bars">
                        ${Object.keys(prediction.paramTrends).map(param => {
                            const t = prediction.paramTrends[param];
                            const pctRate = Math.abs(t.trend * 30);
                            const barWidth = Math.min(100, pctRate * 5);
                            return `
                                <div class="source-bar-item">
                                    <div class="source-bar-header">
                                        <span class="source-bar-name">${DataEngine.SAFE_RANGES[param]?.label || param}</span>
                                        <span class="source-bar-pct ${t.direction === 'worsening' ? 'text-danger' : t.direction === 'improving' ? 'text-safe' : 'text-warning'}">
                                            ${t.direction === 'worsening' ? '↗ Worsening' : t.direction === 'improving' ? '↘ Improving' : '→ Stable'}
                                        </span>
                                    </div>
                                    <div class="source-bar-track">
                                        <div class="source-bar-fill" style="width: ${barWidth}%; background: ${t.direction === 'worsening' ? 'var(--gradient-danger)' : t.direction === 'improving' ? 'var(--gradient-success)' : 'var(--gradient-warning)'}"></div>
                                    </div>
                                    ${t.daysToUnsafe ? `<div class="text-xs text-danger" style="margin-top:2px;">⚠️ May exit safe range in ${Math.round(t.daysToUnsafe)} days</div>` : ''}
                                </div>
                            `;
                        }).join('')}
                    </div>

                    <div class="insight-cards mt-16">
                        <div class="insight-card">
                            <span class="insight-icon">${isDegrading ? '📉' : '✅'}</span>
                            <span class="insight-text">
                                ${isDegrading ? 
                                    `<strong>Warning:</strong> ${source.name} is showing consistent quality degradation. At current rates, water will become ${prediction.projectedUnusable ? 'unusable in approximately <strong>' + prediction.projectedUnusable + ' days</strong>' : 'increasingly poor quality'}.` :
                                    `<strong>Stable:</strong> ${source.name} is maintaining consistent water quality. No significant degradation trends detected.`
                                }
                            </span>
                        </div>
                        <div class="insight-card">
                            <span class="insight-icon">📊</span>
                            <span class="insight-text">
                                <strong>Analysis Period:</strong> 90-day historical data analyzed using linear regression trend analysis with seasonal adjustment.
                                R² confidence: ${Math.round((prediction.paramTrends.turbidity?.r2 || 0) * 100)}%
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>All Sources Overview</h3>
                </div>
                <div class="param-status-grid" style="grid-template-columns: repeat(3, 1fr);">
                    ${DataEngine.SOURCES.map(src => {
                        const deg = PredictionEngine.predictSourceDegradation(src.id);
                        return `
                            <div class="param-item" style="flex-direction: column; align-items: flex-start; gap: 6px;">
                                <span class="param-name" style="font-weight:600; color: var(--text-primary);">📍 ${src.name}</span>
                                <div style="display:flex; justify-content:space-between; width:100%;">
                                    <span class="text-xs text-muted">Monthly Change</span>
                                    <span class="param-value ${deg.rate < -1 ? 'danger' : deg.rate < 0 ? 'warning' : 'safe'}" style="font-size:0.85rem;">${deg.rate > 0 ? '+' : ''}${deg.rate}</span>
                                </div>
                                <div style="display:flex; justify-content:space-between; width:100%;">
                                    <span class="text-xs text-muted">Status</span>
                                    <span class="pred-status ${deg.degrading ? 'danger' : 'safe'}" style="font-size:0.65rem;">${deg.degrading ? 'DEGRADING' : 'STABLE'}</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;

        renderWQIChart(prediction);
    }

    function renderWQIChart(prediction) {
        const ctx = document.getElementById('degrade-wqi-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        const wqi = prediction.wqiHistory;
        const labels = wqi.map((_, i) => `Day ${i + 1}`);

        // Trend line
        const trend = PredictionEngine.linearRegression(wqi);
        const trendLine = wqi.map(p => trend.slope * p.x + trend.intercept);

        chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'WQI Score',
                        data: wqi.map(p => Math.round(p.y)),
                        borderColor: '#00d4ff',
                        backgroundColor: 'rgba(0, 212, 255, 0.08)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 0,
                        borderWidth: 2,
                    },
                    {
                        label: 'Trend Line',
                        data: trendLine.map(v => Math.round(v)),
                        borderColor: '#ef4444',
                        borderDash: [6, 4],
                        tension: 0,
                        fill: false,
                        pointRadius: 0,
                        borderWidth: 2,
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
                            safeLine: {
                                type: 'line',
                                yMin: 60,
                                yMax: 60,
                                borderColor: 'rgba(245, 158, 11, 0.5)',
                                borderDash: [4, 4],
                                borderWidth: 1,
                                label: {
                                    display: true,
                                    content: 'Safe Threshold',
                                    color: '#f59e0b',
                                    font: { size: 10 },
                                    position: 'start',
                                },
                            },
                        },
                    },
                },
                scales: {
                    x: {
                        ticks: { color: '#64748b', maxTicksLimit: 15, font: { size: 10 } },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y: {
                        min: 0, max: 100,
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-source-degradation').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
