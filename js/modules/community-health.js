/* ===================================================================
   Module 6: Community Health Correlation
   Correlates user complaints with water quality
   =================================================================== */

const CommunityHealthModule = (() => {
    let chart = null;
    let map = null;

    function render() {
        const container = document.getElementById('page-community-health');
        const sourceId = DataEngine.SOURCES[0].id;
        const reports = DataEngine.communityReports;
        const prediction = PredictionEngine.predictCommunityHealth(reports, sourceId);

        const outbreakColor = prediction.outbreakRisk === 'high' ? 'danger' : prediction.outbreakRisk === 'medium' ? 'warning' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>👥 Community Health Correlation</h2>
                    <p class="module-subtitle">Analyzing community health reports and correlating with water quality trends to predict outbreaks</p>
                </div>
                <div class="module-status-badge ${outbreakColor}">
                    <span>${prediction.outbreakRisk === 'high' ? '🚨' : prediction.outbreakRisk === 'medium' ? '⚠️' : '✅'}</span>
                    <span>Outbreak Risk: ${prediction.outbreakRisk.toUpperCase()}</span>
                </div>
            </div>

            <div class="degrade-stat-row">
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${reports.length}</div>
                    <div class="degrade-stat-label">Total Reports (7 Days)</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-danger">${reports.filter(r => r.type === 'illness').length}</div>
                    <div class="degrade-stat-label">Illness Reports</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value ${prediction.correlationWQI < 60 ? 'text-danger' : prediction.correlationWQI < 80 ? 'text-warning' : 'text-safe'}">${Math.round(prediction.correlationWQI)}</div>
                    <div class="degrade-stat-label">Avg Water Quality Index</div>
                </div>
            </div>

            <div class="module-grid">
                <div class="card">
                    <div class="card-header">
                        <h3>Complaint Heatmap</h3>
                    </div>
                    <div class="map-container" id="community-map-container"></div>
                    <div class="map-legend">
                        <div class="legend-item"><span class="legend-dot" style="background:#ef4444"></span>High Risk Area</div>
                        <div class="legend-item"><span class="legend-dot" style="background:#f59e0b"></span>Medium Risk</div>
                        <div class="legend-item"><span class="legend-dot" style="background:#10b981"></span>Low Risk</div>
                        <div class="legend-item"><span class="legend-dot" style="background:#00d4ff"></span>Water Source</div>
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Area Risk Analysis</h3>
                    </div>
                    <div class="source-bars" style="max-height:400px; overflow-y:auto;">
                        ${prediction.clusters.map(cluster => `
                            <div class="source-bar-item">
                                <div class="source-bar-header">
                                    <span class="source-bar-name" style="font-size:0.8rem;">📍 ${cluster.area}</span>
                                    <span class="pred-status ${cluster.outbreakRisk === 'high' ? 'danger' : cluster.outbreakRisk === 'medium' ? 'warning' : 'safe'}" style="font-size:0.65rem;">
                                        ${cluster.outbreakRisk.toUpperCase()}
                                    </span>
                                </div>
                                <div class="source-bar-track">
                                    <div class="source-bar-fill" style="width: ${cluster.outbreakScore}%; background: ${cluster.outbreakRisk === 'high' ? 'var(--gradient-danger)' : cluster.outbreakRisk === 'medium' ? 'var(--gradient-warning)' : 'var(--gradient-success)'}"></div>
                                </div>
                                <div style="display:flex; gap:12px; margin-top:4px;">
                                    <span class="text-xs text-muted">📋 ${cluster.totalComplaints} complaints</span>
                                    <span class="text-xs text-muted">🏥 ${cluster.illnessReports} illness</span>
                                    <span class="text-xs text-muted">⏰ ${cluster.recentComplaints} recent</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Complaint Distribution</h3>
                </div>
                <div class="chart-container" style="height:250px">
                    <canvas id="community-chart"></canvas>
                </div>
            </div>

            <div class="card module-full">
                <div class="card-header">
                    <h3>Outbreak Prediction Insights</h3>
                </div>
                <div class="insight-cards">
                    ${prediction.hotspot ? `
                        <div class="insight-card">
                            <span class="insight-icon">🔴</span>
                            <span class="insight-text">
                                <strong>Hotspot Alert:</strong> ${prediction.hotspot.area} has the highest outbreak risk score (${prediction.hotspot.outbreakScore}/100) 
                                with ${prediction.hotspot.illnessReports} illness reports and ${prediction.hotspot.recentComplaints} complaints in the last 48 hours.
                            </span>
                        </div>
                    ` : ''}
                    <div class="insight-card">
                        <span class="insight-icon">📊</span>
                        <span class="insight-text">
                            <strong>Water Quality Correlation:</strong> Current average WQI is ${Math.round(prediction.correlationWQI)}. 
                            ${prediction.correlationWQI < 60 ? 'Poor water quality strongly correlates with increased illness reports.' : 
                              prediction.correlationWQI < 80 ? 'Moderate water quality — monitor for increasing complaints.' : 
                              'Good water quality — illness reports likely from other causes.'}
                        </span>
                    </div>
                    <div class="insight-card">
                        <span class="insight-icon">🔮</span>
                        <span class="insight-text">
                            <strong>Prediction:</strong> ${prediction.outbreakRisk === 'high' ? 
                                'High probability of water-related illness outbreak in affected areas. Recommend immediate water quality testing and public advisory.' :
                                prediction.outbreakRisk === 'medium' ? 
                                'Moderate outbreak risk detected. Increase monitoring frequency and prepare response protocols.' :
                                'Low outbreak risk. Continue routine monitoring.'}
                        </span>
                    </div>
                </div>
            </div>
        `;

        renderMap(prediction, reports);
        renderComplaintChart(reports);
    }

    function renderMap(prediction, reports) {
        const mapContainer = document.getElementById('community-map-container');
        if (!mapContainer) return;

        if (map) { map.remove(); map = null; }

        map = L.map(mapContainer, {
            center: [12.9716, 77.5946],
            zoom: 12,
            scrollWheelZoom: true,
            dragging: true,
            zoomControl: true,
            doubleClickZoom: true,
            touchZoom: true,
        });

        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            attribution: '© CartoDB',
            maxZoom: 18,
        }).addTo(map);

        const allLatLngs = [];

        // Add water sources
        DataEngine.SOURCES.forEach(src => {
            allLatLngs.push([src.lat, src.lng]);
            L.circleMarker([src.lat, src.lng], {
                radius: 8,
                fillColor: '#00d4ff',
                color: '#00d4ff',
                weight: 2,
                opacity: 0.8,
                fillOpacity: 0.4,
            }).addTo(map).bindPopup(`<strong>${src.name}</strong><br>Type: ${src.type}`);
        });

        // Add complaint markers
        prediction.clusters.forEach(cluster => {
            const color = cluster.outbreakRisk === 'high' ? '#ef4444' : cluster.outbreakRisk === 'medium' ? '#f59e0b' : '#10b981';
            allLatLngs.push([cluster.lat, cluster.lng]);
            L.circleMarker([cluster.lat, cluster.lng], {
                radius: 6 + cluster.outbreakScore / 10,
                fillColor: color,
                color: color,
                weight: 2,
                opacity: 0.7,
                fillOpacity: 0.3,
            }).addTo(map).bindPopup(
                `<strong>${cluster.area}</strong><br>` +
                `Complaints: ${cluster.totalComplaints}<br>` +
                `Illness: ${cluster.illnessReports}<br>` +
                `Risk: ${cluster.outbreakRisk.toUpperCase()}`
            );
        });

        // Fit map to show all markers
        if (allLatLngs.length > 0) {
            map.fitBounds(allLatLngs, { padding: [30, 30] });
        }

        setTimeout(() => map.invalidateSize(), 200);
    }

    function renderComplaintChart(reports) {
        const ctx = document.getElementById('community-chart');
        if (!ctx) return;
        if (chart) chart.destroy();

        const types = {};
        reports.forEach(r => {
            types[r.type] = (types[r.type] || 0) + 1;
        });

        const labels = Object.keys(types);
        const data = Object.values(types);
        const colors = ['#ef4444', '#f59e0b', '#8b5cf6', '#00d4ff', '#10b981', '#ec4899'];

        chart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels.map(l => l.charAt(0).toUpperCase() + l.slice(1)),
                datasets: [{
                    label: 'Number of Reports',
                    data,
                    backgroundColor: labels.map((_, i) => colors[i % colors.length] + '66'),
                    borderColor: labels.map((_, i) => colors[i % colors.length]),
                    borderWidth: 2,
                    borderRadius: 6,
                }],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                    y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,0.03)' } },
                },
            },
        });
    }

    function update() {
        if (document.getElementById('page-community-health').classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
