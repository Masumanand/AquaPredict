/* ===================================================================
   AquaPredict — Main Application
   Router, state management, real-time updates, dashboard rendering
   =================================================================== */

const App = (() => {
    let dashboardRealtimeChart = null;
    let dashboardRiskChart = null;
    let currentPage = 'dashboard';
    let updateInterval = null;
    let realtimeData = { labels: [], pH: [], turbidity: [], tds: [], do2: [] };

    const PAGE_TITLES = {
        'dashboard': 'Dashboard',
        'short-term-risk': '🔮 Short-Term Risk Prediction',
        'health-risk': '🏥 Health Risk Prediction',
        'source-degradation': '🌱 Source Degradation',
        'pollution-detection': '🏭 Pollution Source Detection',
        'weather-impact': '🌧️ Weather Impact',
        'community-health': '👥 Community Health',
        'usage-stress': '💧 Usage & Stress',
        'parameter-forecast': '🧪 Parameter Forecast',
        'anomaly-detection': '🚨 Anomaly Detection',
        'geo-risk': '📍 Geo Risk Map',
        'ai-insights': '🧠 AI Insights',
        'alert-center': '📱 Alert Center',
        'historical': '📉 Historical Analysis',
        'admin-panel': '⚙️ Admin Panel',
        'iot-sensor-network': '📡 IoT Sensor Network',
    };

    const MODULES = {
        'short-term-risk': ShortTermRiskModule,
        'health-risk': HealthRiskModule,
        'source-degradation': SourceDegradationModule,
        'pollution-detection': PollutionDetectionModule,
        'weather-impact': WeatherImpactModule,
        'community-health': CommunityHealthModule,
        'usage-stress': UsageStressModule,
        'parameter-forecast': ParameterForecastModule,
        'anomaly-detection': AnomalyDetectionModule,
        'geo-risk': GeoRiskModule,
        'ai-insights': AIInsightsModule,
        'alert-center': AlertCenterModule,
        'historical': HistoricalModule,
        'admin-panel': AdminPanelModule,
        'iot-sensor-network': IoTSensorNetworkModule,
    };

    // ───── Initialization ─────
    async function init() {
        const token = localStorage.getItem('aquapredict_token');
        if (!token) {
            document.getElementById('loading-screen').classList.add('hidden');
            document.getElementById('login-screen').style.display = 'flex';
            setupLoginForm();
            return;
        }
        
        startApp();
    }

    function setupLoginForm() {
        const loginForm = document.getElementById('login-form');
        const loginError = document.getElementById('login-error');
        const btnLogin = document.getElementById('btn-login');
        const btnText = document.getElementById('btn-login-text');
        const btnSpinner = document.getElementById('btn-login-spinner');

        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('login-email').value;
            const password = document.getElementById('login-password').value;

            // Show spinner
            btnLogin.disabled = true;
            btnText.textContent = 'Authenticating...';
            btnSpinner.style.display = 'inline-block';
            loginError.style.display = 'none';

            try {
                const params = new URLSearchParams();
                params.append('username', email);
                params.append('password', password);

                const res = await fetch('/api/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: params
                });

                if (res.ok) {
                    const data = await res.json();
                    localStorage.setItem('aquapredict_token', data.access_token);

                    document.getElementById('login-screen').style.display = 'none';
                    document.getElementById('loading-screen').classList.remove('hidden');

                    startApp();
                } else {
                    loginError.style.display = 'flex';
                    btnLogin.disabled = false;
                    btnText.textContent = 'SECURE LOGIN';
                    btnSpinner.style.display = 'none';
                }
            } catch (err) {
                console.error(err);
                loginError.textContent = '⚠️ Connection error. Server may be offline.';
                loginError.style.display = 'flex';
                btnLogin.disabled = false;
                btnText.textContent = 'SECURE LOGIN';
                btnSpinner.style.display = 'none';
            }
        });
    }

    async function startApp() {
        // Show loading screen while generating data
        await DataEngine.initialize();
        
        // Setup navigation
        setupNavigation();
        setupClock();
        
        // Render dashboard
        renderDashboard();
        
        // Hide loading screen
        setTimeout(() => {
            document.getElementById('loading-screen').classList.add('hidden');
            document.getElementById('app').style.display = 'flex';
        }, 1500);

        // Start real-time updates
        updateInterval = setInterval(async () => {
            await DataEngine.tick();
            updateActivePage();
            updateBadges();
        }, 5000);

        // Mobile menu
        document.getElementById('mobile-menu-btn').addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('open');
        });

        // Initial hash navigation
        const hash = window.location.hash.slice(1) || 'dashboard';
        navigateTo(hash);
    }

    // ───── Navigation ─────
    function setupNavigation() {
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const page = item.dataset.page;
                navigateTo(page);
                // Close mobile sidebar
                document.getElementById('sidebar').classList.remove('open');
            });
        });

        window.addEventListener('hashchange', () => {
            const hash = window.location.hash.slice(1) || 'dashboard';
            navigateTo(hash);
        });
    }

    function navigateTo(page) {
        if (!PAGE_TITLES[page]) page = 'dashboard';
        
        currentPage = page;
        window.location.hash = page;

        // Update active nav
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.dataset.page === page);
        });

        // Update page title
        document.getElementById('page-title').textContent = PAGE_TITLES[page];

        // Show/hide pages
        document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
        const targetPage = document.getElementById(`page-${page}`);
        if (targetPage) targetPage.classList.add('active');

        // Render module if not dashboard
        if (page !== 'dashboard' && MODULES[page]) {
            MODULES[page].render();
        } else if (page === 'dashboard') {
            renderDashboard();
        }
    }

    // ───── Clock ─────
    function setupClock() {
        function updateClock() {
            const now = new Date();
            const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const dateStr = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            
            const sidebarClock = document.getElementById('sidebar-clock');
            const topbarClock = document.getElementById('topbar-clock');
            
            if (sidebarClock) sidebarClock.textContent = `${dateStr} ${timeStr}`;
            if (topbarClock) topbarClock.textContent = timeStr;
        }
        updateClock();
        setInterval(updateClock, 1000);
    }

    // ───── Badge Updates ─────
    function updateBadges() {
        const sourceId = DataEngine.SOURCES[0].id;
        
        // Anomaly badge
        const anomalies = PredictionEngine.detectAnomalies(sourceId);
        const anomalyBadge = document.getElementById('badge-anomaly');
        if (anomalies.count > 0) {
            anomalyBadge.style.display = 'inline';
            anomalyBadge.textContent = anomalies.count;
        } else {
            anomalyBadge.style.display = 'none';
        }

        // Short-term risk badge
        const strPred = PredictionEngine.predictShortTermRisk(sourceId);
        const strBadge = document.getElementById('badge-str');
        if (strPred.risk24h !== 'low') {
            strBadge.style.display = 'inline';
            strBadge.textContent = '!';
        } else {
            strBadge.style.display = 'none';
        }

        // Alert counter
        const totalAlerts = anomalies.count;
        const alertDisplay = document.getElementById('alert-count-display');
        const alertCount = document.getElementById('alert-count');
        if (totalAlerts > 0) {
            alertDisplay.style.display = 'flex';
            alertCount.textContent = totalAlerts;
        } else {
            alertDisplay.style.display = 'none';
        }
    }

    // ───── Update Active Page ─────
    function updateActivePage() {
        if (currentPage === 'dashboard') {
            updateDashboard();
        } else if (MODULES[currentPage] && MODULES[currentPage].update) {
            MODULES[currentPage].update();
        }
    }

    // ───── Dashboard ─────
    function renderDashboard() {
        const readings = DataEngine.currentReadings;
        const primarySource = DataEngine.SOURCES[0];
        const reading = readings[primarySource.id];
        const wqi = DataEngine.computeWQI(reading);
        const status = DataEngine.getOverallStatus(wqi);
        
        // Health risk
        const healthPred = PredictionEngine.predictHealthRisk(reading);
        
        // Anomalies
        const anomalies = PredictionEngine.detectAnomalies(primarySource.id);
        
        // KPIs
        const kpiWqi = document.getElementById('kpi-wqi');
        const kpiWqiTrend = document.getElementById('kpi-wqi-trend');
        if (kpiWqi) {
            kpiWqi.textContent = wqi;
            kpiWqi.style.color = status.color;
            kpiWqiTrend.textContent = status.label;
            kpiWqiTrend.className = `kpi-trend ${status.level === 'safe' ? 'up' : status.level === 'danger' ? 'down' : 'stable'}`;
        }
        
        const kpiHealth = document.getElementById('kpi-health-val');
        const kpiHealthTrend = document.getElementById('kpi-health-trend');
        if (kpiHealth) {
            kpiHealth.textContent = healthPred.overall.toUpperCase();
            kpiHealth.style.color = healthPred.overall === 'low' ? '#10b981' : healthPred.overall === 'medium' ? '#f59e0b' : '#ef4444';
            kpiHealthTrend.textContent = `${healthPred.overallScore}%`;
            kpiHealthTrend.className = `kpi-trend ${healthPred.overall === 'low' ? 'up' : healthPred.overall === 'high' ? 'down' : 'stable'}`;
        }
        
        const kpiAnomaly = document.getElementById('kpi-anomaly-val');
        const kpiAnomalyTrend = document.getElementById('kpi-anomaly-trend');
        if (kpiAnomaly) {
            kpiAnomaly.textContent = anomalies.count;
            kpiAnomaly.style.color = anomalies.count > 5 ? '#ef4444' : anomalies.count > 0 ? '#f59e0b' : '#10b981';
            kpiAnomalyTrend.textContent = anomalies.criticalCount > 0 ? `${anomalies.criticalCount} critical` : 'None critical';
            kpiAnomalyTrend.className = `kpi-trend ${anomalies.criticalCount > 0 ? 'down' : 'up'}`;
        }
        
        const kpiSources = document.getElementById('kpi-sources-val');
        const kpiSourcesTrend = document.getElementById('kpi-sources-trend');
        if (kpiSources) {
            kpiSources.textContent = DataEngine.SOURCES.length;
            kpiSources.style.color = '#8b5cf6';
            kpiSourcesTrend.textContent = 'Active';
            kpiSourcesTrend.className = 'kpi-trend up';
        }

        // Parameter status grid
        const paramGrid = document.getElementById('param-status-grid');
        if (paramGrid) {
            const params = [
                { name: 'pH Level', value: reading.pH.toFixed(2), safe: reading.pH >= 6.5 && reading.pH <= 8.5 },
                { name: 'Turbidity', value: `${reading.turbidity.toFixed(2)} NTU`, safe: reading.turbidity <= 5, warn: reading.turbidity <= 10 },
                { name: 'TDS', value: `${Math.round(reading.tds)} mg/L`, safe: reading.tds <= 500, warn: reading.tds <= 800 },
                { name: 'Dissolved O₂', value: `${reading.dissolvedOxygen.toFixed(2)} mg/L`, safe: reading.dissolvedOxygen >= 6 },
                { name: 'Temperature', value: `${reading.temperature.toFixed(1)}°C`, safe: reading.temperature >= 10 && reading.temperature <= 30 },
                { name: 'Chlorine', value: `${reading.chlorine.toFixed(2)} mg/L`, safe: reading.chlorine >= 0.2 && reading.chlorine <= 4 },
            ];
            
            paramGrid.innerHTML = params.map(p => `
                <div class="param-item">
                    <span class="param-name">${p.name}</span>
                    <span class="param-value ${p.safe ? 'safe' : p.warn !== undefined && p.warn ? 'warning' : 'danger'}">${p.value}</span>
                </div>
            `).join('');
        }

        // Recent alerts
        const alertList = document.getElementById('recent-alerts');
        const alertListCount = document.getElementById('alert-list-count');
        if (alertList && anomalies.anomalies.length > 0) {
            alertListCount.textContent = anomalies.anomalies.length;
            alertList.innerHTML = anomalies.anomalies.slice(0, 6).map(a => `
                <div class="alert-item">
                    <span class="alert-severity ${a.severity === 'critical' ? 'high' : a.severity === 'warning' ? 'medium' : 'low'}"></span>
                    <div class="alert-content">
                        <div class="alert-title">${a.message}</div>
                        <div class="alert-time">${new Date(a.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
                    </div>
                </div>
            `).join('');
        } else if (alertList) {
            alertListCount.textContent = '0';
            alertList.innerHTML = `
                <div style="text-align:center; padding:30px; color:var(--text-muted);">
                    <span style="font-size:1.5rem;">✅</span>
                    <p style="margin-top:6px; font-size:0.82rem;">No recent alerts</p>
                </div>
            `;
        }

        // Prediction summary
        const predSummary = document.getElementById('prediction-summary');
        if (predSummary) {
            const strPred = PredictionEngine.predictShortTermRisk(primarySource.id);
            const weatherPred = PredictionEngine.predictWeatherImpact(DataEngine.weatherData, primarySource.id);
            const degradation = PredictionEngine.predictSourceDegradation(primarySource.id);
            const usagePred = PredictionEngine.predictUsageStress(DataEngine.usageData);
            
            const summaryItems = [
                { icon: '🔮', label: '24h Water Risk', status: strPred.risk24h, page: 'short-term-risk' },
                { icon: '🏥', label: 'Health Risk', status: healthPred.overall, page: 'health-risk' },
                { icon: '🌱', label: 'Source Degradation', status: degradation.degrading ? 'danger' : 'safe', statusText: degradation.degrading ? 'DEGRADING' : 'STABLE', page: 'source-degradation' },
                { icon: '🌧️', label: 'Weather Impact', status: weatherPred.overallOutlook === 'critical' ? 'danger' : weatherPred.overallOutlook === 'concerning' ? 'warning' : 'safe', statusText: weatherPred.overallOutlook?.toUpperCase(), page: 'weather-impact' },
                { icon: '💧', label: 'Water Stress', status: usagePred.scarcityRisk === 'high' ? 'danger' : usagePred.scarcityRisk === 'medium' ? 'warning' : 'safe', statusText: usagePred.scarcityRisk?.toUpperCase(), page: 'usage-stress' },
                { icon: '🚨', label: 'Anomalies', status: anomalies.criticalCount > 0 ? 'danger' : anomalies.count > 0 ? 'warning' : 'safe', statusText: `${anomalies.count} FOUND`, page: 'anomaly-detection' },
            ];
            
            predSummary.innerHTML = summaryItems.map(item => `
                <div class="pred-item" onclick="window.location.hash='${item.page}'">
                    <span class="pred-icon">${item.icon}</span>
                    <span class="pred-label">${item.label}</span>
                    <span class="pred-status ${item.status === 'high' ? 'danger' : item.status === 'medium' || item.status === 'warning' ? 'warning' : item.status === 'danger' ? 'danger' : 'safe'}">
                        ${item.statusText || item.status?.toUpperCase()}
                    </span>
                </div>
            `).join('');
        }

        // Charts
        renderDashboardCharts(reading);
    }

    function renderDashboardCharts(reading) {
        // Real-time chart — add new data point
        const now = new Date();
        const timeLabel = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        
        realtimeData.labels.push(timeLabel);
        realtimeData.pH.push(reading.pH);
        realtimeData.turbidity.push(reading.turbidity);
        realtimeData.tds.push(reading.tds);
        realtimeData.do2.push(reading.dissolvedOxygen);
        
        // Keep last 20 points
        const maxPoints = 20;
        if (realtimeData.labels.length > maxPoints) {
            realtimeData.labels = realtimeData.labels.slice(-maxPoints);
            realtimeData.pH = realtimeData.pH.slice(-maxPoints);
            realtimeData.turbidity = realtimeData.turbidity.slice(-maxPoints);
            realtimeData.tds = realtimeData.tds.slice(-maxPoints);
            realtimeData.do2 = realtimeData.do2.slice(-maxPoints);
        }

        const realtimeCtx = document.getElementById('dashboard-realtime-chart');
        if (realtimeCtx) {
            if (dashboardRealtimeChart) {
                dashboardRealtimeChart.data.labels = [...realtimeData.labels];
                dashboardRealtimeChart.data.datasets[0].data = [...realtimeData.pH];
                dashboardRealtimeChart.data.datasets[1].data = [...realtimeData.turbidity];
                dashboardRealtimeChart.data.datasets[2].data = [...realtimeData.tds];
                dashboardRealtimeChart.update('none');
            } else {
                dashboardRealtimeChart = new Chart(realtimeCtx, {
                    type: 'line',
                    data: {
                        labels: [...realtimeData.labels],
                        datasets: [
                            {
                                label: 'pH',
                                data: [...realtimeData.pH],
                                borderColor: '#00d4ff',
                                backgroundColor: 'rgba(0, 212, 255, 0.08)',
                                tension: 0.4,
                                fill: true,
                                pointRadius: 3,
                                pointBackgroundColor: '#00d4ff',
                                borderWidth: 2,
                            },
                            {
                                label: 'Turbidity (NTU)',
                                data: [...realtimeData.turbidity],
                                borderColor: '#f59e0b',
                                backgroundColor: 'rgba(245, 158, 11, 0.08)',
                                tension: 0.4,
                                fill: true,
                                pointRadius: 3,
                                pointBackgroundColor: '#f59e0b',
                                borderWidth: 2,
                                yAxisID: 'y1',
                            },
                            {
                                label: 'TDS (mg/L)',
                                data: [...realtimeData.tds],
                                borderColor: '#8b5cf6',
                                backgroundColor: 'rgba(139, 92, 246, 0.05)',
                                tension: 0.4,
                                fill: false,
                                pointRadius: 2,
                                borderWidth: 2,
                                yAxisID: 'y2',
                            },
                        ],
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        animation: { duration: 500 },
                        interaction: { mode: 'index', intersect: false },
                        plugins: {
                            legend: { labels: { color: '#94a3b8', font: { family: 'Inter' } } },
                        },
                        scales: {
                            x: {
                                ticks: { color: '#64748b', font: { size: 10 }, maxTicksLimit: 8 },
                                grid: { color: 'rgba(255,255,255,0.03)' },
                            },
                            y: {
                                position: 'left',
                                title: { display: true, text: 'pH', color: '#00d4ff', font: { size: 11 } },
                                ticks: { color: '#64748b' },
                                grid: { color: 'rgba(255,255,255,0.03)' },
                            },
                            y1: {
                                position: 'right',
                                title: { display: true, text: 'Turbidity', color: '#f59e0b', font: { size: 11 } },
                                ticks: { color: '#64748b' },
                                grid: { display: false },
                            },
                            y2: { display: false },
                        },
                    },
                });
            }
        }

        // Risk distribution chart
        const riskCtx = document.getElementById('dashboard-risk-chart');
        if (riskCtx && !dashboardRiskChart) {
            // Calculate risk distribution across all sources
            let safe = 0, moderate = 0, poor = 0, unsafe = 0;
            DataEngine.SOURCES.forEach(src => {
                const r = DataEngine.currentReadings[src.id];
                const w = DataEngine.computeWQI(r);
                if (w >= 80) safe++;
                else if (w >= 60) moderate++;
                else if (w >= 40) poor++;
                else unsafe++;
            });

            dashboardRiskChart = new Chart(riskCtx, {
                type: 'doughnut',
                data: {
                    labels: ['Safe', 'Moderate', 'Poor', 'Unsafe'],
                    datasets: [{
                        data: [safe, moderate, poor, unsafe],
                        backgroundColor: [
                            'rgba(16, 185, 129, 0.6)',
                            'rgba(245, 158, 11, 0.6)',
                            'rgba(249, 115, 22, 0.6)',
                            'rgba(239, 68, 68, 0.6)',
                        ],
                        borderColor: ['#10b981', '#f59e0b', '#f97316', '#ef4444'],
                        borderWidth: 2,
                    }],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '65%',
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: { color: '#94a3b8', font: { family: 'Inter', size: 11 }, padding: 12 },
                        },
                    },
                },
            });
        }
    }

    function updateDashboard() {
        const readings = DataEngine.currentReadings;
        const primarySource = DataEngine.SOURCES[0];
        const reading = readings[primarySource.id];
        
        if (reading) {
            renderDashboard();
        }
    }

    // ───── Start ─────
    document.addEventListener('DOMContentLoaded', init);

    return { navigateTo };
})();
