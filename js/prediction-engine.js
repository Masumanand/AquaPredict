const PredictionEngine = (() => {
    // Internal cache for ML predictions to avoid blocking UI with async
    let predictionCache = {
        'src-1': {}, 'src-2': {}, 'src-3': {}, 'src-4': {}, 'src-5': {}, 'src-6': {}
    };

    // ───── API Helpers ─────
    async function fetchPrediction(endpoint, reading) {
        try {
            const res = await fetch(`/api/predict/${endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ph: reading.pH,
                    turbidity: reading.turbidity,
                    tds: reading.tds,
                    do2: reading.dissolvedOxygen || reading.do2,
                    temp: reading.temperature || reading.temp,
                    chlorine: reading.chlorine,
                    conductivity: reading.conductivity || 0,
                    hardness: reading.hardness || 0,
                    rainfall: reading.rainfall || 0,
                    humidity: reading.humidity || 0,
                    source_id: reading.sourceId
                })
            });
            if (res.ok) return await res.json();
        } catch (e) {
            console.error(`Prediction Error [${endpoint}]:`, e);
        }
        return null;
    }

    // ───── Core Update Logic ─────
    async function updatePredictions(sourceId, reading) {
        const endpoints = [
            'health', 'short-term', 'community', 'geo', 
            'usage', 'degradation', 'forecast', 'disease', 'anomaly'
        ];
        
        try {
            const results = await Promise.all(endpoints.map(ep => fetchPrediction(ep, reading)));
            
            predictionCache[sourceId] = {
                health: results[0],
                shortTerm: results[1],
                community: results[2],
                geo: results[3],
                usage: results[4],
                degradation: results[5],
                forecast: results[6],
                disease: results[7],
                anomaly: results[8]
            };
        } catch (err) {
            console.error("Critical update error:", err);
        }
        
        return predictionCache[sourceId];
    }

    // ───── Public Interface (Mostly Sync for UI Compatibility) ─────

    function predictShortTermRisk(sourceId) {
        const cached = predictionCache[sourceId]?.shortTerm;
        const val = cached?.value || 15;
        const xai = cached?.explainability || {};

        // Build real parameter details from last 24h historical data
        const recent24h = DataEngine.getRecentData(sourceId, 24);
        const PARAMS = [
            { label: 'pH Stability',      key: 'pH',             safeMin: 6.5, safeMax: 8.5 },
            { label: 'Turbidity Trend',   key: 'turbidity',      safeMin: 0,   safeMax: 5   },
            { label: 'Dissolved Oxygen',  key: 'dissolvedOxygen',safeMin: 6,   safeMax: 14  },
            { label: 'TDS Level',         key: 'tds',            safeMin: 0,   safeMax: 500 },
            { label: 'Chlorine Level',    key: 'chlorine',       safeMin: 0.2, safeMax: 4.0 },
        ];

        const details = PARAMS.map(p => {
            const vals = recent24h.map(r => r[p.key]).filter(v => v != null && !isNaN(v));
            const m = vals.length ? mean(vals) : 0;
            const s = vals.length > 1 ? stddev(vals) : 0.01;
            const last = vals.length ? vals[vals.length - 1] : m;
            const reg = vals.length >= 2 ? linearRegression(vals) : { slope: 0 };
            const projected = Math.round((last + reg.slope * 6) * 100) / 100; // 6h ahead
            const z = s > 0 ? Math.abs((last - m) / s) : 0;
            const outOfRange = last < p.safeMin || last > p.safeMax;
            const riskScore = Math.min(100, Math.round(z * 20 + (outOfRange ? 30 : 0)));
            const trend = reg.slope > 0.001 ? 'rising' : reg.slope < -0.001 ? 'falling' : 'stable';
            return {
                label: p.label,
                current: String(Math.round(last * 100) / 100),
                projected24h: String(projected),
                trend,
                riskScore,
                zScore: Math.round(z * 100) / 100,
            };
        });

        return {
            overallRisk: Math.round(val),
            riskLabel: val > 60 ? 'High Risk' : val > 35 ? 'Moderate Risk' : 'Low Risk',
            risk24h: val > 70 ? 'high' : val > 40 ? 'medium' : 'low',
            risk48h: (val * 1.1) > 70 ? 'high' : (val * 1.1) > 40 ? 'medium' : 'low',
            risk72h: (val * 1.2) > 70 ? 'high' : (val * 1.2) > 40 ? 'medium' : 'low',
            details,
        };
    }

    function predictHealthRisk(reading) {
        const sourceId = reading.sourceId || 'src-1';
        const cachedHealth = predictionCache[sourceId]?.health;
        const cachedDisease = predictionCache[sourceId]?.disease;
        
        const score = cachedHealth?.confidence ? Math.round(cachedHealth.confidence * 100) : 15;
        const pred = cachedHealth?.prediction?.toLowerCase() || 'safe';
        
        return {
            overall: (pred.includes('critical') || pred.includes('high')) ? 'high' : (pred.includes('moderate')) ? 'medium' : 'low',
            overallScore: score,
            risks: [
                { name: 'Gastrointestinal', risk: cachedDisease?.disease_stomach ? 85 : 12, level: cachedDisease?.disease_stomach ? 'high' : 'low', icon: '🤢', description: 'Stomach infections, diarrhea, nausea', cause: 'Bacterial pathogens' },
                { name: 'Dermatological', risk: cachedDisease?.disease_skin ? 70 : 8, level: cachedDisease?.disease_skin ? 'high' : 'low', icon: '🧼', description: 'Skin irritation, rashes, itching', cause: 'High chlorine/acidity' },
                { name: 'Organ Impact', risk: cachedDisease?.disease_organ ? 60 : 5, level: cachedDisease?.disease_organ ? 'high' : 'low', icon: '🫀', description: 'Long-term kidney/liver damage', cause: 'Heavy metals (Lead/Arsenic)' }
            ]
        };
    }

    function predictSourceDegradation(sourceId) {
        const cached = predictionCache[sourceId]?.degradation;
        const val = cached?.value || 0.02;

        // Build 90-day WQI history from historical data
        const history = DataEngine.getRecentData(sourceId, 90 * 24);
        const wqiHistory = history.map((r, i) => ({ x: i, y: DataEngine.computeWQI(r) }));

        // Compute per-parameter trends using linear regression
        const paramKeys = ['pH', 'turbidity', 'tds', 'dissolvedOxygen', 'temperature', 'chlorine'];
        const paramTrends = {};
        paramKeys.forEach(param => {
            const vals = history.map(r => r[param]).filter(v => v != null && !isNaN(v));
            if (vals.length < 2) {
                paramTrends[param] = { trend: 0, direction: 'stable', r2: 0, daysToUnsafe: null };
                return;
            }
            const reg = linearRegression(vals.map((y, x) => ({ x, y })));
            const monthlyChange = reg.slope * 30 * 24; // hourly data → monthly
            const range = DataEngine.SAFE_RANGES[param];
            let direction = 'stable';
            if (param === 'dissolvedOxygen') {
                direction = monthlyChange < -0.1 ? 'worsening' : monthlyChange > 0.1 ? 'improving' : 'stable';
            } else {
                direction = monthlyChange > 0.05 ? 'worsening' : monthlyChange < -0.05 ? 'improving' : 'stable';
            }
            let daysToUnsafe = null;
            if (range && direction === 'worsening') {
                const lastVal = vals[vals.length - 1];
                const limit = (param === 'dissolvedOxygen') ? range.min : range.max;
                const dailyChange = reg.slope * 24;
                if (Math.abs(dailyChange) > 0.0001) {
                    const days = Math.abs((limit - lastVal) / dailyChange);
                    if (days > 0 && days < 365) daysToUnsafe = Math.round(days);
                }
            }
            paramTrends[param] = { trend: monthlyChange, direction, r2: reg.r2 || 0, daysToUnsafe };
        });

        const monthlyRate = val * 30;
        const projectedUnusable = val > 0.05 ? Math.round(40 / val) : null;

        return {
            degrading: val > 0.05,
            rate: monthlyRate.toFixed(2),
            yearsToCritical: val > 0 ? Math.round(5 / val) : 50,
            projectedUnusable,
            projectedUnusableWeeks: projectedUnusable ? Math.round(projectedUnusable / 7) : null,
            confidence: 0.92,
            factors: cached?.explainability?.all_factors?.map(f => f.feature) || ['pH', 'Turbidity'],
            wqiHistory,
            paramTrends,
        };
    }

    function detectPollutionSource(reading, weather) {
        const sourceId = reading?.sourceId || 'src-1';
        const cached = predictionCache[sourceId]?.health;

        // Rule-based multi-parameter scoring
        const pH = reading?.pH || 7.0;
        const turbidity = reading?.turbidity || 0;
        const tds = reading?.tds || 0;
        const do2 = reading?.dissolvedOxygen || 8;
        const conductivity = reading?.conductivity || 0;
        const hardness = reading?.hardness || 0;
        const rainfall = weather?.rainfall || 0;
        const chlorine = reading?.chlorine || 0;

        let industrial = 0, sewage = 0, agricultural = 0, natural = 20;

        // Industrial: high TDS, extreme pH, high conductivity
        if (tds > 600) industrial += 30;
        else if (tds > 400) industrial += 15;
        if (pH < 5.5 || pH > 9.5) industrial += 25;
        else if (pH < 6.0 || pH > 9.0) industrial += 10;
        if (conductivity > 1200) industrial += 20;
        else if (conductivity > 800) industrial += 10;

        // Sewage: low DO, high turbidity, low chlorine
        if (do2 < 4) sewage += 35;
        else if (do2 < 6) sewage += 20;
        if (turbidity > 10) sewage += 20;
        else if (turbidity > 5) sewage += 10;
        if (chlorine < 0.1) sewage += 15;

        // Agricultural: high turbidity after rain, high hardness
        if (rainfall > 10 && turbidity > 5) agricultural += 30;
        else if (rainfall > 5) agricultural += 15;
        if (hardness > 280) agricultural += 20;
        else if (hardness > 200) agricultural += 10;

        // Natural variation baseline
        if (pH >= 6.5 && pH <= 8.5 && turbidity < 5 && tds < 400) natural += 20;

        const total = industrial + sewage + agricultural + natural || 1;
        const norm = v => Math.round((v / total) * 100);

        const sources = [
            { name: 'Industrial Waste', probability: norm(industrial), color: '#ef4444', icon: '🏭',
              indicators: [tds > 500 ? 'High TDS' : null, conductivity > 800 ? 'High Conductivity' : null, (pH < 6 || pH > 9) ? 'Extreme pH' : null].filter(Boolean) },
            { name: 'Sewage Leakage', probability: norm(sewage), color: '#f97316', icon: '🚰',
              indicators: [do2 < 6 ? 'Low DO₂' : null, turbidity > 5 ? 'High Turbidity' : null, chlorine < 0.2 ? 'Low Chlorine' : null].filter(Boolean) },
            { name: 'Agricultural Runoff', probability: norm(agricultural), color: '#f59e0b', icon: '🌾',
              indicators: [rainfall > 5 ? `Rainfall ${rainfall}mm` : null, hardness > 200 ? 'High Hardness' : null].filter(Boolean) },
            { name: 'Natural Variation', probability: norm(natural), color: '#10b981', icon: '🌿',
              indicators: ['Baseline variation'] },
        ].sort((a, b) => b.probability - a.probability);

        const primary = sources[0];
        return {
            primary: primary.name,
            primaryIcon: primary.icon,
            confidence: primary.probability,
            sources,
            sourceType: cached?.prediction || primary.name,
            probability: primary.probability,
            location: 'Upstream Industrial Zone',
            impactRadius: 5.2,
            pollutants: primary.name === 'Industrial Waste' ? ['Heavy Metals', 'Nitrates'] :
                        primary.name === 'Sewage Leakage' ? ['Pathogens', 'BOD'] :
                        primary.name === 'Agricultural Runoff' ? ['Pesticides', 'Phosphates'] : ['Organic Matter'],
        };
    }

    function predictCommunityHealth(reports, sourceId) {
        const cached = predictionCache[sourceId]?.community;
        const val = cached?.value || 0;

        // Compute per-area clusters from real community reports
        const areaMap = {};
        const now = Date.now();
        const cutoff48h = now - 48 * 3600000;

        (reports || []).forEach(r => {
            if (!areaMap[r.area]) {
                areaMap[r.area] = {
                    area: r.area,
                    lat: r.lat,
                    lng: r.lng,
                    totalComplaints: 0,
                    illnessReports: 0,
                    recentComplaints: 0,
                    outbreakScore: 0,
                    outbreakRisk: 'low',
                };
            }
            const c = areaMap[r.area];
            c.totalComplaints++;
            if (r.type === 'illness') c.illnessReports++;
            if (r.timestamp >= cutoff48h) c.recentComplaints++;
        });

        // Score each cluster
        Object.values(areaMap).forEach(c => {
            c.outbreakScore = Math.min(100, Math.round(
                c.illnessReports * 15 + c.recentComplaints * 10 + c.totalComplaints * 3
            ));
            c.outbreakRisk = c.outbreakScore >= 60 ? 'high' : c.outbreakScore >= 30 ? 'medium' : 'low';
        });

        const clusters = Object.values(areaMap).sort((a, b) => b.outbreakScore - a.outbreakScore);
        const hotspot = clusters[0] || null;

        // Average WQI across all sources
        const avgWQI = DataEngine.SOURCES.reduce((sum, src) => {
            const r = DataEngine.currentReadings[src.id];
            return sum + (r ? DataEngine.computeWQI(r) : 70);
        }, 0) / DataEngine.SOURCES.length;

        return {
            outbreakRisk: val > 60 ? 'high' : val > 30 ? 'medium' : 'low',
            riskScore: Math.round(val),
            projectedCases: Math.round(val * 1.5),
            vulnerableAreas: clusters.filter(c => c.outbreakRisk !== 'low').map(c => c.area),
            clusters,
            hotspot,
            correlationWQI: avgWQI,
        };
    }

    function predictUsageStress(usageData) {
        const sourceId = 'src-1';
        const cached = predictionCache[sourceId]?.usage;
        const val = cached?.value || 0;

        const daily = usageData?.daily || [];
        const avgConsumption = daily.length
            ? Math.round(daily.reduce((s, d) => s + d.consumption, 0) / daily.length)
            : 950;
        const avgSupply = daily.length
            ? Math.round(daily.reduce((s, d) => s + d.supply, 0) / daily.length)
            : 1100;
        const supplyDemandRatio = avgSupply > 0 ? Math.round((avgConsumption / avgSupply) * 100) : 80;

        // Trend: compare first half vs second half
        let consumptionTrend = 'stable';
        if (daily.length >= 10) {
            const half = Math.floor(daily.length / 2);
            const firstHalf = daily.slice(0, half).reduce((s, d) => s + d.consumption, 0) / half;
            const secondHalf = daily.slice(half).reduce((s, d) => s + d.consumption, 0) / (daily.length - half);
            if (secondHalf > firstHalf * 1.05) consumptionTrend = 'increasing';
            else if (secondHalf < firstHalf * 0.95) consumptionTrend = 'decreasing';
        }

        const overuseDays = daily.filter(d => d.consumption > d.capacity).length;
        const scarcityScore = Math.round(val) || Math.min(100, Math.round(supplyDemandRatio * 0.9));

        return {
            scarcityRisk: val > 70 ? 'high' : val > 40 ? 'medium' : 'low',
            stressIndex: scarcityScore,
            scarcityScore,
            supplyDemandRatio,
            avgConsumption,
            avgSupply,
            currentLevel: usageData?.currentLevel || 60,
            reservoirLevel: usageData?.reservoirLevel || 65,
            groundwaterLevel: usageData?.groundwaterLevel || 45,
            daysToStress: val > 50 ? 12 : null,
            consumptionTrend,
            overuseDetected: overuseDays > 0,
            overuseDays,
            recommendation: val > 50 ? 'Implement ration' : 'Normal supply',
        };
    }

    function predictParameters(sourceId, days = 7) {
        const cached = predictionCache[sourceId]?.forecast;
        // Use last 72h of real historical data to build regression-based forecast
        const recent72h = DataEngine.getRecentData(sourceId, 72);

        const PARAM_CONFIG = {
            pH:              { label: 'pH Level',       unit: '',      safeMin: 6.5,  safeMax: 8.5,  key: 'pH' },
            turbidity:       { label: 'Turbidity',      unit: 'NTU',   safeMin: 0,    safeMax: 5,    key: 'turbidity' },
            tds:             { label: 'TDS',            unit: 'mg/L',  safeMin: 0,    safeMax: 500,  key: 'tds' },
            dissolvedOxygen: { label: 'Dissolved O₂',  unit: 'mg/L',  safeMin: 6,    safeMax: 14,   key: 'dissolvedOxygen' },
            temperature:     { label: 'Temperature',   unit: '°C',    safeMin: 10,   safeMax: 30,   key: 'temperature' },
        };

        const result = {};
        const now = Date.now();

        Object.entries(PARAM_CONFIG).forEach(([param, cfg]) => {
            const vals = recent72h.map(r => r[cfg.key]).filter(v => v != null && !isNaN(v));
            const m = vals.length ? mean(vals) : 7.0;
            const s = vals.length > 1 ? stddev(vals) : 0.1;
            const reg = vals.length >= 2 ? linearRegression(vals) : { slope: 0, intercept: m };

            // ML-based next-step from cached forecast
            const mlNext = cached ? (cached[param === 'dissolvedOxygen' ? 'do2' : param] || null) : null;

            // Build 7-day hourly forecast (one point per 6h = 28 points)
            const forecastPoints = [];
            const steps = days * 4; // every 6 hours
            for (let i = 1; i <= steps; i++) {
                const predicted = mlNext != null && i === 1
                    ? mlNext
                    : reg.intercept + reg.slope * (vals.length + i);
                const ci = 1.96 * s * Math.sqrt(1 + 1 / Math.max(vals.length, 1));
                forecastPoints.push({
                    timestamp: now + i * 6 * 3600000,
                    predicted: Math.round(predicted * 100) / 100,
                    upper: Math.round((predicted + ci) * 100) / 100,
                    lower: Math.round((predicted - ci) * 100) / 100,
                });
            }

            const lastVal = vals.length ? vals[vals.length - 1] : m;
            const trend = reg.slope > 0.001 ? 'rising' : reg.slope < -0.001 ? 'falling' : 'stable';

            result[param] = {
                label: cfg.label,
                unit: cfg.unit,
                safeMin: cfg.safeMin,
                safeMax: cfg.safeMax,
                current: Math.round(lastVal * 100) / 100,
                mean: Math.round(m * 100) / 100,
                stddev: Math.round(s * 1000) / 1000,
                trend,
                forecast: forecastPoints,
            };
        });

        return result;
    }

    function detectAnomalies(sourceId) {
        const cached = predictionCache[sourceId]?.anomaly;
        const detected = cached?.detected || false;
        return {
            count: detected ? 1 : 0,
            criticalCount: (detected && cached.confidence > 0.8) ? 1 : 0,
            hasActiveAnomalies: detected,
            anomalies: detected ? [{
                id: 'anom-' + Date.now(),
                timestamp: Date.now(),
                severity: cached.confidence > 0.8 ? 'critical' : 'warning',
                type: cached.confidence > 0.8 ? 'Contamination Spike' : 'Sensor Drift',
                label: cached.explainability?.primary_factor || 'Parameter',
                message: `ML detected anomalous behavior in ${cached.explainability?.primary_factor || 'sensors'}.`,
                zScore: (cached.confidence * 4).toFixed(2),
                sourceId: sourceId
            }] : []
        };
    }

    function predictGeoRisk() {
        const sources = DataEngine.SOURCES.map(src => {
            const reading = DataEngine.currentReadings[src.id] || {};
            const wqi = DataEngine.computeWQI(reading);
            const status = DataEngine.getOverallStatus(wqi);
            return {
                ...src,
                reading,
                wqi,
                statusLabel: status.label,
                statusColor: status.color
            };
        });

        const contaminatedCount = sources.filter(s => s.wqi < 60).length;
        const spreadRisks = [];
        
        sources.filter(s => s.wqi < 60).forEach(src => {
            sources.filter(s => s.wqi >= 60).forEach(target => {
                const dist = Math.sqrt(Math.pow(src.lat - target.lat, 2) + Math.pow(src.lng - target.lng, 2)) * 111;
                if (dist < 5) {
                    spreadRisks.push({
                        from: src.name,
                        to: target.name,
                        distance: dist.toFixed(1),
                        probability: Math.round(80 - dist * 10),
                        riskLevel: dist < 2 ? 'high' : 'medium'
                    });
                }
            });
        });

        return {
            sources,
            totalSources: sources.length,
            contaminatedCount,
            spreadRisks,
            hotspots: sources.filter(s => s.wqi < 70).map(s => ({
                lat: s.lat, lng: s.lng, risk: 100 - s.wqi, radius: 1.5, name: s.name
            }))
        };
    }

    function predictWeatherImpact(weatherData, sourceId) {
        const forecast = weatherData.forecast || [];
        const predictions = forecast.map(day => {
            const risk = day.rainfall > 20 ? 85 : day.rainfall > 5 ? 45 : 10;
            return {
                date: day.date,
                condition: day.condition,
                temperature: day.temperature,
                rainfall: day.rainfall,
                riskIncrease: risk,
                riskLevel: risk > 70 ? 'high' : risk > 30 ? 'medium' : 'low',
                factors: day.rainfall > 10 ? ['Surface runoff', 'Sewage overflow'] : [],
                contaminationPrediction: day.rainfall > 10 ? 'High risk of turbidity spike' : 'Stable quality'
            };
        });

        return {
            overallOutlook: weatherData.current?.rainfall > 10 ? 'concerning' : 'stable',
            riskScore: weatherData.current?.rainfall > 10 ? 65 : 15,
            highRiskDays: predictions.filter(p => p.riskLevel === 'high').length,
            predictions: predictions,
            impacts: [
                { parameter: 'Turbidity', change: '+25%', impact: 'high' }
            ]
        };
    }

    // Helper functions for modules that might use them
    function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }
    function stddev(arr) {
        const m = mean(arr);
        return Math.sqrt(mean(arr.map(x => Math.pow(x - m, 2))));
    }

    /**
     * Moving average over an array of numbers with window size k.
     */
    function movingAverage(arr, k = 6) {
        if (!arr || arr.length === 0) return [];
        const result = [];
        for (let i = 0; i < arr.length; i++) {
            const start = Math.max(0, i - k + 1);
            const window = arr.slice(start, i + 1);
            result.push(window.reduce((a, b) => a + b, 0) / window.length);
        }
        return result;
    }
    function linearRegression(data) {
        // Accept plain number array or {x,y} array
        const pts = Array.isArray(data) && typeof data[0] === 'number'
            ? data.map((y, x) => ({ x, y }))
            : data;
        const n = pts.length;
        if (n < 2) return { slope: 0, intercept: pts[0]?.y || 0, r2: 0 };
        const sumX  = pts.reduce((s, p) => s + p.x, 0);
        const sumY  = pts.reduce((s, p) => s + p.y, 0);
        const sumXY = pts.reduce((s, p) => s + p.x * p.y, 0);
        const sumX2 = pts.reduce((s, p) => s + p.x * p.x, 0);
        const denom = n * sumX2 - sumX * sumX;
        if (denom === 0) return { slope: 0, intercept: sumY / n, r2: 0 };
        const slope = (n * sumXY - sumX * sumY) / denom;
        const intercept = (sumY - slope * sumX) / n;
        // R²
        const yMean = sumY / n;
        const ssTot = pts.reduce((s, p) => s + Math.pow(p.y - yMean, 2), 0);
        const ssRes = pts.reduce((s, p) => s + Math.pow(p.y - (slope * p.x + intercept), 2), 0);
        const r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;
        return { slope, intercept, r2 };
    }

    return {
        updatePredictions,
        predictShortTermRisk,
        predictHealthRisk,
        predictSourceDegradation,
        detectPollutionSource,
        predictWeatherImpact,
        predictCommunityHealth,
        predictUsageStress,
        predictParameters,
        detectAnomalies,
        predictGeoRisk,
        linearRegression,
        movingAverage,
        mean,
        stddev
    };
})();
