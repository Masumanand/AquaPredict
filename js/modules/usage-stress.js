/* ===================================================================
   Module 7: Water Usage & Stress Prediction
   Monitors consumption patterns and predicts scarcity
   =================================================================== */

const UsageStressModule = (() => {
    let chart = null;

    function render() {
        const container = document.getElementById('page-usage-stress');
        const usageData = DataEngine.usageData;
        const prediction = PredictionEngine.predictUsageStress(usageData);

        const scarcityColor = prediction.scarcityRisk === 'high' ? 'danger' : prediction.scarcityRisk === 'medium' ? 'warning' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>💧 Water Usage & Stress Prediction</h2>
                    <p class="module-subtitle">Monitoring consumption patterns, supply-demand balance, and predicting water scarcity risk</p>
                </div>
                <div class="module-status-badge ${scarcityColor}">
                    <span>${prediction.scarcityRisk === 'high' ? '🚨' : prediction.scarcityRisk === 'medium' ? '⚠️' : '✅'}</span>
                    <span>Scarcity Risk: ${prediction.scarcityRisk.toUpperCase()}</span>
                </div>
            </div>

            <div class="usage-gauges">
                <div class="usage-gauge-card">
                    <div class="water-tank">
                        <div class="water-fill" style="height: ${prediction.currentLevel}%; background: ${prediction.currentLevel < 30 ? 'rgba(239,68,68,0.6)' : prediction.currentLevel < 50 ? 'rgba(245,158,11,0.6)' : 'rgba(0,212,255,0.6)'}"></div>
                    </div>
                    <span class="font-mono font-bold" style="font-size:1.3rem; color: ${prediction.currentLevel < 30 ? 'var(--accent-red)' : prediction.currentLevel < 50 ? 'var(--accent-yellow)' : 'var(--accent-cyan)'}">${prediction.currentLevel}%</span>
                    <span class="text-xs text-muted" style="text-transform:uppercase; letter-spacing:0.5px;">Supply Level</span>
                </div>
                <div class="usage-gauge-card">
                    <div class="water-tank">
                        <div class="water-fill" style="height: ${prediction.reservoirLevel}%; background: ${prediction.reservoirLevel < 30 ? 'rgba(239,68,68,0.6)' : prediction.reservoirLevel < 50 ? 'rgba(245,158,11,0.6)' : 'rgba(59,130,246,0.6)'}"></div>
                    </div>
                    <span class="font-mono font-bold" style="font-size:1.3rem; color: ${prediction.reservoirLevel < 30 ? 'var(--accent-red)' : prediction.reservoirLevel < 50 ? 'var(--accent-yellow)' : 'var(--accent-blue)'}">${prediction.reservoirLevel}%</span>
                    <span class="text-xs text-muted" style="text-transform:uppercase; letter-spacing:0.5px;">Reservoir Level</span>
                </div>
                <div class="usage-gauge-card">
                    <div class="water-tank">
                        <div class="water-fill" style="height: ${prediction.groundwaterLevel}%; background: ${prediction.groundwaterLevel < 25 ? 'rgba(239,68,68,0.6)' : prediction.groundwaterLevel < 40 ? 'rgba(245,158,11,0.6)' : 'rgba(16,185,129,0.6)'}"></div>
                    </div>
                    <span class="font-mono font-bold" style="font-size:1.3rem; color: ${prediction.groundwaterLevel < 25 ? 'var(--accent-red)' : prediction.groundwaterLevel < 40 ? 'var(--accent-yellow)' : 'var(--accent-green)'}">${prediction.groundwaterLevel}%</span>
                    <span class="text-xs text-muted" style="text-transform:uppercase; letter-spacing:0.5px;">Groundwater Level</span>
                </div>
            </div>

            <div class="degrade-stat-row mt-16">
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${prediction.avgConsumption} kL</div>
                    <div class="degrade-stat-label">Avg Daily Consumption</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-safe">${prediction.avgSupply} kL</div>
                    <div class="degrade-stat-label">Avg Daily Supply</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value ${prediction.supplyDemandRatio > 90 ? 'text-danger' : prediction.supplyDemandRatio > 80 ? 'text-warning' : 'text-safe'}">${prediction.supplyDemandRatio}%</div>
                    <div class="degrade-stat-label">Supply-Demand Ratio</div>
                </div>
            </div>

            <div class="module-grid mt-16">
                <div class="card">
                    <div class="card-header">
                        <h3>Consumption vs Supply (30 Days)</h3>
                    </div>
                    <div class="chart-container" style="height:280px">
                        <canvas id="usage-chart"></canvas>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Stress Analysis</h3>
                    </div>
                    <div class="source-bars">
                        <div class="source-bar-item">
                            <div class="source-bar-header">
                                <span class="source-bar-name">Scarcity Risk Score</span>
                                <span class="source-bar-pct text-${scarcityColor}">${prediction.scarcityScore}/100</span>
                            </div>
                            <div class="source-bar-track">
                                <div class="source-bar-fill" style="width: ${prediction.scarcityScore}%; background: ${prediction.scarcityRisk === 'high' ? 'var(--gradient-danger)' : prediction.scarcityRisk === 'medium' ? 'var(--gradient-warning)' : 'var(--gradient-success)'}"></div>
                            </div>
                        </div>
                        <div class="source-bar-item">
                            <div class="source-bar-header">
                                <span class="source-bar-name">Supply Utilization</span>
                                <span class="source-bar-pct">${prediction.supplyDemandRatio}%</span>
                            </div>
                            <div class="source-bar-track">
                                <div class="source-bar-fill" style="width: ${prediction.supplyDemandRatio}%; background: var(--gradient-primary)"></div>
                            </div>
                        </div>
                    </div>

                    <div class="insight-cards mt-16">
                        <div class="insight-card">
                            <span class="insight-icon">📈</span>
                            <span class="insight-text">
                                <strong>Consumption Trend:</strong> ${prediction.consumptionTrend === 'increasing' ? 
                                    'Usage is increasing — demand may exceed supply soon.' :
                                    prediction.consumptionTrend === 'decreasing' ? 
                                    'Usage is decreasing — conservation efforts are working.' :
                                    'Usage is stable — no significant changes detected.'}
                            </span>
                        </div>
                        ${prediction.overuseDetected ? `
                            <div class="insight-card">
                                <span class="insight-icon">⚠️</span>
                                <span class="insight-text">
                                    <strong>Overuse Alert:</strong> Consumption exceeded capacity on ${prediction.overuseDays} of the last 30 days. 
                                    Consider implementing water rationing measures.
                                </span>
                            </div>
                        ` : ''}
                        ${prediction.daysToStress ? `
                            <div class="insight-card">
                                <span class="insight-icon">⏰</span>
                                <span class="insight-text">
                                    <strong>Stress Projection:</strong> At current consumption growth rate, supply stress will occur in approximately 
                                    <strong>${prediction.daysToStress} days</strong>.
                                </span>
                            </div>
                        ` : ''}
                        <div class="insight-card">
                            <span class="insight-icon">💡</span>
                            <span class="insight-text">
                                <strong>Recommendation:</strong> ${prediction.scarcityRisk === 'high' ? 
                                    'Implement immediate water conservation protocols. Activate backup supply sources.' :
                                    prediction.scarcityRisk === 'medium' ? 
                                    'Monitor consumption closely. Prepare contingency plans for supply disruption.' :
                                    'Current supply levels are healthy. Maintain standard operations.'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        `;

        renderUsageChart(usageData);
    }

    function renderUsageChart(usageData) {
        const ctx = document.getElementById('usage-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        const labels = usageData.daily.map(d => d.date);

        chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Consumption (kL)',
                        data: usageData.daily.map(d => d.consumption),
                        borderColor: '#f59e0b',
                        backgroundColor: 'rgba(245, 158, 11, 0.1)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 2,
                        borderWidth: 2,
                    },
                    {
                        label: 'Supply (kL)',
                        data: usageData.daily.map(d => d.supply),
                        borderColor: '#10b981',
                        backgroundColor: 'rgba(16, 185, 129, 0.05)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 2,
                        borderWidth: 2,
                    },
                    {
                        label: 'Capacity (kL)',
                        data: usageData.daily.map(d => d.capacity),
                        borderColor: 'rgba(239, 68, 68, 0.4)',
                        borderDash: [6, 4],
                        tension: 0,
                        fill: false,
                        pointRadius: 0,
                        borderWidth: 1,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: '#94a3b8' } },
                },
                scales: {
                    x: {
                        ticks: { color: '#64748b', maxTicksLimit: 10, font: { size: 10 } },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y: {
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-usage-stress').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
