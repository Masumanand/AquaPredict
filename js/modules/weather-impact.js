/* ===================================================================
   Module 5: Weather-Based Contamination Prediction
   Correlates weather patterns with water quality
   =================================================================== */

const WeatherImpactModule = (() => {
    let chart = null;

    function getWeatherEmoji(condition) {
        const map = { 'sunny': '☀️', 'cloudy': '☁️', 'rain': '🌧️', 'heavy-rain': '⛈️' };
        return map[condition] || '🌤️';
    }

    function render() {
        const container = document.getElementById('page-weather-impact');
        const weather = DataEngine.weatherData;
        const sourceId = DataEngine.SOURCES[0].id;
        const prediction = PredictionEngine.predictWeatherImpact(weather, sourceId);

        const outlookColor = prediction.overallOutlook === 'critical' ? 'danger' : prediction.overallOutlook === 'concerning' ? 'warning' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🌧️ Weather-Based Contamination Prediction</h2>
                    <p class="module-subtitle">7-day weather forecast correlated with water contamination risk — rainfall, temperature, and post-storm effects</p>
                </div>
                <div class="module-status-badge ${outlookColor}">
                    <span>${prediction.overallOutlook === 'critical' ? '⛈️' : prediction.overallOutlook === 'concerning' ? '🌧️' : '☀️'}</span>
                    <span>Outlook: ${prediction.overallOutlook.charAt(0).toUpperCase() + prediction.overallOutlook.slice(1)}</span>
                </div>
            </div>

            <div class="weather-row">
                <div class="weather-card">
                    <span class="weather-icon">${getWeatherEmoji(weather.current.condition)}</span>
                    <span class="weather-value">${weather.current.temperature}°C</span>
                    <span class="weather-label">Temperature</span>
                </div>
                <div class="weather-card">
                    <span class="weather-icon">💧</span>
                    <span class="weather-value">${weather.current.humidity}%</span>
                    <span class="weather-label">Humidity</span>
                </div>
                <div class="weather-card">
                    <span class="weather-icon">🌧️</span>
                    <span class="weather-value">${weather.current.rainfall} mm</span>
                    <span class="weather-label">Rainfall</span>
                </div>
                <div class="weather-card">
                    <span class="weather-icon">💨</span>
                    <span class="weather-value">${weather.current.windSpeed} km/h</span>
                    <span class="weather-label">Wind Speed</span>
                </div>
            </div>

            <div class="module-grid">
                <div class="card">
                    <div class="card-header">
                        <h3>7-Day Contamination Risk Forecast</h3>
                    </div>
                    <div class="chart-container" style="height:280px">
                        <canvas id="weather-risk-chart"></canvas>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Daily Forecast</h3>
                    </div>
                    <div class="risk-timeline" style="max-height:320px; overflow-y:auto;">
                        ${prediction.predictions.map(day => `
                            <div class="timeline-item">
                                <div style="min-width:110px;">
                                    <div style="display:flex; align-items:center; gap:6px;">
                                        <span>${getWeatherEmoji(day.condition)}</span>
                                        <span class="font-bold text-sm">${day.date}</span>
                                    </div>
                                    <div class="text-xs text-muted" style="margin-top:2px;">
                                        ${day.rainfall > 0 ? day.rainfall + ' mm rain' : 'No rain'} · ${day.temperature}°C
                                    </div>
                                </div>
                                <div class="timeline-bar-container" style="flex:1;">
                                    <div class="timeline-bar ${day.riskLevel === 'high' ? 'danger' : day.riskLevel === 'medium' ? 'warning' : 'safe'}" 
                                         style="width: ${day.riskIncrease}%"></div>
                                </div>
                                <span class="timeline-risk-label pred-status ${day.riskLevel === 'high' ? 'danger' : day.riskLevel === 'medium' ? 'warning' : 'safe'}">
                                    ${day.riskLevel.toUpperCase()}
                                </span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Impact Analysis</h3>
                </div>
                <div class="insight-cards">
                    ${prediction.predictions.filter(d => d.factors.length > 0).slice(0, 5).map(day => `
                        <div class="insight-card">
                            <span class="insight-icon">${getWeatherEmoji(day.condition)}</span>
                            <span class="insight-text">
                                <strong>${day.date}:</strong> ${day.contaminationPrediction}. 
                                ${day.factors.join('. ')}.
                            </span>
                        </div>
                    `).join('')}
                    ${prediction.predictions.filter(d => d.factors.length > 0).length === 0 ? `
                        <div class="insight-card">
                            <span class="insight-icon">✅</span>
                            <span class="insight-text">
                                <strong>Clear forecast:</strong> No significant weather-related contamination risks detected for the next 7 days.
                            </span>
                        </div>
                    ` : ''}
                    <div class="insight-card">
                        <span class="insight-icon">📊</span>
                        <span class="insight-text">
                            <strong>Summary:</strong> ${prediction.highRiskDays} high-risk days detected out of 7-day forecast. 
                            ${prediction.highRiskDays > 2 ? 'Consider activating emergency treatment protocols.' : 
                              prediction.highRiskDays > 0 ? 'Monitor closely during high-risk periods.' : 'Normal operations recommended.'}
                        </span>
                    </div>
                </div>
            </div>
        `;

        renderWeatherChart(prediction);
    }

    function renderWeatherChart(prediction) {
        const ctx = document.getElementById('weather-risk-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        chart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: prediction.predictions.map(d => d.date),
                datasets: [
                    {
                        label: 'Contamination Risk (%)',
                        data: prediction.predictions.map(d => d.riskIncrease),
                        backgroundColor: prediction.predictions.map(d => 
                            d.riskLevel === 'high' ? 'rgba(239, 68, 68, 0.6)' : 
                            d.riskLevel === 'medium' ? 'rgba(245, 158, 11, 0.6)' : 'rgba(16, 185, 129, 0.6)'
                        ),
                        borderColor: prediction.predictions.map(d => 
                            d.riskLevel === 'high' ? '#ef4444' : d.riskLevel === 'medium' ? '#f59e0b' : '#10b981'
                        ),
                        borderWidth: 2,
                        borderRadius: 6,
                    },
                    {
                        label: 'Rainfall (mm)',
                        data: prediction.predictions.map(d => d.rainfall),
                        type: 'line',
                        borderColor: '#00d4ff',
                        backgroundColor: 'rgba(0, 212, 255, 0.1)',
                        tension: 0.4,
                        fill: true,
                        pointRadius: 4,
                        pointBackgroundColor: '#00d4ff',
                        borderWidth: 2,
                        yAxisID: 'y1',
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
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y: {
                        position: 'left',
                        title: { display: true, text: 'Risk %', color: '#94a3b8' },
                        max: 100,
                        ticks: { color: '#64748b' },
                        grid: { color: 'rgba(255,255,255,0.03)' },
                    },
                    y1: {
                        position: 'right',
                        title: { display: true, text: 'Rainfall (mm)', color: '#00d4ff' },
                        ticks: { color: '#64748b' },
                        grid: { display: false },
                    },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-weather-impact').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
