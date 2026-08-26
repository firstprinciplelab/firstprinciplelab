export function UserCard({ el, props, store }) {
    console.log("⚡ UserCard Hydrated", props);

    // 1. Setup Local Reactive State
    // We check if global store has data, otherwise use props
    // In a real app, 'user' variable comes from PHP's __RAW_STATE__ via the 'store' proxy

    // Let's assume our Store/Cache system gives us a reactive proxy for the user
    // (Simulating a simple reactive object for this demo)
    const state = {
        isFollowing: props.user?.is_following || false,
        followers: props.user?.followers || 0
    };

    // 2. Cache DOM Elements
    const btn = el.querySelector('#follow-btn');
    const countSpan = el.querySelector('[r-bind\\:text="followers"]'); // Manual binding if not using Adapter

    // 3. UI Helper: Update Button State
    const renderButton = () => {
        if (state.isFollowing) {
            btn.textContent = "Unfollow";
            btn.className = "px-4 py-2 rounded-full font-semibold bg-gray-200 text-gray-800 hover:bg-gray-300";
        } else {
            btn.textContent = "Follow";
            btn.className = "px-4 py-2 rounded-full font-semibold bg-blue-600 text-white hover:bg-blue-700";
        }
    };

    // 4. Initial Render (Ensure JS state matches Server HTML)
    renderButton();

    // 5. Interaction Handler
    btn.onclick = async () => {
        // A. Optimistic Update (Instant feedback)
        state.isFollowing = !state.isFollowing;
        state.followers += state.isFollowing ? 1 : -1;

        // Update DOM
        renderButton();
        if(countSpan) countSpan.textContent = state.followers.toLocaleString();

        // B. Network Request (Background)
        try {
            // Mock API Call
            console.log(`[API] ${state.isFollowing ? 'Following' : 'Unfollowing'} user...`);
            // await fetch('/api/user/follow', { method: 'POST' ... })
        } catch (err) {
            // Revert on error
            console.error("Follow failed", err);
            state.isFollowing = !state.isFollowing;
            state.followers += state.isFollowing ? 1 : -1;
            renderButton();
            if(countSpan) countSpan.textContent = state.followers.toLocaleString();
            alert("Something went wrong!");
        }
    };

    // 6. Cleanup (Required for SPA navigation)
    return () => {
        console.log("♻ Cleaning up UserCard listeners...");
        btn.onclick = null;
    };
}
