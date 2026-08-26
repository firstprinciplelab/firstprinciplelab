// resources/assets/js/components/auth/login/view.js
import css from './styles.js';

export default ({ html, form, error, isSubmitting, isValid, update, submit }) => html`
    <div class="auth-container">
        <form class="auth-card" r-on:submit="${submit}">

            <div class="auth-header">
                <h2 class="auth-title">Welcome Back</h2>
                <p class="auth-subtitle">Sign in to your account</p>
            </div>

            <div class="alert-error" r-show="${() => !!error()}">
                <span r-bind:text="${error}"></span>
            </div>

            <div class="form-group">
                <label class="form-label">Email</label>
                <div class="input-wrapper">
                    <input
                        type="email"
                        class="form-input"
                        placeholder="john@example.com"
                        r-on:input="${e => update('email', e.target.value)}"
                        r-bind:value="${() => form().email}"
                    >
                    <span class="input-icon">✉️</span>
                </div>
            </div>

            <div class="form-group">
                <label class="form-label">Password</label>
                <div class="input-wrapper">
                    <input
                        type="password"
                        class="form-input"
                        placeholder="••••••"
                        r-on:input="${e => update('password', e.target.value)}"
                        r-bind:value="${() => form().password}"
                    >
                    <span class="input-icon">🔑</span>
                </div>
            </div>

            <div class="form-actions row">
                <label class="checkbox-label">
                    <input type="checkbox"
                        r-on:change="${e => update('remember', e.target.checked)}"
                        r-bind:checked="${() => form().remember}"
                    >
                    <span>Remember me</span>
                </label>
                <a href="#" class="link text-sm">Forgot password?</a>
            </div>

            <div class="form-footer">
                <button
                    type="submit"
                    class="btn-primary"
                    r-bind:disabled="${() => !isValid() || isSubmitting()}"
                    r-class:loading="${() => isSubmitting()}"
                >
                    <span r-show="${() => !isSubmitting()}">Sign In</span>
                    <span r-show="${() => isSubmitting()}">Signing In...</span>
                </button>
            </div>

            <div class="auth-footer">
                Don't have an account? <a href="/register" class="link">Sign up</a>
            </div>

        </form>
    </div>
    <style>${css}</style>
`;
