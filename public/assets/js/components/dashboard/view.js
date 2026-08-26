import css from './styles.js';

export default ({ html, user, systemStatus, notifications, logout }) => html`
    <div class="dashboard-wrapper">
        <aside class="sidebar">
            <div class="logo">RawPress</div>
            <nav>
                <a href="#" class="nav-link active">Overview</a>
                <a href="#" class="nav-link">Settings</a>
                <a href="#" class="nav-link" r-on:click="${logout}">Logout</a>
            </nav>
        </aside>

        <main class="main">
            <header class="header">
                <h2>Dashboard</h2>
                <div class="profile">
                    <span class="status-badge" r-class:online="${() => systemStatus() === 'Online'}">
                        ● <span r-bind:text="${systemStatus}"></span>
                    </span>
                    <span class="username" r-bind:text="${() => user()?.name || 'Guest'}"></span>
                    <div class="avatar">👤</div>
                </div>
            </header>

            <div class="grid">
                <div class="card">
                    <h3>Welcome Back</h3>
                    <p>You are securely logged in. This data is protected.</p>
                </div>

                <div class="card">
                    <h3>Live Notifications</h3>
                    <div class="big-number" r-bind:text="${notifications}">0</div>
                    <p>Real-time updates via Socket</p>
                </div>
            </div>
        </main>
    </div>
    `;
