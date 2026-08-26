// resources/assets/js/components/auth/login/styles.js

export default`
    /* ... Reuse core auth styles (container, card, input, btn-primary) ... */
    /* (You can copy-paste from register/styles.js or create a shared styles file) */

    /* Specific Login Styles */
    .alert-error {
        background-color: #fef2f2;
        border: 1px solid #fecaca;
        color: #b91c1c;
        padding: 0.75rem;
        border-radius: 0.375rem;
        font-size: 0.875rem;
        margin-bottom: 1.5rem;
        text-align: center;
    }

    .checkbox-label {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        font-size: 0.875rem;
        color: #374151;
        cursor: pointer;
    }

    .form-actions.row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 1.5rem;
    }

    .text-sm { font-size: 0.875rem; }

    /* Re-declaring critical layout for standalone testing */
    .auth-container { display: flex; justify-content: center; align-items: center; min-height: 100vh; background: #f3f4f6; }
    .auth-card { background: white; padding: 2.5rem; border-radius: 1rem; width: 100%; max-width: 400px; box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1); }
    .btn-primary { width: 100%; padding: 0.75rem; background: #2563eb; color: white; border-radius: 0.5rem; border: none; font-weight: 600; cursor: pointer; }
    .btn-primary:disabled { opacity: 0.7; cursor: not-allowed; }
    .form-input { width: 100%; padding: 0.75rem 1rem 0.75rem 2.5rem; border: 1px solid #d3d3d3; border-radius: 0.5rem; box-sizing: border-box; }
    .input-wrapper { position: relative; margin-bottom: 1rem; }
    .input-icon { position: absolute; left: 0.75rem; top: 50%; transform: translateY(-50%); }
`;
