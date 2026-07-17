/* ===================================================================
   Module 10: Geo-Based Risk Prediction
   Interactive map with contamination spread prediction
   Centered on Bengaluru with zoom/pan area selection
   =================================================================== */

const GeoRiskModule = (() => {
    let map = null;
    let markersLayer = null;
    let riskZonesLayer = null;
    let spreadLinesLayer = null;

    // Bengaluru regions for area navigation
    const BENGALURU_AREAS = {
        'all': { name: 'All Bengaluru', center: [12.9716, 77.5946], zoom: 11 },
        'north': { name: 'North Bengaluru', center: [13.0350, 77.5700], zoom: 13 },
        'south': { name: 'South Bengaluru', center: [12.9100, 77.5900], zoom: 13 },
        'east': { name: 'East Bengaluru', center: [12.9600, 77.7300], zoom: 13 },
        'west': { name: 'West Bengaluru', center: [12.9600, 77.5200], zoom: 13 },
        'central': { name: 'Central Bengaluru', center: [12.9750, 77.5950], zoom: 14 },
        'whitefield': { name: 'Whitefield', center: [12.9698, 77.7499], zoom: 14 },
        'koramangala': { name: 'Koramangala', center: [12.9352, 77.6245], zoom: 14 },
        'bellandur': { name: 'Bellandur', center: [12.9304, 77.6622], zoom: 14 },
        'iisc': { name: 'IISc Area', center: [13.0142, 77.5681], zoom: 14 },
    };

    function render() {
        const container = document.getElementById('page-geo-risk');
        const prediction = PredictionEngine.predictGeoRisk();

        const statusColor = prediction.contaminatedCount > 2 ? 'danger' : prediction.contaminatedCount > 0 ? 'warning' : 'safe';

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>📍 Geo-Based Risk Prediction</h2>
                    <p class="module-subtitle">Interactive map showing water source quality and contamination spread prediction across Bengaluru</p>
                </div>
                <div class="module-status-badge ${statusColor}">
                    <span>🗺️</span>
                    <span>${prediction.contaminatedCount} of ${prediction.totalSources} Sources At Risk</span>
                </div>
            </div>

            <div class="degrade-stat-row">
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${prediction.totalSources}</div>
                    <div class="degrade-stat-label">Total Sources Monitored</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-safe">${prediction.totalSources - prediction.contaminatedCount}</div>
                    <div class="degrade-stat-label">Safe Sources</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-danger">${prediction.contaminatedCount}</div>
                    <div class="degrade-stat-label">At-Risk Sources</div>
                </div>
            </div>

            <div class="card">
                <div class="card-header">
                    <h3>Water Risk Map — Bengaluru Region</h3>
                    <span class="card-badge badge-live">LIVE</span>
                </div>

                <div class="map-controls-bar" id="geo-map-controls">
                    <label>📍 Navigate to Area:</label>
                    <select id="geo-area-select">
                        ${Object.entries(BENGALURU_AREAS).map(([key, area]) =>
                            `<option value="${key}">${area.name}</option>`
                        ).join('')}
                    </select>
                    <button class="map-btn" id="geo-btn-risk-zones" title="Toggle risk zone overlays">🔴 Risk Zones</button>
                    <button class="map-btn" id="geo-btn-spread" title="Toggle spread lines">📡 Spread Lines</button>
                    <button class="map-btn" id="geo-btn-reset" title="Reset to full Bengaluru view">🔄 Reset View</button>
                    <span class="map-zoom-info" id="geo-zoom-info">Zoom: 11</span>
                </div>

                <div class="map-container" id="geo-risk-map" style="height:500px;"></div>
                <div class="map-legend">
                    <div class="legend-item"><span class="legend-dot" style="background:#10b981"></span>Safe (WQI ≥ 80)</div>
                    <div class="legend-item"><span class="legend-dot" style="background:#f59e0b"></span>Moderate (WQI 60-79)</div>
                    <div class="legend-item"><span class="legend-dot" style="background:#ef4444"></span>Unsafe (WQI < 60)</div>
                    <div class="legend-item"><span class="legend-dot" style="background:rgba(239,68,68,0.2); border: 2px dashed #ef4444; width:14px; height:14px;"></span>Spread Risk Zone</div>
                    <div class="legend-item"><span class="legend-dot" style="background:#00d4ff"></span>Scroll to zoom • Drag to pan</div>
                </div>
            </div>

            <div class="module-grid mt-16">
                <div class="card">
                    <div class="card-header">
                        <h3>Source Details</h3>
                    </div>
                    <div class="source-bars" style="max-height:400px; overflow-y:auto;">
                        ${prediction.sources.map(src => `
                            <div class="source-bar-item" style="cursor:pointer;" data-lat="${src.lat}" data-lng="${src.lng}" data-name="${src.name}" onclick="GeoRiskModule.flyToSource(${src.lat}, ${src.lng})">
                                <div class="source-bar-header">
                                    <span class="source-bar-name">📍 ${src.name}</span>
                                    <span class="source-bar-pct" style="color:${src.statusColor}">WQI: ${src.wqi}</span>
                                </div>
                                <div class="source-bar-track">
                                    <div class="source-bar-fill" style="width: ${src.wqi}%; background: ${src.wqi >= 80 ? 'var(--gradient-success)' : src.wqi >= 60 ? 'var(--gradient-warning)' : 'var(--gradient-danger)'}"></div>
                                </div>
                                <div style="display:flex; gap:8px; margin-top:4px; flex-wrap:wrap;">
                                    <span class="text-xs text-muted">pH: ${src.reading.pH.toFixed(2)}</span>
                                    <span class="text-xs text-muted">Turb: ${src.reading.turbidity.toFixed(2)} NTU</span>
                                    <span class="text-xs text-muted">TDS: ${Math.round(src.reading.tds)}</span>
                                    <span class="text-xs text-muted">Type: ${src.type}</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>

                <div class="card">
                    <div class="card-header">
                        <h3>Contamination Spread Prediction</h3>
                    </div>
                    ${prediction.spreadRisks.length > 0 ? `
                        <div class="anomaly-log">
                            ${prediction.spreadRisks.map(risk => `
                                <div class="anomaly-entry ${risk.riskLevel === 'high' ? 'critical' : risk.riskLevel === 'medium' ? 'warning' : 'info'}">
                                    <span class="anomaly-param" style="min-width:auto; color: ${risk.riskLevel === 'high' ? 'var(--accent-red)' : risk.riskLevel === 'medium' ? 'var(--accent-yellow)' : 'var(--accent-cyan)'}">
                                        ${risk.riskLevel === 'high' ? '🔴' : risk.riskLevel === 'medium' ? '🟡' : '🟢'}
                                    </span>
                                    <span class="anomaly-msg">
                                        <strong>${risk.from}</strong> may contaminate <strong>${risk.to}</strong> (${risk.distance} km away)
                                    </span>
                                    <span class="anomaly-deviation" style="background: rgba(239,68,68,0.15); color:var(--accent-red);">
                                        ${risk.probability}%
                                    </span>
                                </div>
                            `).join('')}
                        </div>
                    ` : `
                        <div style="text-align:center; padding:40px; color:var(--text-muted);">
                            <span style="font-size:2rem;">✅</span>
                            <p style="margin-top:8px;">No contamination spread risks detected. All sources are within safe parameters.</p>
                        </div>
                    `}

                    <div class="insight-cards mt-16">
                        <div class="insight-card">
                            <span class="insight-icon">📡</span>
                            <span class="insight-text">
                                <strong>Spread Model:</strong> Proximity-based contamination risk. Sources within 5 km of a contaminated source 
                                receive risk scores inversely proportional to distance. Factors include water connectivity and terrain.
                            </span>
                        </div>
                        <div class="insight-card">
                            <span class="insight-icon">🔮</span>
                            <span class="insight-text">
                                <strong>Prediction:</strong> ${prediction.contaminatedCount > 0 ? 
                                    `${prediction.contaminatedCount} source(s) showing poor quality. Nearby sources should be monitored for contamination propagation.` :
                                    'All sources are healthy. Low risk of cross-contamination.'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        `;

        renderMap(prediction);
        setupControls(prediction);
    }

    function renderMap(prediction) {
        const mapContainer = document.getElementById('geo-risk-map');
        if (!mapContainer) return;

        // Clean up existing map
        if (map) { map.remove(); map = null; }

        // Initialize map centered on Bengaluru
        map = L.map(mapContainer, {
            center: [12.9716, 77.5946],
            zoom: 11,
            minZoom: 9,
            maxZoom: 18,
            scrollWheelZoom: true,
            dragging: true,
            zoomControl: true,
            doubleClickZoom: true,
            touchZoom: true,
            boxZoom: true,
            keyboard: true,
            zoomAnimation: true,
            markerZoomAnimation: true,
        });

        // Dark-themed CartoDB tile layer
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            attribution: '© <a href="https://carto.com/">CartoDB</a> © <a href="https://www.openstreetmap.org/copyright">OSM</a>',
            maxZoom: 18,
            subdomains: 'abcd',
        }).addTo(map);

        // Create layer groups for toggling
        markersLayer = L.layerGroup().addTo(map);
        riskZonesLayer = L.layerGroup().addTo(map);
        spreadLinesLayer = L.layerGroup().addTo(map);

        const allLatLngs = [];

        // Add source markers
        prediction.sources.forEach(src => {
            const color = src.statusColor;
            const radius = 10 + (100 - src.wqi) / 10;
            allLatLngs.push([src.lat, src.lng]);

            // Risk zone circle for at-risk sources
            if (src.wqi < 60) {
                L.circle([src.lat, src.lng], {
                    radius: 2000,
                    fillColor: '#ef4444',
                    color: '#ef4444',
                    weight: 1,
                    opacity: 0.3,
                    fillOpacity: 0.08,
                    dashArray: '5, 5',
                }).addTo(riskZonesLayer);
            } else if (src.wqi < 80) {
                L.circle([src.lat, src.lng], {
                    radius: 1200,
                    fillColor: '#f59e0b',
                    color: '#f59e0b',
                    weight: 1,
                    opacity: 0.2,
                    fillOpacity: 0.05,
                    dashArray: '4, 4',
                }).addTo(riskZonesLayer);
            }

            // Source marker with pulsing effect for at-risk sources
            const marker = L.circleMarker([src.lat, src.lng], {
                radius: radius,
                fillColor: color,
                color: color,
                weight: 2,
                opacity: 0.9,
                fillOpacity: 0.5,
                className: src.wqi < 60 ? 'pulse-marker' : '',
            }).addTo(markersLayer);

            marker.bindPopup(`
                <div style="min-width:200px;">
                    <strong style="font-size:1rem;">${src.name}</strong><br>
                    <span style="font-size:0.72rem; color:rgba(255,255,255,0.5);">Type: ${src.type.charAt(0).toUpperCase() + src.type.slice(1)}</span><br>
                    <span style="color:${color}; font-weight:700; font-size:1.1rem;">WQI: ${src.wqi}</span> — ${src.statusLabel}<br>
                    <hr style="border-color:rgba(255,255,255,0.1); margin:6px 0;">
                    <small>pH: ${src.reading.pH.toFixed(2)} | Turbidity: ${src.reading.turbidity.toFixed(2)} NTU</small><br>
                    <small>TDS: ${Math.round(src.reading.tds)} mg/L | DO₂: ${src.reading.dissolvedOxygen.toFixed(2)} mg/L</small><br>
                    <small>Temp: ${src.reading.temperature.toFixed(1)}°C | Cl: ${src.reading.chlorine.toFixed(2)} mg/L</small>
                </div>
            `);

            // Tooltip on hover
            marker.bindTooltip(`${src.name} — WQI: ${src.wqi}`, {
                className: 'leaflet-tooltip-dark',
                direction: 'top',
                offset: [0, -radius],
            });
        });

        // Draw spread risk lines
        prediction.spreadRisks.forEach(risk => {
            const from = prediction.sources.find(s => s.name === risk.from);
            const to = prediction.sources.find(s => s.name === risk.to);
            if (from && to) {
                const line = L.polyline([[from.lat, from.lng], [to.lat, to.lng]], {
                    color: risk.riskLevel === 'high' ? '#ef4444' : risk.riskLevel === 'medium' ? '#f59e0b' : '#00d4ff',
                    weight: 2,
                    opacity: 0.5,
                    dashArray: '6, 6',
                }).addTo(spreadLinesLayer);

                line.bindPopup(`
                    <div style="min-width:160px;">
                        <strong>Spread Risk</strong><br>
                        <span>From: ${risk.from}</span><br>
                        <span>To: ${risk.to}</span><br>
                        <span>Distance: ${risk.distance} km</span><br>
                        <span style="color: ${risk.riskLevel === 'high' ? '#ef4444' : '#f59e0b'}; font-weight:700;">
                            Probability: ${risk.probability}%
                        </span>
                    </div>
                `);
            }
        });

        // Fit map to show all Bengaluru sources
        if (allLatLngs.length > 0) {
            map.fitBounds(allLatLngs, { padding: [40, 40], maxZoom: 13 });
        }

        // Update zoom info on zoom change
        map.on('zoomend', () => {
            const zoomInfo = document.getElementById('geo-zoom-info');
            if (zoomInfo) {
                zoomInfo.textContent = `Zoom: ${map.getZoom()}`;
            }
        });

        map.on('moveend', () => {
            const center = map.getCenter();
            const zoomInfo = document.getElementById('geo-zoom-info');
            if (zoomInfo) {
                zoomInfo.textContent = `Zoom: ${map.getZoom()} | ${center.lat.toFixed(4)}°N, ${center.lng.toFixed(4)}°E`;
            }
        });

        // Fix tile rendering on initial load
        setTimeout(() => map.invalidateSize(), 300);
        setTimeout(() => map.invalidateSize(), 800);
    }

    function setupControls(prediction) {
        // Area selector
        const areaSelect = document.getElementById('geo-area-select');
        if (areaSelect) {
            areaSelect.addEventListener('change', (e) => {
                const area = BENGALURU_AREAS[e.target.value];
                if (area && map) {
                    map.flyTo(area.center, area.zoom, { duration: 1.2 });
                }
            });
        }

        // Toggle risk zones
        const riskZonesBtn = document.getElementById('geo-btn-risk-zones');
        let riskZonesVisible = true;
        if (riskZonesBtn) {
            riskZonesBtn.classList.add('active');
            riskZonesBtn.addEventListener('click', () => {
                riskZonesVisible = !riskZonesVisible;
                if (riskZonesVisible) {
                    map.addLayer(riskZonesLayer);
                    riskZonesBtn.classList.add('active');
                } else {
                    map.removeLayer(riskZonesLayer);
                    riskZonesBtn.classList.remove('active');
                }
            });
        }

        // Toggle spread lines
        const spreadBtn = document.getElementById('geo-btn-spread');
        let spreadVisible = true;
        if (spreadBtn) {
            spreadBtn.classList.add('active');
            spreadBtn.addEventListener('click', () => {
                spreadVisible = !spreadVisible;
                if (spreadVisible) {
                    map.addLayer(spreadLinesLayer);
                    spreadBtn.classList.add('active');
                } else {
                    map.removeLayer(spreadLinesLayer);
                    spreadBtn.classList.remove('active');
                }
            });
        }

        // Reset view button
        const resetBtn = document.getElementById('geo-btn-reset');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                const areaSelect = document.getElementById('geo-area-select');
                if (areaSelect) areaSelect.value = 'all';
                map.flyTo([12.9716, 77.5946], 11, { duration: 1.2 });
            });
        }
    }

    // Public: fly to a specific source (called from source detail clicks)
    function flyToSource(lat, lng) {
        if (map) {
            map.flyTo([lat, lng], 15, { duration: 1.0 });
        }
    }

    function update() {
        if (document.getElementById('page-geo-risk').classList.contains('active')) {
            render();
        }
    }

    return { render, update, flyToSource };
})();
