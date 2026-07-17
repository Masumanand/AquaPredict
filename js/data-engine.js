/* ===================================================================
   AquaPredict — Data Engine
   Generates realistic sensor data, historical trends, weather & community data
   =================================================================== */

const DataEngine = (() => {
    // Water sources with unique characteristics
    const SOURCES = [
        { id: 'src-1', name: 'Vrishabhavathi River', lat: 12.9430, lng: 77.5020, type: 'river', baseQuality: 58 },
        { id: 'src-2', name: 'TK Halli Treatment Plant', lat: 12.3780, lng: 77.2840, type: 'treatment', baseQuality: 95 },
        { id: 'src-3', name: 'Whitefield Groundwater', lat: 12.9698, lng: 77.7499, type: 'well', baseQuality: 91 },
        { id: 'src-4', name: 'Bellandur Lake', lat: 12.9304, lng: 77.6622, type: 'lake', baseQuality: 58 },
        { id: 'src-5', name: 'Cauvery Distribution Hub', lat: 12.9516, lng: 77.5946, type: 'canal', baseQuality: 70 },
        { id: 'src-6', name: 'IISc Rainwater Site', lat: 13.0142, lng: 77.5681, type: 'rain', baseQuality: 76 },
    ];

    // WHO/EPA safe ranges
    const SAFE_RANGES = {
        pH: { min: 6.5, max: 8.5, unit: '', label: 'pH Level' },
        turbidity: { min: 0, max: 5, unit: 'NTU', label: 'Turbidity' },
        tds: { min: 0, max: 500, unit: 'mg/L', label: 'TDS' },
        dissolvedOxygen: { min: 6, max: 14, unit: 'mg/L', label: 'Dissolved O₂' },
        temperature: { min: 10, max: 30, unit: '°C', label: 'Temperature' },
        chlorine: { min: 0.2, max: 4.0, unit: 'mg/L', label: 'Chlorine' },
        conductivity: { min: 50, max: 1500, unit: 'µS/cm', label: 'Conductivity' },
        hardness: { min: 0, max: 300, unit: 'mg/L', label: 'Hardness' },
    };

    // Current live readings (state)
    let currentReadings = {};
    let historicalData = [];
    let weatherData = {};
    let communityReports = [];
    let usageData = {};
    let alertHistory = [];
    let tickCount = 0;

    // Seeded random for reproducibility
    function seededRandom(seed) {
        let x = Math.sin(seed) * 10000;
        return x - Math.floor(x);
    }

    function gaussianRandom(mean, stddev) {
        let u1 = Math.random(), u2 = Math.random();
        let z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
        return z * stddev + mean;
    }

    function clamp(val, min, max) {
        return Math.min(max, Math.max(min, val));
    }

    // Generate a single sensor reading with realistic noise
    function generateReading(sourceId, timestamp) {
        const src = SOURCES.find(s => s.id === sourceId) || SOURCES[0];
        const hourOfDay = new Date(timestamp).getHours();
        const dayOfYear = Math.floor((timestamp - new Date(new Date(timestamp).getFullYear(), 0, 0)) / 86400000);
        
        // Seasonal factor (summer = worse quality)
        const seasonalFactor = 0.3 * Math.sin((dayOfYear - 80) * 2 * Math.PI / 365);
        
        // Diurnal factor (afternoon = slightly worse)
        const diurnalFactor = 0.1 * Math.sin((hourOfDay - 6) * Math.PI / 12);

        // Base values per source type
        const bases = {
            lake: { pH: 7.4, turbidity: 3.0, tds: 280, do2: 8.5, temp: 22, chlorine: 0.5, conductivity: 450, hardness: 180 },
            river: { pH: 7.1, turbidity: 12.0, tds: 420, do2: 7.0, temp: 24, chlorine: 0.3, conductivity: 680, hardness: 220 },
            well: { pH: 7.6, turbidity: 1.5, tds: 310, do2: 6.5, temp: 20, chlorine: 0.1, conductivity: 500, hardness: 250 },
            treatment: { pH: 7.2, turbidity: 0.8, tds: 180, do2: 9.0, temp: 21, chlorine: 2.0, conductivity: 300, hardness: 120 },
            canal: { pH: 7.0, turbidity: 8.0, tds: 380, do2: 7.5, temp: 23, chlorine: 0.4, conductivity: 600, hardness: 200 },
            rain: { pH: 6.8, turbidity: 2.5, tds: 50, do2: 9.5, temp: 22, chlorine: 0.0, conductivity: 80, hardness: 30 },
        };

        const base = bases[src.type] || bases.lake;

        // Introduce occasional spikes (anomaly simulation)
        const spikeChance = 0.03;
        const isSpike = Math.random() < spikeChance;
        const spikeMagnitude = isSpike ? (2 + Math.random() * 3) : 1;

        const reading = {
            sourceId: src.id,
            sourceName: src.name,
            timestamp: timestamp,
            pH: clamp(gaussianRandom(base.pH + seasonalFactor * 0.3 + diurnalFactor * 0.1, 0.15 * spikeMagnitude), 4.0, 11.0),
            turbidity: clamp(gaussianRandom(base.turbidity * (1 + seasonalFactor * 0.4 + diurnalFactor * 0.2), 0.8 * spikeMagnitude), 0, 100),
            tds: clamp(gaussianRandom(base.tds * (1 + seasonalFactor * 0.2), 15 * spikeMagnitude), 10, 2000),
            dissolvedOxygen: clamp(gaussianRandom(base.do2 - seasonalFactor * 0.5, 0.3 * spikeMagnitude), 0, 15),
            temperature: clamp(gaussianRandom(base.temp + seasonalFactor * 4 + diurnalFactor * 2, 0.8), 5, 45),
            chlorine: clamp(gaussianRandom(base.chlorine, 0.1 * spikeMagnitude), 0, 10),
            conductivity: clamp(gaussianRandom(base.conductivity * (1 + seasonalFactor * 0.15), 20 * spikeMagnitude), 10, 3000),
            hardness: clamp(gaussianRandom(base.hardness * (1 + seasonalFactor * 0.1), 10 * spikeMagnitude), 0, 1000),
            isAnomaly: isSpike,
        };

        // Round values
        reading.pH = Math.round(reading.pH * 100) / 100;
        reading.turbidity = Math.round(reading.turbidity * 100) / 100;
        reading.tds = Math.round(reading.tds);
        reading.dissolvedOxygen = Math.round(reading.dissolvedOxygen * 100) / 100;
        reading.temperature = Math.round(reading.temperature * 10) / 10;
        reading.chlorine = Math.round(reading.chlorine * 100) / 100;
        reading.conductivity = Math.round(reading.conductivity);
        reading.hardness = Math.round(reading.hardness);

        return reading;
    }

    // Generate 90 days of historical data (1 reading per hour)
    function generateHistoricalData() {
        const data = [];
        const now = Date.now();
        const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
        const startTime = now - ninetyDaysMs;
        
        // Add gradual degradation to river source
        for (let t = startTime; t <= now; t += 3600000) { // hourly
            const progress = (t - startTime) / ninetyDaysMs; // 0 to 1
            
            SOURCES.forEach(src => {
                const reading = generateReading(src.id, t);
                
                // Apply degradation to river source (simulates worsening)
                if (src.type === 'river') {
                    reading.turbidity += progress * 5;
                    reading.tds += progress * 80;
                    reading.pH -= progress * 0.3;
                    reading.turbidity = Math.round(reading.turbidity * 100) / 100;
                    reading.tds = Math.round(reading.tds);
                    reading.pH = Math.round(reading.pH * 100) / 100;
                }
                
                data.push(reading);
            });
        }
        
        historicalData = data;
        return data;
    }

    // Get recent data for a specific source (last N hours)
    function getRecentData(sourceId, hours = 24) {
        const cutoff = Date.now() - hours * 3600000;
        return historicalData.filter(d => d.sourceId === sourceId && d.timestamp >= cutoff);
    }

    // Generate weather data
    function generateWeatherData() {
        const now = Date.now();
        const forecast = [];
        
        for (let i = 0; i < 7; i++) {
            const dayTime = now + i * 86400000;
            const dayOfYear = Math.floor((dayTime - new Date(new Date(dayTime).getFullYear(), 0, 0)) / 86400000);
            const isRainy = Math.random() < 0.35;
            const isHeavyRain = isRainy && Math.random() < 0.3;
            
            forecast.push({
                date: new Date(dayTime).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
                timestamp: dayTime,
                temperature: Math.round(25 + 10 * Math.sin((dayOfYear - 80) * 2 * Math.PI / 365) + gaussianRandom(0, 2)),
                humidity: Math.round(clamp(60 + (isRainy ? 25 : 0) + gaussianRandom(0, 8), 20, 100)),
                rainfall: isRainy ? Math.round((isHeavyRain ? 30 + Math.random() * 50 : 2 + Math.random() * 15) * 10) / 10 : 0,
                windSpeed: Math.round(clamp(gaussianRandom(12, 6), 0, 60)),
                condition: isHeavyRain ? 'heavy-rain' : isRainy ? 'rain' : Math.random() < 0.5 ? 'sunny' : 'cloudy',
                contaminationRisk: isHeavyRain ? 'high' : isRainy ? 'medium' : 'low',
            });
        }
        
        weatherData = {
            current: forecast[0],
            forecast: forecast,
        };
        return weatherData;
    }

    // Generate community reports
    function generateCommunityReports() {
        const complaints = [
            { type: 'odor', text: 'Foul smell from tap water', severity: 'medium' },
            { type: 'color', text: 'Brownish water observed', severity: 'high' },
            { type: 'taste', text: 'Metallic taste in drinking water', severity: 'medium' },
            { type: 'illness', text: 'Stomach issues after drinking water', severity: 'high' },
            { type: 'skin', text: 'Skin irritation after bathing', severity: 'medium' },
            { type: 'turbid', text: 'Very cloudy water from borewell', severity: 'high' },
            { type: 'odor', text: 'Chlorine smell too strong', severity: 'low' },
            { type: 'illness', text: 'Diarrhea reported in family', severity: 'high' },
            { type: 'color', text: 'Greenish tint in stored water', severity: 'medium' },
            { type: 'pressure', text: 'Low water pressure in area', severity: 'low' },
        ];

        const areas = [
            { name: 'Malleswaram, North', lat: 13.0031, lng: 77.5643 },
            { name: 'Majestic, Central', lat: 12.9766, lng: 77.5713 },
            { name: 'Whitefield, East', lat: 12.9698, lng: 77.7499 },
            { name: 'Jayanagar, South', lat: 12.9299, lng: 77.5824 },
            { name: 'Rajajinagar, West', lat: 12.9881, lng: 77.5549 },
            { name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
        ];

        const reports = [];
        const now = Date.now();
        
        for (let i = 0; i < 40; i++) {
            const complaint = complaints[Math.floor(Math.random() * complaints.length)];
            const area = areas[Math.floor(Math.random() * areas.length)];
            
            reports.push({
                id: `rpt-${i}`,
                ...complaint,
                area: area.name,
                lat: area.lat + gaussianRandom(0, 0.005),
                lng: area.lng + gaussianRandom(0, 0.005),
                timestamp: now - Math.random() * 7 * 86400000,
                upvotes: Math.floor(Math.random() * 25),
            });
        }
        
        reports.sort((a, b) => b.timestamp - a.timestamp);
        communityReports = reports;
        return reports;
    }

    // Generate usage data
    function generateUsageData() {
        const now = Date.now();
        const daily = [];
        
        for (let i = 29; i >= 0; i--) {
            const dayTime = now - i * 86400000;
            const dayOfWeek = new Date(dayTime).getDay();
            const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
            
            daily.push({
                date: new Date(dayTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                timestamp: dayTime,
                consumption: Math.round(clamp(gaussianRandom(isWeekend ? 850 : 1000, 80), 500, 1500)),
                capacity: 1200,
                supply: Math.round(clamp(gaussianRandom(1100, 60), 800, 1400)),
            });
        }
        
        usageData = {
            daily: daily,
            currentLevel: Math.round(40 + Math.random() * 40),
            reservoirLevel: Math.round(55 + Math.random() * 30),
            groundwaterLevel: Math.round(30 + Math.random() * 35),
        };
        
        return usageData;
    }

    // Get latest readings for all sources via Backend API
    async function getLatestReadings() {
        const now = Date.now();
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000); // 8s timeout
            
            const res = await fetch('/api/data/current', { signal: controller.signal });
            clearTimeout(timeoutId);
            
            if (res.ok) {
                const apiData = await res.json();
                let readings = {};
                
                // Process all sources in parallel
                const sourcePromises = SOURCES.map(async (src) => {
                    const d = apiData[src.id] || {};
                    const reading = {
                        sourceId: src.id,
                        sourceName: src.name,
                        timestamp: now,
                        pH: d.ph || 7.0,
                        turbidity: d.turbidity || 0,
                        tds: d.tds || 0,
                        dissolvedOxygen: d.dissolved_oxygen || 0,
                        temperature: d.temperature || 20,
                        chlorine: d.chlorine || 0,
                        conductivity: Math.round(d.tds * 1.5) || 0,
                        hardness: Math.round(d.tds * 0.4) || 0,
                        isAnomaly: false,
                    };
                    
                    // Fetch ML predictions (use /api/predict/insights instead of gemini to avoid rate limits)
                    const isPrimary = src.id === SOURCES[0].id;
                    if (isPrimary || Math.random() < 0.05) {
                        try {
                            const mlController = new AbortController();
                            const mlTimeoutId = setTimeout(() => mlController.abort(), 8000);
                            
                            const mlRes = await fetch('/api/predict/insights', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    ph: reading.pH,
                                    turbidity: reading.turbidity,
                                    tds: reading.tds,
                                    do2: reading.dissolvedOxygen,
                                    temp: reading.temperature,
                                    chlorine: reading.chlorine,
                                    source_id: reading.sourceId
                                }),
                                signal: mlController.signal
                            });
                            clearTimeout(mlTimeoutId);
                            if (mlRes.ok) {
                                const data = await mlRes.json();
                                reading.mlPrediction = data;
                                reading.isAnomaly = data?.anomaly?.detected || false;
                            } else {
                                reading.mlPrediction = null;
                            }
                        } catch (err) {
                            console.error('ML API Error:', err);
                            reading.mlPrediction = null;
                        }
                    } else {
                        reading.mlPrediction = null;
                    }
                    
                    return { id: src.id, reading };
                });

                const results = await Promise.all(sourcePromises);
                readings = {};
                results.forEach(r => {
                    readings[r.id] = r.reading;
                });
                
                currentReadings = readings;
            } else {
                console.warn("Backend returned error");
            }
        } catch(e) {
            console.error("Backend offline, using last known data", e);
        }
    }

    // Compute Water Quality Index (0-100)
    function computeWQI(reading) {
        if (!reading) return 0;
        
        let score = 100;
        
        // pH scoring
        if (reading.pH < 6.5) score -= Math.min(25, (6.5 - reading.pH) * 10);
        else if (reading.pH > 8.5) score -= Math.min(25, (reading.pH - 8.5) * 10);
        
        // Turbidity scoring
        if (reading.turbidity > 5) score -= Math.min(25, (reading.turbidity - 5) * 2);
        
        // TDS scoring
        if (reading.tds > 500) score -= Math.min(25, (reading.tds - 500) * 0.05);
        
        // DO scoring
        if (reading.dissolvedOxygen < 6) score -= Math.min(15, (6 - reading.dissolvedOxygen) * 5);
        
        // Hardness scoring
        if (reading.hardness > 300) score -= Math.min(10, (reading.hardness - 300) * 0.03);
        
        return Math.max(0, Math.min(100, Math.round(score)));
    }

    // Compute overall status
    function getOverallStatus(wqi) {
        if (wqi >= 80) return { level: 'safe', label: 'Safe', color: '#10b981' };
        if (wqi >= 60) return { level: 'warning', label: 'Moderate', color: '#f59e0b' };
        if (wqi >= 40) return { level: 'warning', label: 'Poor', color: '#f97316' };
        return { level: 'danger', label: 'Unsafe', color: '#ef4444' };
    }

    // Initialize all data
    async function initialize() {
        generateHistoricalData();
        generateWeatherData();
        generateCommunityReports();
        generateUsageData();
        await getLatestReadings();
        
        // Initial ML predictions
        const primarySource = SOURCES[0];
        if (currentReadings[primarySource.id]) {
            await PredictionEngine.updatePredictions(primarySource.id, currentReadings[primarySource.id]);
        }
    }

    // Tick: update live data asynchronously
    async function tick() {
        tickCount++;
        await getLatestReadings();
        
        // Update ML predictions for the primary source
        const primarySource = SOURCES[0];
        if (currentReadings[primarySource.id]) {
            await PredictionEngine.updatePredictions(primarySource.id, currentReadings[primarySource.id]);
        }
        
        // Add to historical data
        const now = Date.now();
        SOURCES.forEach(src => {
            if (currentReadings[src.id]) {
                historicalData.push(currentReadings[src.id]);
            }
        });
        
        // Trim old data (keep last 90 days)
        const cutoff = now - 90 * 86400000;
        historicalData = historicalData.filter(d => d.timestamp >= cutoff);
        
        // Update weather every 60 ticks
        if (tickCount % 60 === 0) {
            generateWeatherData();
        }
        
        // Add occasional community reports
        if (Math.random() < 0.1) {
            generateCommunityReports();
        }
    }

    return {
        SOURCES,
        SAFE_RANGES,
        initialize,
        tick,
        getLatestReadings,
        getRecentData,
        generateHistoricalData,
        get currentReadings() { return currentReadings; },
        get historicalData() { return historicalData; },
        get weatherData() { return weatherData; },
        get communityReports() { return communityReports; },
        get usageData() { return usageData; },
        get alertHistory() { return alertHistory; },
        computeWQI,
        getOverallStatus,
        clamp,
        gaussianRandom,
    };
})();
