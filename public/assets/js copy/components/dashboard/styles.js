export default `
    .dashboard-wrapper { display: flex; min-height: 100vh; font-family: system-ui, sans-serif; }

    /* Sidebar */
    .sidebar { width: 250px; background: #111827; color: white; display: flex; flex-direction: column; padding: 1.5rem; }
    .logo { font-size: 1.5rem; font-weight: bold; margin-bottom: 2rem; color: #60a5fa; }
    .nav-link { display: block; color: #9ca3af; text-decoration: none; padding: 0.75rem; border-radius: 0.5rem; margin-bottom: 0.5rem; }
    .nav-link:hover, .nav-link.active { background: #374151; color: white; }

    /* Main Area */
    .main { flex: 1; background: #f3f4f6; padding: 2rem; }
    .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem; }
    .header h2 { margin: 0; color: #1f2937; }

    /* Profile & Status */
    .profile { display: flex; align-items: center; gap: 1rem; }
    .username { font-weight: 500; }
    .avatar { width: 35px; height: 35px; background: #d1d5db; border-radius: 50%; display: flex; align-items: center; justify-content: center; }

    .status-badge { font-size: 0.85rem; padding: 0.25rem 0.75rem; background: #fee2e2; color: #991b1b; border-radius: 99px; display: flex; align-items: center; gap: 0.25rem; }
    .status-badge.online { background: #d1fae5; color: #065f46; }

    /* Cards */
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1.5rem; }
    .card { background: white; padding: 1.5rem; border-radius: 0.75rem; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    .big-number { font-size: 2.5rem; font-weight: bold; color: #2563eb; margin: 0.5rem 0; }
`;
