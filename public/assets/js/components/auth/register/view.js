

// The View receives state and actions, agnostic of logic
export default ({ html, form, isSubmitting, isValid, submit, update }) => html`
   <div class="auth-container">
            <form class="auth-card" r-on:submit="${submit}">
                <div class="auth-header">
                    <h2 class="auth-title">Create Account</h2>
                    <p class="auth-subtitle">Join our community today</p>
                </div>

                <div class="form-group">
                    <label class="form-label">Full Name</label>
                    <div class="input-wrapper">
                        <input
                            type="text"
                            class="form-input"
                            placeholder="John Doe"
                            r-on:input="${e => update('name', e.target.value)}"
                            r-bind:value="${() => form().name}"
                        >
                        <span class="input-icon">👤</span>
                    </div>
                </div>

                <div class="form-group">
                    <label class="form-label">Email Address</label>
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
                            placeholder="••••••••"
                            r-on:input="${e => update('password', e.target.value)}"
                            r-bind:value="${() => form().password}"
                        >
                        <span class="input-icon">🔒</span>
                    </div>
                    <p class="input-hint">Must be at least 6 characters</p>
                </div>

                <div class="form-actions">
                    <button
                        type="submit"
                        class="btn-primary"
                        r-bind:disabled="${() => !isValid() || isSubmitting()}"
                        r-class:loading="${() => isSubmitting()}"
                    >
                        <span r-show="${() => !isSubmitting()}">Register</span>
                        <span r-show="${() => isSubmitting()}" class="spinner"></span>
                        <span r-show="${() => isSubmitting()}">Creating...</span>
                    </button>

                    <div class="auth-footer">
                        Already have an account? <a href="#" class="link">Log in</a>
                    </div>
                </div>

                <div class="debug-panel">
                    <strong>Persistent Store State:</strong>
                    <pre r-bind:text="${() => JSON.stringify(form(), null, 2)}"></pre>
                </div>
            </form>
        </div>
`;
