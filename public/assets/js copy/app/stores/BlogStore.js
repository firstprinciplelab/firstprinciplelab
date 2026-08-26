import { createCache } from "#create-cache.js";

const blogCache = createCache({
    persist: true,
    persistKey: 'blog',
    ttl: 0
});

if (blogCache.get('data') === undefined) {
    blogCache.set('data', []);
}

export const BlogStore = {
    data: blogCache.select('data'),

    add(item) {
        const current = blogCache.get('data') || [];
        blogCache.set('data', [...current, item]);
    },
    
    clear() {
        blogCache.set('data', []);
    }
};