/* ===================================================================
   Module 2: Health Risk Prediction
   Predicts health impacts from water quality
   =================================================================== */

const HealthRiskModule = (() => {
    let chart = null;

    function render() {
        const container = document.getElementById('page-health-risk');
        const sourceId = DataEngine.SOURCES[0].id;
        const reading = DataEngine.currentReadings[sourceId];
        const prediction = PredictionEngine.predictHealthRisk(reading);

        const overallColor = prediction.overall === 'high' ? 'danger' : prediction.overall === 'medium' ? 'warning' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🏥 Health Risk Prediction</h2>
                    <p class="module-subtitle">Predicting health impacts based on water quality parameters — stomach infections, diarrhea, skin irritation, and long-term damage</p>
                </div>
                <div class="module-status-badge ${overallColor}">
                    <span>${prediction.overall === 'high' ? '🚨' : prediction.overall === 'medium' ? '⚠️' : '✅'}</span>
                    <span>Health Risk: ${prediction.overall.toUpperCase()}</span>
                </div>
            </div>

            <div class="module-grid">
                <div class="card">
                    <div class="card-header">
                        <h3>Health Risk Assessment</h3>
                    </div>
                    <div class="health-risk-cards">
                        ${prediction.risks.map(risk => `
                            <div class="health-risk-item">
                                <span class="health-icon">${risk.icon}</span>
                                <div class="health-info">
                                    <div class="health-name">${risk.name}</div>
                                    <div class="health-desc">${risk.description}</div>
                                    <div class="health-desc text-muted mt-16" style="margin-top:4px; font-size: 0.7rem;">
                                        ${risk.cause}
                                    </div>
                                </div>
                                <span class="health-risk-level pred-status ${risk.level === 'high' ? 'danger' : risk.level === 'medium' ? 'warning' : 'safe'}">
                                    ${risk.risk}%
                                </span>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Risk Distribution</h3>
                    </div>
                    <div class="chart-container chart-container-sm">
                        <canvas id="health-risk-chart"></canvas>
                    </div>
                    
                    <div class="card-header mt-16">
                        <h3>Current Parameters</h3>
                    </div>
                    <div class="param-status-grid">
                        <div class="param-item">
                            <span class="param-name">pH</span>
                            <span class="param-value ${reading.pH >= 6.5 && reading.pH <= 8.5 ? 'safe' : 'danger'}">${reading.pH.toFixed(2)}</span>
                        </div>
                        <div class="param-item">
                            <span class="param-name">Turbidity</span>
                            <span class="param-value ${reading.turbidity <= 5 ? 'safe' : reading.turbidity <= 10 ? 'warning' : 'danger'}">${reading.turbidity.toFixed(2)} NTU</span>
                        </div>
                        <div class="param-item">
                            <span class="param-name">TDS</span>
                            <span class="param-value ${reading.tds <= 500 ? 'safe' : reading.tds <= 800 ? 'warning' : 'danger'}">${Math.round(reading.tds)} mg/L</span>
                        </div>
                        <div class="param-item">
                            <span class="param-name">DO₂</span>
                            <span class="param-value ${reading.dissolvedOxygen >= 6 ? 'safe' : reading.dissolvedOxygen >= 4 ? 'warning' : 'danger'}">${reading.dissolvedOxygen.toFixed(2)} mg/L</span>
                        </div>
                        <div class="param-item">
                            <span class="param-name">Chlorine</span>
                            <span class="param-value ${reading.chlorine >= 0.2 && reading.chlorine <= 4 ? 'safe' : 'warning'}">${reading.chlorine.toFixed(2)} mg/L</span>
                        </div>
                        <div class="param-item">
                            <span class="param-name">Hardness</span>
                            <span class="param-value ${reading.hardness <= 300 ? 'safe' : 'warning'}">${reading.hardness} mg/L</span>
                        </div>
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Health Impact Analysis</h3>
                </div>
                <div class="insight-cards">
                    <div class="insight-card">
                        <span class="insight-icon">🔬</span>
                        <span class="insight-text">
                            <strong>Microbial Risk:</strong> ${reading.turbidity > 5 ? 
                                'Turbidity at ' + reading.turbidity + ' NTU exceeds WHO limit (5 NTU). Microbial pathogens may be present, increasing gastrointestinal infection risk.' :
                                'Turbidity within safe limits. Low risk of microbial contamination.'}
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">⚗️</span>
                        <span class="insight-text">
                            <strong>Chemical Risk:</strong> ${reading.tds > 500 ? 
                                'TDS at ' + reading.tds + ' mg/L is above recommended limit. Possible heavy metal or mineral contamination.' :
                                'TDS within acceptable range. Chemical contamination risk is low.'}
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">🛡️</span>
                        <span class="insight-text">
                            <strong>Disinfection Status:</strong> ${reading.chlorine >= 0.2 && reading.chlorine <= 4 ? 
                                'Chlorine level at ' + reading.chlorine + ' mg/L — adequate disinfection maintained.' :
                                reading.chlorine < 0.2 ? 'Chlorine at ' + reading.chlorine + ' mg/L — INSUFFICIENT disinfection. Pathogen risk elevated.' :
                                'Chlorine at ' + reading.chlorine + ' mg/L — excessive. May cause skin/eye irritation.'}
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">🌡️</span>
                        <span class="insight-text">
                            <strong>Temperature Factor:</strong> ${reading.temperature > 30 ? 
                                'Water temperature at ' + reading.temperature + '°C is elevated. Warmer water accelerates bacterial reproduction.' :
                                'Water temperature at ' + reading.temperature + '°C — within normal range for pathogen suppression.'}
                        </span>
                    </div>
                </div>
            </div>
        `;

        renderRadarChart(prediction);
    }

    function renderRadarChart(prediction) {
        const ctx = document.getElementById('health-risk-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        chart = new Chart(ctx, {
            type: 'radar',
            data: {
                labels: prediction.risks.map(r => r.name),
                datasets: [{
                    label: 'Risk Level (%)',
                    data: prediction.risks.map(r => r.risk),
                    backgroundColor: 'rgba(239, 68, 68, 0.15)',
                    borderColor: '#ef4444',
                    pointBackgroundColor: prediction.risks.map(r => 
                        r.level === 'high' ? '#ef4444' : r.level === 'medium' ? '#f59e0b' : '#10b981'
                    ),
                    pointBorderColor: '#fff',
                    pointRadius: 5,
                    borderWidth: 2,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                },
                scales: {
                    r: {
                        beginAtZero: true,
                        max: 100,
                        ticks: { color: '#64748b', backdropColor: 'transparent', font: { size: 10 } },
                        grid: { color: 'rgba(255,255,255,0.05)' },
                        pointLabels: { color: '#94a3b8', font: { size: 11, family: 'Inter' } },
                        angleLines: { color: 'rgba(255,255,255,0.05)' },
                    },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-health-risk').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
