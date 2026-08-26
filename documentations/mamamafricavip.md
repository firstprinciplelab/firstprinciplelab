Excellent choice. **mamaafricavip.com** is strong: short enough, premium-sounding, matches the “VIP” app branding we already use, and works well for both the public restaurant/bar website and the employee/admin POS system.

I would now organize the domain like this:

```txt
mamaafricavip.com          → public website / landing page
www.mamaafricavip.com      → redirect to mamaafricavip.com
app.mamaafricavip.com      → dashboard/admin/PWA
pos.mamaafricavip.com      → employee sales/POS screen
api.mamaafricavip.com      → RawNode API/backend if separated later
mg.mamaafricavip.com       → Mailgun sending domain
```

For the current RawNode app, the best immediate setup is probably:

```txt
app.mamaafricavip.com → your RawNode admin/POS app
mamaafricavip.com     → future public-facing site
```

That keeps the employee/admin system separate from the public restaurant site.

---

## DNS records to create

In your domain registrar/DNS provider, create records like this:

```txt
Type    Name    Value
A       @       YOUR_SERVER_IP
CNAME   www     mamaafricavip.com
A       app     YOUR_SERVER_IP
A       pos     YOUR_SERVER_IP
A       api     YOUR_SERVER_IP
```

If your host gives you a hostname instead of an IP, use `CNAME` records for `app`, `pos`, and `api`.

For Mailgun, I recommend using:

```txt
mg.mamaafricavip.com
```

as the Mailgun domain, not the root domain. Mailgun will give you specific DNS records for SPF, DKIM, MX, and tracking. Add exactly what Mailgun gives you.

---

## Update your `.env`

**File**: `.env`

**Anchor**: Locate this exact block:

```env
APP_URL=http://localhost:3000
RAWNODE_APP_URL=http://localhost:3000
```

**Action**: Replace it with:

**Payload**:

```env
APP_URL=https://app.mamaafricavip.com
RAWNODE_APP_URL=https://app.mamaafricavip.com
PUBLIC_SITE_URL=https://mamaafricavip.com
POS_APP_URL=https://pos.mamaafricavip.com
API_URL=https://api.mamaafricavip.com
```

---

## Update auth/session production settings

**File**: `.env`

**Anchor**: Locate this exact block:

```env
APP_ENV=development
```

**Action**: Replace it with:

**Payload**:

```env
APP_ENV=production
NODE_ENV=production
```

For local development, keep a separate `.env.local` or development file.

---

**File**: `.env`

**Anchor**: Locate this exact block:

```env
SESSION_SECRET=rawnode-dev-secret
```

**Action**: Replace it with:

**Payload**:

```env
SESSION_SECRET=replace_with_a_long_random_production_secret
SESSION_DOMAIN=.mamaafricavip.com
SESSION_SECURE=true
SESSION_SAME_SITE=lax
```

---

**File**: `.env`

**Anchor**: Locate this exact block:

```env
JWT_ISSUER=rawnode.local
JWT_AUDIENCE=rawnode-api
```

**Action**: Replace it with:

**Payload**:

```env
JWT_ISSUER=https://app.mamaafricavip.com
JWT_AUDIENCE=mama-africa-vip
```

---

## Update Mailgun to your new domain

Use a Mailgun sending subdomain:

```txt
mg.mamaafricavip.com
```

Then after Mailgun verifies it, update your `.env`.

**File**: `.env`

**Anchor**: Locate this exact block:

```env
MAILGUN_DOMAIN=rawnodejs.com
MAIL_FROM_ADDRESS=ericson.weah@rawnodejs.com
MAIL_FROM_NAME="Mama Africa VIP"
AUTH_MAIL_FROM=ericson.weah@rawnodejs.com
AUTH_MAIL_FROM_NAME="Mama Africa VIP"
```

**Action**: Replace it with:

**Payload**:

```env
MAILGUN_DOMAIN=mg.mamaafricavip.com
MAIL_FROM_ADDRESS=no-reply@mamaafricavip.com
MAIL_FROM_NAME="Mama Africa VIP"
AUTH_MAIL_FROM=no-reply@mamaafricavip.com
AUTH_MAIL_FROM_NAME="Mama Africa VIP"
```

Recommended business emails:

```txt
hello@mamaafricavip.com
support@mamaafricavip.com
orders@mamaafricavip.com
admin@mamaafricavip.com
no-reply@mamaafricavip.com
```

Use `no-reply@...` for system emails like verification/password reset, and `hello@...` for customer-facing contact.

---

## Update PWA branding

**File**: `public/manifest.json`

**Anchor**: Locate this exact block:

```json
{
```

**Action**: Replace the full manifest with:

**Payload**:

```json
{
  "name": "Mama Africa VIP",
  "short_name": "Mama Africa",
  "description": "Mama Africa Bar & Restaurant POS and management app.",
  "id": "https://app.mamaafricavip.com/",
  "start_url": "https://app.mamaafricavip.com/app-ecommerce-dashboard",
  "scope": "https://app.mamaafricavip.com/",
  "display": "standalone",
  "orientation": "portrait-primary",
  "theme_color": "#111111",
  "background_color": "#111111",
  "categories": ["business", "food", "productivity"],
  "icons": [
    {
      "src": "/assets/img/pwa/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any maskable"
    },
    {
      "src": "/assets/img/pwa/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any maskable"
    }
  ]
}
```

---

## Recommended production routing

Once DNS is live, use this routing strategy:

```txt
https://mamaafricavip.com
  → public marketing site, menu, location, contact, events

https://app.mamaafricavip.com
  → login, admin dashboard, products, orders, users, analytics

https://pos.mamaafricavip.com
  → direct employee selling screen /app-sales-create

https://api.mamaafricavip.com
  → optional future API split
```

In the short term, all subdomains can point to the same RawNode server. Later, we can split them by host.

---

## Best redirect rules

Set these redirects:

```txt
http://mamaafricavip.com       → https://mamaafricavip.com
http://www.mamaafricavip.com   → https://mamaafricavip.com
https://www.mamaafricavip.com  → https://mamaafricavip.com

http://app.mamaafricavip.com   → https://app.mamaafricavip.com
http://pos.mamaafricavip.com   → https://pos.mamaafricavip.com
```

After HTTPS is stable, enable HSTS.

---

## Immediate launch checklist

1. Point DNS records to the server.
2. Install SSL certificates for:

   ```txt
   mamaafricavip.com
   www.mamaafricavip.com
   app.mamaafricavip.com
   pos.mamaafricavip.com
   api.mamaafricavip.com
   ```
3. Update `.env` production URLs.
4. Verify Mailgun domain `mg.mamaafricavip.com`.
5. Switch system email sender to `no-reply@mamaafricavip.com`.
6. Update PWA manifest.
7. Clear/update service worker cache.
8. Test:

   ```txt
   /auth-login-cover
   /app-ecommerce-dashboard
   /app-sales-create
   /app-ecommerce-order-list
   /app-ecommerce-product-list
   /app-ecommerce-category-list
   ```
9. Install the PWA on a phone/tablet and test offline order queueing.
10. Rotate any old secrets that were pasted during development before production.

The domain is a great fit. I’d brand the whole system as:

```txt
Mama Africa VIP
mamaafricavip.com
```

and the employee/admin app as:

```txt
app.mamaafricavip.com
```
