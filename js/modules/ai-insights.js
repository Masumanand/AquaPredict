/* ===================================================================
   Module: AI Insights Panel
   Combines local heuristic analysis with backend ML XAI payload.
   When the backend is available, ML-derived insights (with confidence
   scores, feature importance, and anomaly type classification) are
   injected at the top of the insight stream.
   =================================================================== */

const AIInsightsModule = (() => {

    // ── Build ML & Gemini insight cards ───────────────────────────────────────

    function buildMLInsights(reading, timeStr) {
        if (!reading.mlPrediction) return [];
        const insights = [];
        const mlData = reading.mlPrediction;
        const geminiData = reading.geminiInsights;
        
        const { health, anomaly } = mlData;

        // ── Gemini Automation Card ──────────────────────────────────────────
        if (geminiData && geminiData.status === 'success' && geminiData.gemini_insights) {
            const gi = geminiData.gemini_insights;
            insights.push({
                type: 'info',
                icon: '✨',
                title: 'Gemini AI Summary',
                message: `<strong>Summary:</strong> ${gi.summary}<br><strong>Analysis:</strong> ${gi.analysis}<br><strong>Recommended Action:</strong> ${gi.action}`,
                time: timeStr,
                priority: 'high',
                category: 'Google Gemini AI',
                badge: 'Automated',
            });
        } else if (geminiData && geminiData.error) {
             insights.push({
                type: 'warning',
                icon: '⚠️',
                title: 'Gemini API Configuration Needed',
                message: geminiData.error,
                time: timeStr,
                priority: 'medium',
                category: 'Google Gemini AI',
                badge: 'System',
            });
        }

        // ── Health Risk card ─────────────────────────────────────────────────
        if (health && !health.error) {
            const conf = Math.round((health.confidence ?? 0) * 100);
            const pred = health.prediction ?? 'Unknown';
            const xai  = health.explainability ?? {};
            const cvAcc = health.cv_accuracy != null
                ? ` (CV accuracy: ${Math.round(health.cv_accuracy * 100)}%)`
                : '';

            const isRisky = ['poor', 'bad', 'unsafe', '2', '3', '4']
                .includes(pred.toLowerCase());

            insights.push({
                type:     isRisky ? 'danger' : pred.toLowerCase() === 'moderate' ? 'warning' : 'success',
                icon:     isRisky ? '🏥' : '✅',
                title:    `ML Health Risk: ${pred} — ${conf}% Confidence`,
                message:  `Random Forest classifier predicts <strong>${pred}</strong> water quality` +
                          `${cvAcc}. Primary driver: <strong>${xai.primary_factor ?? '—'}</strong> ` +
                          `(${xai.contribution ?? '—'} contribution). ${xai.reasoning ?? ''}`,
                time:     timeStr,
                priority: isRisky ? 'critical' : 'low',
                category: 'ML · Health',
                badge:    `v${health.model_version ?? '?'}`,
            });
        }

        // ── Anomaly card ─────────────────────────────────────────────────────
        if (anomaly && !anomaly.error) {
            const aType = anomaly.anomaly_type ?? 'normal';
            const aConf = Math.round((anomaly.type_confidence ?? 0) * 100);

            if (aType === 'contamination_spike') {
                insights.push({
                    type:     'danger',
                    icon:     '⚡',
                    title:    `Contamination Spike Detected — ${aConf}% Confidence`,
                    message:  `Isolation Forest flagged a <strong>sudden large delta</strong> across ` +
                              `key parameters in the last 2 ticks. This pattern is consistent with ` +
                              `an acute effluent dump or chemical intrusion. Immediate investigation required.`,
                    time:     timeStr,
                    priority: 'critical',
                    category: 'ML · Anomaly',
                    badge:    `v${anomaly.model_version ?? '?'}`,
                });
            } else if (aType === 'sensor_drift') {
                insights.push({
                    type:     'warning',
                    icon:     '📡',
                    title:    `Sensor Drift Detected — ${aConf}% Confidence`,
                    message:  `Monotonic parameter drift observed over the last 10 readings. ` +
                              `This is characteristic of <strong>sensor calibration drift</strong> ` +
                              `rather than real contamination. Schedule sensor recalibration.`,
                    time:     timeStr,
                    priority: 'medium',
                    category: 'ML · Anomaly',
                    badge:    `v${anomaly.model_version ?? '?'}`,
                });
            } else if (anomaly.detected) {
                insights.push({
                    type:     'warning',
                    icon:     '🔍',
                    title:    `Anomaly Detected (Unclassified)`,
                    message:  `Isolation Forest flagged an anomaly (score: ${anomaly.anomaly_score?.toFixed(3) ?? '—'}). ` +
                              `Insufficient history to classify as spike or drift. Continue monitoring.`,
                    time:     timeStr,
                    priority: 'medium',
                    category: 'ML · Anomaly',
                    badge:    `v${anomaly.model_version ?? '?'}`,
                });
            }
        }

        return insights;
    }

    // ── Local heuristic insights (always available) ───────────────────────────

    function buildLocalInsights(timeStr) {
        const readings  = DataEngine.currentReadings;
        const primarySrc = DataEngine.SOURCES[0];
        const reading   = readings[primarySrc.id];
        const wqi       = DataEngine.computeWQI(reading);
        const anomalies = PredictionEngine.detectAnomalies(primarySrc.id);
        const healthRisk = PredictionEngine.predictHealthRisk(reading);
        const strPred   = PredictionEngine.predictShortTermRisk(primarySrc.id);
        const degradation = PredictionEngine.predictSourceDegradation(DataEngine.SOURCES[0].id);
        const weather   = DataEngine.weatherData;
        const usagePred = PredictionEngine.predictUsageStress(DataEngine.usageData);

        const insights = [];

        // 1. WQI status
        if (wqi >= 80) {
            insights.push({ type: 'success', icon: '✅', title: 'Water Quality Stable',
                message: `WQI: ${wqi}/100. All primary parameters within WHO safe limits.`,
                time: timeStr, priority: 'low', category: 'Status' });
        } else if (wqi >= 60) {
            insights.push({ type: 'warning', icon: '⚡', title: 'Moderate Water Quality',
                message: `WQI dropped to ${wqi}/100. Some parameters approaching threshold limits.`,
                time: timeStr, priority: 'medium', category: 'Status' });
        } else {
            insights.push({ type: 'danger', icon: '🚨', title: 'Water Quality Critical',
                message: `CRITICAL: WQI at ${wqi}/100. Not safe for consumption. Immediate action required.`,
                time: timeStr, priority: 'critical', category: 'Status' });
        }

        // 2. pH fluctuation
        const recent = DataEngine.getRecentData(primarySrc.id, 1);
        if (recent.length > 2) {
            const phStd = PredictionEngine.stddev(recent.map(r => r.pH));
            if (phStd > 0.3) {
                insights.push({ type: 'warning', icon: '📊', title: 'High pH Fluctuation',
                    message: `pH σ=${phStd.toFixed(3)} — variation ±${(phStd*2).toFixed(2)} in last 30 min. May indicate intermittent contamination.`,
                    time: timeStr, priority: 'medium', category: 'Analysis' });
            }
        }

        // 3. Heuristic anomaly count
        if (anomalies.criticalCount > 0) {
            insights.push({ type: 'danger', icon: '🔴', title: `${anomalies.criticalCount} Critical Anomalies`,
                message: `Z-score > 3.0 detected. Most recent: ${anomalies.anomalies[0]?.message ?? 'Unknown'}. Investigate immediately.`,
                time: timeStr, priority: 'critical', category: 'Anomaly' });
        } else if (anomalies.count > 10) {
            insights.push({ type: 'warning', icon: '⚠️', title: `Elevated Anomaly Count: ${anomalies.count}`,
                message: `${anomalies.count} anomalies in 48h. Frequency suggests systematic variation — review sensor calibration.`,
                time: timeStr, priority: 'medium', category: 'Anomaly' });
        }

        // 4. Maintenance
        if (reading.turbidity > 8 || reading.dissolvedOxygen < 5) {
            insights.push({ type: 'warning', icon: '🔧', title: 'Maintenance Recommended',
                message: `${reading.turbidity > 8 ? 'Turbidity ' + reading.turbidity + ' NTU — filter check needed. ' : ''}${reading.dissolvedOxygen < 5 ? 'DO ' + reading.dissolvedOxygen + ' mg/L — aeration system check.' : ''}`,
                time: timeStr, priority: 'medium', category: 'Maintenance' });
        }

        // 5. Health risk (heuristic)
        if (healthRisk.overallScore > 40) {
            insights.push({ type: 'danger', icon: '🏥', title: 'Health Risk Alert',
                message: `Heuristic model: ${healthRisk.overall.toUpperCase()} risk (${healthRisk.overallScore}%). Concerns: ${healthRisk.risks.filter(r => r.risk > 30).map(r => r.name).join(', ') || 'Multiple parameters'}.`,
                time: timeStr, priority: 'high', category: 'Health' });
        }

        // 6. Short-term prediction
        if (strPred.risk24h !== 'low') {
            insights.push({ type: strPred.risk24h === 'high' ? 'danger' : 'warning', icon: '🔮',
                title: 'Predictive Warning: Next 24h',
                message: `Trend analysis: ${strPred.riskLabel}. ${strPred.details.filter(d => d.riskScore > 30).map(d => d.label + ' trending ' + d.trend).join('. ')}.`,
                time: timeStr, priority: strPred.risk24h === 'high' ? 'critical' : 'medium', category: 'Prediction' });
        }

        // 7. Degradation
        if (degradation.degrading) {
            insights.push({ type: 'warning', icon: '📉', title: 'Long-term Degradation',
                message: `Vrishabhavathi River declining at ${Math.abs(degradation.rate).toFixed(1)} pts/month.${degradation.projectedUnusable ? ' Unusable in ' + degradation.projectedUnusable + ' days.' : ''}`,
                time: timeStr, priority: 'high', category: 'Sustainability' });
        }

        // 8. Weather
        if (weather.current?.rainfall > 10) {
            insights.push({ type: 'info', icon: '🌧️', title: 'Weather Risk Advisory',
                message: `Rainfall ${weather.current.rainfall}mm. Post-rain contamination peaks 24–48h after heavy rainfall. Increase turbidity monitoring.`,
                time: timeStr, priority: 'medium', category: 'Weather' });
        }

        // 9. Usage stress
        if (usagePred.scarcityRisk !== 'low') {
            insights.push({ type: 'warning', icon: '💧', title: 'Water Stress Advisory',
                message: `Supply-demand ratio ${usagePred.supplyDemandRatio}%.${usagePred.daysToStress ? ' Stress in ' + usagePred.daysToStress + ' days.' : ''} Conservation measures advised.`,
                time: timeStr, priority: 'medium', category: 'Sustainability' });
        }

        // 10. Digital Twin status
        insights.push({ type: 'info', icon: '🤖', title: 'Digital Twin: Active',
            message: `${DataEngine.SOURCES.length} virtual sensors active. ${DataEngine.historicalData.length.toLocaleString()} data points across 90 days. Simulation engine running with spike + drift injection.`,
            time: timeStr, priority: 'low', category: 'System' });

        return insights;
    }

    // ── Render ────────────────────────────────────────────────────────────────

    async function render() {
        const container = document.getElementById('page-ai-insights');
        const primarySrc = DataEngine.SOURCES[0];
        const reading = DataEngine.currentReadings[primarySrc.id];
        const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

        // Show loading state while fetching ML data
        const loadingBadge = `<div class="module-status-badge safe"><span>🤖</span><span>Fetching ML insights…</span></div>`;
        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🧠 AI-Powered Insights Panel</h2>
                    <p class="module-subtitle">Real-time decision intelligence — ML predictions with XAI explainability + heuristic analysis</p>
                </div>
                ${loadingBadge}
            </div>
            <div class="insight-stream mt-16"><div class="ai-insight-card ai-info"><div class="ai-insight-body">Loading ML insights from backend…</div></div></div>
        `;

        // Fetch ML insights (non-blocking, falls back gracefully)
        const mlInsights = buildMLInsights(reading, timeStr);
        const localInsights = buildLocalInsights(timeStr);

        // ML insights go first (higher signal)
        const allInsights = [...mlInsights, ...localInsights];

        const criticals = allInsights.filter(i => i.priority === 'critical').length;
        const highs     = allInsights.filter(i => i.priority === 'high').length;
        const mlBadge   = reading.mlPrediction
            ? `<span class="card-badge badge-live" style="margin-left:8px">ML ACTIVE</span>`
            : `<span class="card-badge" style="margin-left:8px;opacity:.5">ML OFFLINE</span>`;

        container.innerHTML = `
            <div class="module-header">
                <div class="module-title-section">
                    <h2>🧠 AI-Powered Insights Panel ${mlBadge}</h2>
                    <p class="module-subtitle">ML predictions (Isolation Forest + Random Forest) with XAI feature importance + heuristic analysis</p>
                </div>
                <div class="module-status-badge ${criticals > 0 ? 'danger' : highs > 0 ? 'warning' : 'safe'}">
                    <span>🤖</span>
                    <span>${allInsights.length} Active Insights</span>
                </div>
            </div>

            <div class="degrade-stat-row" style="grid-template-columns: repeat(4, 1fr);">
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-danger">${criticals}</div>
                    <div class="degrade-stat-label">Critical</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-warning">${highs}</div>
                    <div class="degrade-stat-label">High Priority</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-info">${allInsights.filter(i => i.priority === 'medium').length}</div>
                    <div class="degrade-stat-label">Medium</div>
                </div>
                <div class="degrade-stat">
                    <div class="degrade-stat-value text-safe">${allInsights.filter(i => i.priority === 'low').length}</div>
                    <div class="degrade-stat-label">Informational</div>
                </div>
            </div>

            <div class="insight-stream mt-16">
                ${allInsights.map((insight, idx) => `
                    <div class="ai-insight-card ai-${insight.type}" style="animation-delay:${idx * 0.06}s">
                        <div class="ai-insight-header">
                            <div class="ai-insight-left">
                                <span class="ai-insight-icon">${insight.icon}</span>
                                <div>
                                    <div class="ai-insight-title">${insight.title}</div>
                                    <div class="ai-insight-meta">
                                        <span class="ai-cat">${insight.category}</span>
                                        <span class="ai-time">🕐 ${insight.time}</span>
                                        <span class="ai-priority ai-pri-${insight.priority}">${insight.priority.toUpperCase()}</span>
                                        ${insight.badge ? `<span class="card-badge" style="font-size:10px;padding:1px 5px">${insight.badge}</span>` : ''}
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="ai-insight-body">${insight.message}</div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    function update() {
        if (document.getElementById('page-ai-insights')?.classList.contains('active')) {
            render();
        }
    }

    return { render, update };
})();
