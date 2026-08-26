// resources/assets/js/rawnode-live.js
export class RawnodeLive {
    constructor(options = {}) {
        this.observer = new IntersectionObserver(this.onIntersect.bind(this), {
            rootMargin: '50px', // Start loading 50px before it enters
            threshold: 0.1
        });
        this.initializedComponents = new Set();
        this.scanForLazyComponents();
        this.endpoint = options.endpoint || `ws://${window.location.host}/live`;
        this.socket = null;
        this.components = new Map();
        this.syncToken = null; // Last successful update ID
        this.isReconnecting = false;
        this.init();
    }

    onReconnect() {
        this.isReconnecting = true;
        this.socket.send(JSON.stringify({
            type: 'recovery_sync',
            lastToken: this.syncToken,
            components: Array.from(this.components.keys())
        }));
    }

    patchComponent(id, html, newToken) {
        // Update the token on every successful server-side push
        if (newToken) this.syncToken = newToken;
        // ... standard patching logic
    }

    scanForLazyComponents() {
        document.querySelectorAll('.rn-lazy-load[data-lazy="true"]').forEach(el => {
            this.observer.observe(el);
        });
    }

    async onIntersect(entries) {
        for (const entry of entries) {
            if (entry.isIntersecting) {
                const el = entry.target;
                const componentId = el.getAttribute('rn-id');
                
                if (!this.initializedComponents.has(componentId)) {
                    await this.bootComponent(el);
                    this.observer.unobserve(el); // Only load once
                }
            }
        }
    }

    async bootComponent(el) {
        const id = el.getAttribute('rn-id');
        const name = el.getAttribute('rn-component');
        const stateRaw = el.querySelector('.rn-initial-state').innerHTML;
        
        // Ensure WebSocket is connected only when first component is needed
        if (!this.socket) await this.connect();


        // Capture initial count from the template provided by ViewServiceProvider [cite: 407]
        el._state = { count: parseInt(el.querySelector('.display')?.innerText || 0) || 0 };

        this.initializedComponents.add(id);
        
        // Signal the server that this component is now "Active"
        this.socket.send(JSON.stringify({
            type: 'mount',
            componentId: id,
            name: name,
            state: JSON.parse(stateRaw)
        }));
        
        this.bindEvents(el, id);
    }

    init() {
        this.socket = new WebSocket(this.endpoint);
        
        this.socket.onmessage = (event) => {
            const { type, componentId, html, state } = JSON.parse(event.data);
            
            if (type === 'patch') {
                this.patchComponent(componentId, html);
            }
        };

        // Scan DOM for initial components
       document.querySelectorAll('[rn-component]').forEach(el => {
            const id = el.getAttribute('rn-id');
            
            // Capture initial state from the DOM rendered by ViewServiceProvider [cite: 1867, 1871]
            const valueEl = el.querySelector('.rn-counter-value');
            const initialCount = valueEl ? parseInt(valueEl.innerText) : 0;
            
            // Initialize local state object for stateless round-trips
            el._state = { count: isNaN(initialCount) ? 0 : initialCount };

            this.components.set(id, el);
            this.bindEvents(el, id);
        });
    }

    /**
     * Bind clicks and inputs to WebSocket actions
     */
 bindEvents(el, componentId) {
        // Handle Clicks
        el.querySelectorAll('[rn-click]').forEach(trigger => {
           trigger.addEventListener('click', () => {
                const rawAction = trigger.getAttribute('rn-click');
                
                // Regex to match: method(arg1, arg2)
                const match = rawAction.match(/^([^(]+)(?:\((.*)\))?$/);
                if (!match) return;

                const action = match[1].trim();
                // Split parameters and attempt to parse as JSON (numbers, strings, booleans)
                const params = match[2] 
                    ? match[2].split(',').map(param => {
                        try { return JSON.parse(param.trim().replace(/'/g, '"')); }
                        catch (e) { return param.trim(); }
                    })
                    : [];

                this.sendAction(componentId, action, params); // 
            });
        });

        // NEW: Handle Two-Way Data Binding (rn-model)
        el.querySelectorAll('[rn-model]').forEach(input => {
            input.addEventListener('input', this.debounce((e) => {
                const property = input.getAttribute('rn-model');
                const value = e.target.value;

                // Optimistic UI: Update local state immediately
                this.components.get(componentId)._state[property] = value;

                this.socket.send(JSON.stringify({
                    type: 'sync',
                    componentId,
                    property,
                    value
                }));
            }, 150)); // 150ms debounce window
        });
    }

    debounce(fn, wait) {
        let timeout;
        return (...args) => {
            clearTimeout(timeout);
            timeout = setTimeout(() => fn.apply(this, args), wait);
        };
    }

    /**
     * Instantly updates the UI before the WebSocket round-trip.
     */
    applyOptimisticChange(el, rule) {
        const [targetSelector, property, value] = rule.split(':');
        const target = el.querySelector(targetSelector);
        
        if (target) {
            // Save current state for potential rollback
            target._previousValue = target[property]; 
            
            // Apply new value (e.g., hiding a button or incrementing a label)
            if (value === '++') target[property] = parseInt(target[property]) + 1;
            else target[property] = value;
        }
    }

    /**
     * Authoritative update from the server (Kernel/View Engine).
     */
    patchComponent(id, html) {
        const el = this.components.get(id);
        if (el) {
            // The server's RawView render is the "Source of Truth" [cite: 391]
            // It overwrites any optimistic guesses made by the client.
            el.innerHTML = html; 
            this.bindEvents(el, id); 
        }
    }

 sendAction(componentId, action, params = []) {
        const el = this.components.get(componentId);
        // Extract current count from the DOM to maintain state without a database [cite: 9384]
        const count = parseInt(el.querySelector('.rn-counter-value')?.innerText || 0);
        
        this.socket.send(JSON.stringify({
            type: 'action',
            componentId,
            name: el.getAttribute('rn-component'),
            action,
            params,
            state: { count } // Pass the state back to the server [cite: 9394]
        }));
    }

    /**
     * Patch the DOM using the fragment from RawView
     */
    patchComponent(id, html) {
        const el = this.components.get(id);
        if (el) {
            // Using a simple innerHTML replacement for this logic;
            // Production versions use an ultra-fast DOM diffing library.
            el.innerHTML = html; 
            this.bindEvents(el, id); // Re-bind new elements
        }
    }

    setupSocketListeners() {
        this.socket.onmessage = (event) => {
            const data = JSON.parse(event.data);

            if (data.type === 'heartbeat_refresh') {
                this.refreshActiveComponents(data.data);
            }
            // ...
        };
    }

    refreshActiveComponents(serverData) {
        this.components.forEach((el, id) => {
            // Only refresh if the component is in the viewport (Lazy Load check)
            if (this.initializedComponents.has(id)) {
                this.sendAction(id, '__refresh', [serverData]);
            }
        });
    }
}

console.log("🟢 RawNode Live Loaded");