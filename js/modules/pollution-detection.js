/* ===================================================================
   Module 4: Pollution Source Detection
   Identifies probable contamination sources
   =================================================================== */

const PollutionDetectionModule = (() => {
    let chart = null;

    function render() {
        const container = document.getElementById('page-pollution-detection');
        const sourceId = DataEngine.SOURCES[1].id; // River source — more interesting
        const reading = DataEngine.currentReadings[sourceId];
        const weather = DataEngine.weatherData.current;
        const prediction = PredictionEngine.detectPollutionSource(reading, weather);

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🏭 Pollution Source Detection</h2>
                    <p class="module-subtitle">AI-powered identification of probable contamination sources using multi-parameter analysis</p>
                </div>
                <div class="module-status-badge ${prediction.confidence > 60 ? 'warning' : 'safe'}">
                    <span>${prediction.primaryIcon}</span>
                    <span>Primary: ${prediction.primary} (${prediction.confidence}%)</span>
                </div>
            </div>

            <div class="module-grid">
                <div class="card">
                    <div class="card-header">
                        <h3>Contamination Source Probability</h3>
                    </div>
                    <div class="chart-container chart-container-sm">
                        <canvas id="pollution-chart"></canvas>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Source Analysis</h3>
                    </div>
                    <div class="source-bars">
                        ${prediction.sources.map(src => `
                            <div class="source-bar-item">
                                <div class="source-bar-header">
                                    <span class="source-bar-name">${src.icon} ${src.name}</span>
                                    <span class="source-bar-pct" style="color: ${src.color}">${src.probability}%</span>
                                </div>
                                <div class="source-bar-track">
                                    <div class="source-bar-fill" style="width: ${src.probability}%; background: ${src.color}"></div>
                                </div>
                                <div class="text-xs text-muted" style="margin-top:4px;">
                                    Indicators: ${src.indicators.length > 0 ? src.indicators.join(', ') : 'No strong indicators'}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Detection Logic & Evidence</h3>
                </div>
                <div class="insight-cards">
                    <div class="insight-card">
                        <span class="insight-icon">🏭</span>
                        <span class="insight-text">
                            <strong>Industrial Waste Detection:</strong> High TDS (>${reading.tds > 500 ? reading.tds + ' mg/L ⚠️' : reading.tds + ' mg/L ✅'}) + 
                            ${reading.conductivity > 1000 ? 'elevated conductivity (' + reading.conductivity + ' µS/cm) ⚠️' : 'normal conductivity ✅'} +
                            ${(reading.pH < 5.5 || reading.pH > 9.5) ? 'extreme pH (' + reading.pH + ') ⚠️' : 'normal pH ✅'}
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">🚰</span>
                        <span class="insight-text">
                            <strong>Sewage Leakage Detection:</strong> Turbidity ${reading.turbidity > 5 ? 'elevated (' + reading.turbidity + ' NTU) ⚠️' : 'normal ✅'} + 
                            DO₂ ${reading.dissolvedOxygen < 6 ? 'depleted (' + reading.dissolvedOxygen + ' mg/L) ⚠️' : 'adequate ✅'} +
                            Chlorine ${reading.chlorine < 0.2 ? 'insufficient ⚠️' : 'adequate ✅'}
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">🌾</span>
                        <span class="insight-text">
                            <strong>Agricultural Runoff Detection:</strong> ${weather ? 'Rainfall: ' + weather.rainfall + ' mm' : 'No weather data'} + 
                            Turbidity ${reading.turbidity > 8 ? 'high (' + reading.turbidity + ' NTU) ⚠️' : 'normal ✅'} +
                            Hardness ${reading.hardness > 250 ? 'elevated ⚠️' : 'normal ✅'}
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">📊</span>
                        <span class="insight-text">
                            <strong>Classification Method:</strong> Multi-parameter rule-based analysis comparing current readings against known contamination signatures. 
                            Pattern matching normalized to 100% probability distribution.
                        </span>
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>All Sources — Pollution Analysis</h3>
                </div>
                <div class="param-status-grid" style="grid-template-columns: repeat(3, 1fr);">
                    ${DataEngine.SOURCES.map(src => {
                        const r = DataEngine.currentReadings[src.id];
                        const p = PredictionEngine.detectPollutionSource(r, weather);
                        return `
                            <div class="param-item" style="flex-direction:column; align-items:flex-start; gap:6px;">
                                <span class="param-name" style="font-weight:600; color:var(--text-primary);">📍 ${src.name}</span>
                                <div style="display:flex; justify-content:space-between; width:100%;">
                                    <span class="text-xs text-muted">Primary Source</span>
                                    <span class="text-sm font-bold">${p.primaryIcon} ${p.primary}</span>
                                </div>
                                <div style="display:flex; justify-content:space-between; width:100%;">
                                    <span class="text-xs text-muted">Confidence</span>
                                    <span class="font-mono text-sm">${p.confidence}%</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;

        renderDonutChart(prediction);
    }

    function renderDonutChart(prediction) {
        const ctx = document.getElementById('pollution-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        chart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: prediction.sources.map(s => s.name),
                datasets: [{
                    data: prediction.sources.map(s => s.probability),
                    backgroundColor: prediction.sources.map(s => s.color + '33'),
                    borderColor: prediction.sources.map(s => s.color),
                    borderWidth: 2,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '60%',
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: '#94a3b8', font: { family: 'Inter', size: 11 }, padding: 12 },
                    },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-pollution-detection').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
