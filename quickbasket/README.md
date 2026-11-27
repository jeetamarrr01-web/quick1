# QuickBasket — quick-commerce demo

A Blinkit-inspired grocery delivery demo with an original brand/UI.

## Stack
- Frontend: Next.js App Router, React, TypeScript, CSS
- Backend: Node.js, Express, Mongoose
- Database: MongoDB

## Current architecture

```text
quickbasket/
├── frontend/
│   ├── app/                 # App Router pages, root layout, global styles
│   ├── components/          # Shared UI and auth controls/route guard
│   ├── constants/           # Shared storefront and delivery settings
│   ├── context/             # Browser session, user, and cart state
│   ├── hooks/               # Shared state hooks
│   ├── services/            # Typed HTTP requests to the API
│   └── types/               # Shared storefront and order types
└── backend/
    ├── controllers/         # Authentication handlers
    ├── middleware/          # JWT authentication, roles, validation, origin checks
    ├── models/              # Mongoose User, Product, Category, Cart, Order, location, and Message schemas
    ├── routes/              # Auth, catalog, customer cart/orders, admin, delivery, chat history
    ├── socket/              # Authenticated Socket.IO chat events
    ├── scripts/             # Protected first-admin bootstrap
    ├── tests/               # MongoDB-backed API integration tests
    ├── utils/               # Auth, pricing, cancellation, and tracking helpers
    ├── app.js                # Configured Express application
    └── server.js            # Express app, database connection, demo seed
```

The storefront retains `/` and adds `/cart`, `/checkout`,
`/order-success/:orderId`, `/login`, `/register`, `/orders`,
`/admin/dashboard`, `/admin/products`, `/admin/categories`, `/admin/inventory`,
`/admin/customers`, `/admin/orders`, `/admin/delivery-partners`, and
`/delivery/dashboard`. Delivery partners also use `/delivery/orders` and
`/delivery/orders/:orderId`. Customers can track an order at
`/orders/:orderId/tracking`. Customer accounts add `/account`, `/account/profile`,
and `/account/addresses`. Authentication uses a JWT in an
HTTP-only cookie; server-side middleware loads the active user and role from
MongoDB on protected requests. Client-side route guards are for navigation UX;
the API performs the actual authorization.

## Authentication and API

