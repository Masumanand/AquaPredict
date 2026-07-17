/* ===================================================================
   Module 8: Parameter-Level Prediction
   Forecasts individual water quality parameters
   =================================================================== */

const ParameterForecastModule = (() => {
    let charts = {};

    function render() {
        const container = document.getElementById('page-parameter-forecast');
        const sourceId = DataEngine.SOURCES[0].id;
        const forecasts = PredictionEngine.predictParameters(sourceId, 7);
        const params = Object.keys(forecasts);

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🧪 Parameter-Level Prediction</h2>
                    <p class="module-subtitle">7-day forward projection for each water quality parameter with 95% confidence intervals</p>
                </div>
                <div class="module-status-badge safe">
                    <span>🔬</span>
                    <span>Scientific Forecast</span>
                </div>
            </div>

            <div class="degrade-stat-row" style="grid-template-columns: repeat(5, 1fr);">
                ${params.map(param => {
                    const f = forecasts[param];
                    const isSafe = (f.safeMin === null || f.current >= f.safeMin) && (f.safeMax === null || f.current <= f.safeMax);
                    return `
                        <div class="degrade-stat">
                            <div class="degrade-stat-value ${isSafe ? 'text-safe' : 'text-danger'}">${f.current}</div>
                            <div class="degrade-stat-label">${f.label} ${f.unit ? '(' + f.unit + ')' : ''}</div>
                            <div class="text-xs ${f.trend === 'rising' ? 'text-warning' : f.trend === 'falling' ? 'text-info' : 'text-muted'}" style="margin-top:4px;">
                                ${f.trend === 'rising' ? '↗ Rising' : f.trend === 'falling' ? '↘ Falling' : '→ Stable'}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>

            <div class="module-grid mt-16">
                ${params.map((param, idx) => {
                    const f = forecasts[param];
                    return `
                        <div class="card">
                            <div class="card-header">
                                <h3>${f.label} Forecast</h3>
                                <span class="pred-status ${f.trend === 'rising' ? 'warning' : f.trend === 'falling' ? 'warning' : 'safe'}" style="font-size:0.65rem;">
                                    ${f.trend.toUpperCase()}
                                </span>
                            </div>
                            <div class="chart-container" style="height:220px">
                                <canvas id="param-chart-${param}"></canvas>
                            </div>
                            <div style="display:flex; justify-content:space-between; margin-top:10px; padding:0 4px;">
                                <div class="text-xs text-muted">Mean: <strong class="text-info">${f.mean}</strong></div>
                                <div class="text-xs text-muted">σ: <strong>${f.stddev}</strong></div>
                                <div class="text-xs text-muted">Safe: <strong class="text-safe">${f.safeMin !== null ? f.safeMin + '-' + f.safeMax : 'N/A'}</strong></div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Forecast Methodology</h3>
                </div>
                <div class="insight-cards">
                    <div class="insight-card">
                        <span class="insight-icon">📈</span>
                        <span class="insight-text">
                            <strong>Linear Regression:</strong> Trend analysis using OLS linear regression on 72-hour historical data. 
                            Projects forward based on slope and intercept of fitted line.
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">📊</span>
                        <span class="insight-text">
                            <strong>Confidence Bands:</strong> 95% confidence intervals calculated using ±1.96σ (standard deviation) 
                            from predicted values. Bands account for historical variability.
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">⚗️</span>
                        <span class="insight-text">
                            <strong>Safe Ranges:</strong> Based on WHO/EPA guidelines. pH: 6.5-8.5, Turbidity: 0-5 NTU, 
                            TDS: 0-500 mg/L, Dissolved O₂: 6-14 mg/L, Temperature: 10-30°C.
                        </span>
                    </div>
                </div>
            </div>
        `;

        // Render individual charts
        params.forEach(param => renderParamChart(param, forecasts[param]));
    }

    function renderParamChart(param, forecast) {
        const ctx = document.getElementById(`param-chart-${param}`);
        if (!ctx) return;
        if (charts[param]) charts[param].destroy();

        const labels = forecast.forecast.map(f => {
            const d = new Date(f.timestamp);
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit' });
        });

        const colors = {
            pH: '#00d4ff',
            turbidity: '#f59e0b',
            tds: '#8b5cf6',
            dissolvedOxygen: '#10b981',
            temperature: '#ef4444',
        };

        const color = colors[param] || '#00d4ff';

        const annotations = {};
        if (forecast.safeMin !== null) {
            annotations.safeMin = {
                type: 'line', yMin: forecast.safeMin, yMax: forecast.safeMin,
                borderColor: 'rgba(16, 185, 129, 0.3)', borderDash: [4, 4], borderWidth: 1,
            };
            annotations.safeMax = {
                type: 'line', yMin: forecast.safeMax, yMax: forecast.safeMax,
                borderColor: 'rgba(16, 185, 129, 0.3)', borderDash: [4, 4], borderWidth: 1,
            };
        }

        charts[param] = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Predicted',
                        data: forecast.forecast.map(f => f.predicted),
                        borderColor: color,
                        backgroundColor: color + '15',
                        tension: 0.4,
                        fill: false,
                        pointRadius: 2,
                        borderWidth: 2,
                    },
                    {
                        label: 'Upper 95% CI',
                        data: forecast.forecast.map(f => f.upper),
                        borderColor: color + '40',
                        backgroundColor: color + '08',
                        tension: 0.4,
                        fill: '+1',
                        pointRadius: 0,
                        borderWidth: 1,
                        borderDash: [3, 3],
                    },
                    {
                        label: 'Lower 95% CI',
                        data: forecast.forecast.map(f => f.lower),
                        borderColor: color + '40',
                        backgroundColor: 'transparent',
                        tension: 0.4,
                        fill: false,
                        pointRadius: 0,
                        borderWidth: 1,
                        borderDash: [3, 3],
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    annotation: { annotations },
                },
                scales: {
                    x: {
                        ticks: { color: '#64748b', maxTicksLimit: 6, font: { size: 9 } },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y: {
                        ticks: { color: '#64748b', font: { size: 10 } },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-parameter-forecast').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
