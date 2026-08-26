export default `
    /* Container & Card */
    .auth-container {
        display: flex;
        justify-content: center;
        align-items: center;
        min-height: 100vh;
        background-color: #f3f4f6;
        font-family: 'Inter', system-ui, sans-serif;
    }

    .auth-card {
        background: white;
        padding: 2.5rem;
        border-radius: 1rem;
        box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
        width: 100%;
        max-width: 400px;
        border: 1px solid #e5e7eb;
    }

    /* Header */
    .auth-header {
        text-align: center;
        margin-bottom: 2rem;
    }

    .auth-title {
        font-size: 1.875rem;
        font-weight: 800;
        color: #111827;
        margin: 0;
        letter-spacing: -0.025em;
    }

    .auth-subtitle {
        color: #6b7280;
        margin-top: 0.5rem;
        font-size: 0.95rem;
    }

    /* Form Elements */
    .form-group {
        margin-bottom: 1.5rem;
    }

    .form-label {
        display: block;
        font-size: 0.875rem;
        font-weight: 600;
        color: #374151;
        margin-bottom: 0.5rem;
    }

    .input-wrapper {
        position: relative;
    }

    .form-input {
        width: 100%;
        box-sizing: border-box;
        padding: 0.75rem 1rem 0.75rem 2.5rem;
        border: 1px solid #d1d5db;
        border-radius: 0.5rem;
        font-size: 1rem;
        transition: all 0.2s;
        outline: none;
        background-color: #fff;
        color: #1f2937;
    }

    .form-input:focus {
        border-color: #3b82f6;
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
    }

    .input-icon {
        position: absolute;
        left: 0.75rem;
        top: 50%;
        transform: translateY(-50%);
        font-size: 1.1rem;
        opacity: 0.5;
        pointer-events: none;
    }

    .input-hint {
        font-size: 0.75rem;
        color: #9ca3af;
        margin-top: 0.25rem;
    }

    /* Button */
    .btn-primary {
        width: 100%;
        padding: 0.875rem;
        background-color: #2563eb;
        color: white;
        font-weight: 600;
        border: none;
        border-radius: 0.5rem;
        cursor: pointer;
        transition: all 0.2s;
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 0.5rem;
    }

    .btn-primary:hover:not(:disabled) {
        background-color: #1d4ed8;
        transform: translateY(-1px);
    }

    .btn-primary:disabled {
        background-color: #9ca3af;
        cursor: not-allowed;
        opacity: 0.7;
    }

    /* Loading Spinner */
    .spinner {
        width: 1rem;
        height: 1rem;
        border: 2px solid rgba(255,255,255,0.3);
        border-radius: 50%;
        border-top-color: #fff;
        animation: spin 1s linear infinite;
    }

    @keyframes spin {
        to { transform: rotate(360deg); }
    }

    /* Footer & Debug */
    .auth-footer {
        margin-top: 1.5rem;
        text-align: center;
        font-size: 0.875rem;
        color: #6b7280;
    }

    .link {
        color: #2563eb;
        text-decoration: none;
        font-weight: 600;
        text-decoration: underline;
    }

    .debug-panel {
        margin-top: 2rem;
        padding: 1rem;
        background-color: #f9fafb;
        border-radius: 0.5rem;
        font-family: monospace;
        font-size: 0.75rem;
        color: #6b7280;
        border: 1px dashed #d1d5db;
    }

    .debug-panel pre {
        margin: 0.5rem 0 0 0;
        white-space: pre-wrap;
    }
`;
