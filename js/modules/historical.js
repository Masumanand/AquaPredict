/* ===================================================================
   Module: Historical Data Analysis
   Past data trends with time range filters
   =================================================================== */

const HistoricalModule = (() => {
    let chart = null;
    let currentRange = '7d';
    let currentParam = 'pH';
    let currentSource = DataEngine.SOURCES[0].id;

    function getHoursForRange(range) {
        const map = { '24h': 24, '7d': 168, '30d': 720, '90d': 2160 };
        return map[range] || 168;
    }

    function render() {
        const container = document.getElementById('page-historical');
        const hours = getHoursForRange(currentRange);
        const data = DataEngine.getRecentData(currentSource, hours);
        const src = DataEngine.SOURCES.find(s => s.id === currentSource);

        // Compute stats
        const values = data.map(d => d[currentParam]);
        const avg = values.length > 0 ? PredictionEngine.mean(values) : 0;
        const sd = values.length > 0 ? PredictionEngine.stddev(values) : 0;
        const min = values.length > 0 ? Math.min(...values) : 0;
        const max = values.length > 0 ? Math.max(...values) : 0;

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>📉 Historical Data Analysis</h2>
                    <p class="module-subtitle">Explore past water quality trends with customizable time ranges, parameters, and statistical analysis</p>
                </div>
                <div class="module-status-badge safe">
                    <span>📊</span>
                    <span>${data.length.toLocaleString()} Data Points</span>
                </div>
            </div>

            <!-- Filter Controls -->
            <div class="filter-bar">
                <div class="filter-group">
                    <label class="filter-label">Time Range</label>
                    <div class="filter-buttons">
                        <button class="filter-btn ${currentRange === '24h' ? 'active' : ''}" onclick="HistoricalModule.setRange('24h')">Last 24h</button>
                        <button class="filter-btn ${currentRange === '7d' ? 'active' : ''}" onclick="HistoricalModule.setRange('7d')">Last 7 Days</button>
                        <button class="filter-btn ${currentRange === '30d' ? 'active' : ''}" onclick="HistoricalModule.setRange('30d')">Last 30 Days</button>
                        <button class="filter-btn ${currentRange === '90d' ? 'active' : ''}" onclick="HistoricalModule.setRange('90d')">Last 90 Days</button>
                    </div>
                </div>
                <div class="filter-group">
                    <label class="filter-label">Parameter</label>
                    <div class="filter-buttons">
                        <button class="filter-btn ${currentParam === 'pH' ? 'active' : ''}" onclick="HistoricalModule.setParam('pH')">pH</button>
                        <button class="filter-btn ${currentParam === 'turbidity' ? 'active' : ''}" onclick="HistoricalModule.setParam('turbidity')">Turbidity</button>
                        <button class="filter-btn ${currentParam === 'tds' ? 'active' : ''}" onclick="HistoricalModule.setParam('tds')">TDS</button>
                        <button class="filter-btn ${currentParam === 'dissolvedOxygen' ? 'active' : ''}" onclick="HistoricalModule.setParam('dissolvedOxygen')">DO₂</button>
                        <button class="filter-btn ${currentParam === 'temperature' ? 'active' : ''}" onclick="HistoricalModule.setParam('temperature')">Temp</button>
                    </div>
                </div>
                <div class="filter-group">
                    <label class="filter-label">Source</label>
                    <div class="filter-buttons">
                        ${DataEngine.SOURCES.map(s => `
                            <button class="filter-btn ${currentSource === s.id ? 'active' : ''}" onclick="HistoricalModule.setSource('${s.id}')" title="${s.name}">${s.name.split(' ')[0]}</button>
                        `).join('')}
                    </div>
                </div>
            </div>

            <div class="degrade-stat-row mt-16" style="grid-template-columns: repeat(5, 1fr);">
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${avg.toFixed(2)}</div>
                    <div class="degrade-stat-label">Average</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-safe">${min.toFixed(2)}</div>
                    <div class="degrade-stat-label">Minimum</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-warning">${max.toFixed(2)}</div>
                    <div class="degrade-stat-label">Maximum</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${sd.toFixed(3)}</div>
                    <div class="degrade-stat-label">Std Deviation</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${data.length.toLocaleString()}</div>
                    <div class="degrade-stat-label">Readings</div>
                </div>
            </div>

            <div class="card mt-16">
                <div class="card-header">
                    <h3>${DataEngine.SAFE_RANGES[currentParam]?.label || currentParam} — ${src?.name || 'Unknown'} (${currentRange})</h3>
                    <span class="card-badge badge-count">${currentRange.toUpperCase()}</span>
                </div>
                <div class="chart-container" style="height:350px">
                    <canvas id="historical-chart"></canvas>
                </div>
            </div>

            <div class="module-grid mt-16">
                <div class="card">
                    <div class="card-header">
                        <h3>Distribution Analysis</h3>
                    </div>
                    <div class="chart-container chart-container-sm">
                        <canvas id="historical-histogram"></canvas>
                    </div>
                </div>
                <div class="card">
                    <div class="card-header">
                        <h3>Statistical Insights</h3>
                    </div>
                    <div class="insight-cards">
                        <div class="insight-card">
                            <span class="insight-icon">📊</span>
                            <span class="insight-text">
                                <strong>Data Coverage:</strong> ${data.length.toLocaleString()} readings over ${currentRange === '24h' ? '24 hours' : currentRange === '7d' ? '7 days' : currentRange === '30d' ? '30 days' : '90 days'} 
                                from <strong>${src?.name || 'Unknown source'}</strong>.
                            </span>
                        </div>
                        <div class="insight-card">
                            <span class="insight-icon">📈</span>
                            <span class="insight-text">
                                <strong>Trend:</strong> ${values.length > 10 ? (() => {
                                    const t = PredictionEngine.linearRegression(values.map((v, i) => ({x: i, y: v})));
                                    return t.slope > 0.01 ? 'Increasing trend detected (slope: +' + t.slope.toFixed(4) + '/reading). R²: ' + t.r2.toFixed(3) :
                                           t.slope < -0.01 ? 'Decreasing trend detected (slope: ' + t.slope.toFixed(4) + '/reading). R²: ' + t.r2.toFixed(3) :
                                           'Stable — no significant trend detected. R²: ' + t.r2.toFixed(3);
                                })() : 'Insufficient data for trend analysis.'}
                            </span>
                        </div>
                        <div class="insight-card">
                            <span class="insight-icon">⚠️</span>
                            <span class="insight-text">
                                <strong>Exceedances:</strong> ${(() => {
                                    const safe = DataEngine.SAFE_RANGES[currentParam];
                                    if (!safe) return 'No safe range defined.';
                                    const exceed = values.filter(v => v < safe.min || v > safe.max).length;
                                    const pct = values.length > 0 ? ((exceed / values.length) * 100).toFixed(1) : 0;
                                    return exceed > 0 ? exceed + ' readings (' + pct + '%) exceeded safe range (' + safe.min + '-' + safe.max + ' ' + safe.unit + ').' : 
                                           'All readings within safe range (' + safe.min + '-' + safe.max + ' ' + safe.unit + '). ✅';
                                })()}
                            </span>
                        </div>
                        <div class="insight-card">
                            <span class="insight-icon">🔔</span>
                            <span class="insight-text">
                                <strong>Variability:</strong> Coefficient of variation: ${avg > 0 ? ((sd / avg) * 100).toFixed(1) : 0}%. 
                                ${sd / avg > 0.15 ? 'High variability suggests unstable conditions.' : 'Low variability indicates stable, reliable readings.'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        `;

        renderMainChart(data, values);
        renderHistogram(values);
    }

    function renderMainChart(data, values) {
        const ctx = document.getElementById('historical-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        // Downsample for performance
        const maxPoints = 200;
        const step = Math.max(1, Math.floor(data.length / maxPoints));
        const sampledData = data.filter((_, i) => i % step === 0);

        const labels = sampledData.map(d => {
            const dt = new Date(d.timestamp);
            return currentRange === '24h' ? dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) :
                   dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        });

        const ma = PredictionEngine.movingAverage(sampledData.map(d => d[currentParam]), 6);
        const safe = DataEngine.SAFE_RANGES[currentParam];

        const annotations = {};
        if (safe) {
            annotations.safeMin = { type: 'line', yMin: safe.min, yMax: safe.min, borderColor: 'rgba(16,185,129,0.4)', borderDash: [4, 4], borderWidth: 1, label: { display: true, content: 'Min Safe', color: '#10b981', font: { size: 9 }, position: 'start' } };
            annotations.safeMax = { type: 'line', yMin: safe.max, yMax: safe.max, borderColor: 'rgba(16,185,129,0.4)', borderDash: [4, 4], borderWidth: 1, label: { display: true, content: 'Max Safe', color: '#10b981', font: { size: 9 }, position: 'start' } };
        }

        const colors = { pH: '#00d4ff', turbidity: '#f59e0b', tds: '#8b5cf6', dissolvedOxygen: '#10b981', temperature: '#ef4444' };
        const color = colors[currentParam] || '#00d4ff';

        chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: DataEngine.SAFE_RANGES[currentParam]?.label || currentParam,
                        data: sampledData.map(d => d[currentParam]),
                        borderColor: color,
                        backgroundColor: color + '10',
                        tension: 0.3,
                        fill: true,
                        pointRadius: currentRange === '24h' ? 2 : 0,
                        borderWidth: 1.5,
                    },
                    {
                        label: 'Moving Average',
                        data: ma,
                        borderColor: '#ec4899',
                        borderDash: [5, 3],
                        tension: 0.4,
                        fill: false,
                        pointRadius: 0,
                        borderWidth: 2,
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { labels: { color: '#94a3b8' } },
                    annotation: { annotations },
                },
                scales: {
                    x: { ticks: { color: '#64748b', maxTicksLimit: 15, font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            },
        });
    }

    function renderHistogram(values) {
        const ctx = document.getElementById('historical-histogram');
        if (!ctx) return;

        const bins = 15;
        const min = Math.min(...values);
        const max = Math.max(...values);
        const binWidth = (max - min) / bins || 1;
        const histogram = new Array(bins).fill(0);
        values.forEach(v => {
            const idx = Math.min(bins - 1, Math.floor((v - min) / binWidth));
            histogram[idx]++;
        });

        const labels = histogram.map((_, i) => (min + i * binWidth).toFixed(1));
        const colors = { pH: '#00d4ff', turbidity: '#f59e0b', tds: '#8b5cf6', dissolvedOxygen: '#10b981', temperature: '#ef4444' };
        const color = colors[currentParam] || '#00d4ff';

        new Chart(ctx, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Frequency',
                    data: histogram,
                    backgroundColor: color + '55',
                    borderColor: color,
                    borderWidth: 1,
                    borderRadius: 4,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { title: { display: true, text: DataEngine.SAFE_RANGES[currentParam]?.label || currentParam, color: '#94a3b8' }, ticks: { color: '#64748b', font: { size: 9 } }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { title: { display: true, text: 'Frequency', color: '#94a3b8' }, ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            },
        });
    }

    function setRange(range) { currentRange = range; render(); }
    function setParam(param) { currentParam = param; render(); }
    function setSource(srcId) { currentSource = srcId; render(); }

    function update() {
        if (document.getElementById('page-historical').classList.contains('active')) {
            render();
        }
    }

    return { render, update, setRange, setParam, setSource };
})();