Public auth endpoints:

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`
- `GET /api/auth/me`, `PATCH /api/auth/profile`, `PATCH /api/auth/password`

Customer endpoints:

- `GET /api/products`, `GET /api/products/:id`
- `GET /api/categories` (active storefront categories)
- `GET /api/account` (current customer profile and saved addresses)
- `GET|POST /api/account/addresses`
- `PATCH|DELETE /api/account/addresses/:addressId`
- `PATCH /api/account/addresses/:addressId/default`
- `GET|DELETE /api/cart`
- `POST /api/cart/items`, `PATCH|DELETE /api/cart/items/:productId`
- `POST /api/cart/merge` (validated guest-cart merge)
- `POST /api/orders`, `GET /api/orders/my-orders`, `GET /api/orders/mine`
- `GET /api/orders/:orderId` (only the owning customer)
- `GET /api/orders/:orderId/tracking` (owning customer; current status and any active delivery location)
- `PATCH /api/orders/:orderId/cancel` (optional `{ "reason": "..." }`)

Address APIs are restricted to the authenticated customer and only operate on
their embedded address records. Addresses validate Indian 10-digit mobile
numbers and six-digit PIN codes. The first saved address becomes the default;
deleting the default promotes the most recently saved remaining address.
Checkout requires a saved `addressId` owned by the signed-in customer and uses
the customer's database cart; submitted product prices, item names, and totals
are not accepted. Orders store delivery-address and product snapshots, and
preserve subtotal, discount, delivery charge, total, and pending payment status.
Repeated checkout submissions with the same per-attempt key return the existing
order. Known inventory is reserved with conditional atomic stock decrements and
restored when order creation fails. Products without a recorded quantity retain
availability-only behavior because no numeric stock can be reserved for them.
Customer order history is paginated newest-first. Only pending, confirmed,
assigned, picking, and ready orders can be cancelled; dispatch begins at
`picked_up`, after which customer cancellation is rejected. Cancellation is
ownership-checked and idempotent, stores its timestamp, previous status, and
optional reason, and restores only inventory marked as reserved by checkout.
Order status changes are recorded with their actual timestamps for the detail
timeline. Older orders without status history still show their available
creation time and current status without fabricated milestone dates.

Guest carts persist in browser local storage and merge into the authenticated
customer's cart after sign-in. Account carts are stored in MongoDB, isolated by
customer, and repriced from current product records on every API read. Set
`DELIVERY_CHARGE` in the backend environment to a non-negative amount; it
defaults to zero.

Profile name, phone, and HTTPS avatar URL can be edited. Email remains
read-only until an email-verification flow is available. Password updates use
the existing authenticated password-change endpoint and invalidate the current
session.

Admin-only endpoints:

- `GET /api/admin/dashboard` (MongoDB-backed counts, paid revenue, order activity, and stock alerts)
- `GET|POST /api/admin/products`, `GET|PATCH|DELETE /api/admin/products/:id`
- `GET|POST /api/admin/categories`, `PATCH|DELETE /api/admin/categories/:id`
- `GET /api/admin/inventory`, `GET /api/admin/inventory/summary`, `PATCH /api/admin/inventory/:id`
- `GET /api/admin/customers`, `GET /api/admin/customers/:id`, `GET /api/admin/customers/:id/orders`, `PATCH /api/admin/customers/:id`
- `GET /api/admin/orders`, `GET /api/admin/orders/:id`, `PATCH /api/admin/orders/:id`
- `GET /api/admin/delivery-partners`, `PATCH /api/admin/delivery-partners/:id`
- `GET /api/admin/users`, `PATCH /api/admin/users/:id` (existing account administration)

All `/api/admin/*` endpoints require an authenticated admin role on the server.
List endpoints accept `search`, `page`, and `limit` parameters and return
pagination metadata. `LOW_STOCK_THRESHOLD` configures low-stock alerts (default
10 units). Product stock must be a non-negative integer. Category names cannot
be changed or removed while products still use them.

Order fulfillment status and payment status are separate fields. Revenue
analytics sum only orders whose `paymentStatus` is `paid`; checkout currently
creates pending-payment orders and no payment integration is included, so
revenue can correctly remain zero. Sample products seeded into an empty
database start with 30 units; existing products without recorded quantity are
shown as unknown rather than inventing stock.

Delivery-partner endpoints:

- `GET /api/delivery/dashboard` (partner-only counts and five recent assignments)
- `GET /api/delivery/orders?page=&limit=&status=` (partner-owned, newest-first pages)
- `GET /api/delivery/orders/:orderId` (partner-owned order snapshot)
- `PATCH /api/delivery/orders/:orderId/status`
- `POST /api/delivery/location` (consented location update for the partner's active assignment)
- `DELETE /api/delivery/location/:orderId` (stop sharing and remove the saved location)
- `GET /api/delivery/orders/:orderId/location` (assigned partner or admin)
- `GET /api/delivery/assignments`
- `PATCH /api/delivery/assignments/:orderId/status`

The original `/assignments` API paths remain available for compatibility.
Admins assign or reassign only before dispatch, from confirmed/assigned/ready
orders, and only to active delivery partners. Assignment moves an eligible order
to `assigned`. Delivery status updates are atomic and owner-scoped; the partner
workflow moves assigned orders out for delivery, then records recipient
acknowledgment before setting `deliveredAt`. The acknowledgment is a delivery
partner attestation, not an OTP or customer signature. Delivery statistics are
computed from assigned orders (completed-today uses UTC); read APIs use limited
projections, pagination, and a delivery-partner/creation-time index.
For an existing database, verify that this compound index is present before
dropping the older single-field `deliveryPartner_1` index, if it remains.

Delivery partners must explicitly start location sharing from an active
delivery's detail page; the browser asks for geolocation permission and sharing
can be stopped at any time. The customer tracking page is owner-only and polls
only while visible. The service stores only the latest location per order,
deletes it on stop, cancellation, reassignment, or delivery completion, and has
a TTL expiry as a cleanup fallback. Tracking responses are private and
uncached; terminal orders never return coordinates. No map provider, route, or
arrival-time estimate is configured, so the customer sees the real reported
coordinates and their timestamp instead.
MongoDB stores one current location document per order, with a unique order
index and an expiry index. `Order.assignmentHistory` keeps the ten most recent
admin assignment changes. If automatic Mongoose index creation is disabled in
production, create these indexes as part of deployment before enabling sharing.

## Order chat

Customers and the currently assigned delivery partner can open an order
conversation from the customer tracking page or delivery-order details. The
chat panel and Socket.IO client are loaded only after opening a conversation;
order history remains available through the HTTP API if the socket is offline.
The existing HTTP-only session cookie authenticates both transports, and the
socket handshake must have an `Origin` listed in `CLIENT_URL`. Admin accounts
do not have chat access. A delivered or cancelled order remains readable, but
the server rejects new messages.

Chat history is stored in the separate `Message` collection. The schema indexes
the order/time history, delivery-partner-specific history, recipient unread
lookups, and unique sender/client-message IDs for safe retries. On a
reassignment, the customer retains the order's historical messages while a new
delivery partner sees only messages addressed to their assignment. For
production databases with automatic Mongoose index creation disabled, create
the declared `Message` indexes before deploying the chat endpoints.

Chat HTTP endpoints (authenticated customer or delivery partner):

- `GET /api/chat/orders/:orderId/messages?limit=30&before=:messageId` (private, cursor-paginated history; limit 1–50)
- `GET /api/chat/unread-count` (private unread totals grouped by order)

Socket events use the existing API host at the default `/socket.io` path. The
client must join an authorized order before sending or recording receipts:

- `chat:join` with `{ "orderId": "..." }`; acknowledgement includes `chatOpen`.
- `chat:leave` with `{ "orderId": "..." }`.
- `message:send` with `{ "orderId": "...", "text": "...", "clientMessageId": "<uuid>" }`; the server derives sender, role, and recipient from the authenticated session and current assignment.
- `message:new` broadcasts the saved, minimal message record to currently authorized sockets in that order.
- `message:delivered` and `message:read` accept `{ "orderId": "...", "messageIds": ["..."] }`; status is recorded only for messages addressed to that user.
- `message:status` reports recorded delivery/read timestamps; `chat:error` reports rejected operations.

Messages are limited to 1,000 characters, 20 sends per user per minute, and
120 incoming events per socket per minute. Message reads are paginated and
private responses are never cached. The socket server shares the backend's one
HTTP server and shuts down with it. Its default Socket.IO room adapter and
in-memory message-rate limiter are single-instance; use a shared adapter and
shared rate-limit storage before horizontally scaling the API.

Configure `DELIVERY_LOCATION_UPDATE_INTERVAL_MS` (5,000–300,000 ms),
`DELIVERY_LOCATION_MIN_DISTANCE_METERS` (5–1,000 m), and
`DELIVERY_LOCATION_RETENTION_MINUTES` (5–60 min) in the backend environment.
Set the corresponding `NEXT_PUBLIC_DELIVERY_LOCATION_UPDATE_INTERVAL_MS` and
`NEXT_PUBLIC_DELIVERY_LOCATION_MIN_DISTANCE_METERS` values in the frontend
environment to the same interval and distance thresholds. Defaults are 15
seconds, 50 metres, and 15 minutes.

`CLIENT_URL` is an exact CORS/origin allowlist; multiple origins can be
comma-separated. Browser write requests must send an allowed `Origin`. The
authentication limiter defaults to 10 attempts per IP per 15 minutes and uses
an in-memory store; production deployments with multiple API instances should
configure a shared rate-limit store before scaling out.

## Run locally

1. Install Node.js 20+ and MongoDB (local) or create a MongoDB Atlas database.
2. Copy `backend/.env.example` to `backend/.env`. Set `MONGODB_URI`,
   `CLIENT_URL`, and a private random `JWT_SECRET` of at least 32 characters.
   Optionally set `DELIVERY_CHARGE` (default `0`) and the delivery-location
   thresholds described above.
   Generate one with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`.
3. Copy `frontend/.env.example` to `frontend/.env.local`. Set
   `NEXT_PUBLIC_API_URL` to the API's public URL when it is not
   `http://localhost:5000`; keep the public location thresholds aligned with
   the backend settings.
4. From the project root run `npm install`, `npm install --prefix frontend`,
   and `npm install --prefix backend`.
5. Run `npm run dev` from the `quickbasket/` project root.
6. Frontend: http://localhost:3000 · API: http://localhost:5000/api/health

### Create the first admin

Public registration always creates a `customer`; it cannot accept a role.
Create the first administrator from a trusted terminal after configuring the
backend environment:

```powershell
$env:ADMIN_NAME = "QuickBasket Admin"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "Use-A-Unique-Strong-Password1"
npm run create-admin --prefix backend
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

The script refuses to overwrite an existing account. Do not commit credentials
or a populated `.env` file.

### Authentication checks

Run the API integration suite with a reachable MongoDB instance:

```powershell
npm test --prefix backend
```

Run frontend checks:

```powershell
Push-Location frontend
npx tsc --noEmit
npm run build
Pop-Location
```

## Current limitations

- Email verification is represented by `isEmailVerified`, but no email delivery
  or verification flow is configured; accounts can sign in before verification.
- Google OAuth is not configured, so no nonfunctional Google sign-in option is
  shown.
- Payment, image uploads, map visualization, socket-based live updates, and
  automated delivery assignment are not implemented. Admins assign orders to
  delivery partners; customer tracking uses visible-tab polling.
- Online payment is not implemented; checkout records payment as pending.
- Orders created before customer accounts existed have no `customerId` and
  therefore do not appear in a customer's private order history.
- The CSS design system remains dependency-free; Tailwind is not installed.

The storefront has sample products built in as a fallback if the API is
unavailable. The backend seeds sample products automatically when the product
collection is empty. Checkout creates an order record; payment integration is
intentionally not included in this demo.
