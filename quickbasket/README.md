🛒 QuickBasket
A full-stack quick-commerce web application for browsing products, managing carts, placing orders, and coordinating order fulfillment between customers, administrators, and delivery partners.
Built with Next.js, React, TypeScript, Node.js, Express, and MongoDB.

✨ Project Highlights
- Customer experience: product browsing, category filtering, registration, login, cart, checkout, order history, profile, and saved addresses.
- Admin dashboard: manage products, categories, inventory, customers, orders, and delivery partners.
- Delivery workflow: delivery partners can view assigned orders, update delivery status, and optionally share their live location.
- Order tracking: customers can view order progress and the latest available delivery-partner location.
- Order chat: customers and the currently assigned delivery partner can communicate about an order.
- Security: HTTP-only JWT cookies, server-side role authorization, request validation, and ownership checks.
- Testing: MongoDB-backed backend API integration tests.
🧰 Technology Stack
Layer	Technologies
Frontend	Next.js App Router, React, TypeScript, CSS
Backend	Node.js, Express
Database	MongoDB, Mongoose
Authentication	JWT in HTTP-only cookies
Real-time communication	Socket.IO
Testing	Backend API integration tests


🗂️ Project Structure
quickbasket/
├── frontend/
│   ├── app/             # App Router pages and layouts
│   ├── components/      # Reusable UI components
│   ├── constants/       # Storefront and delivery constants
│   ├── context/         # Authentication and cart state
│   ├── hooks/           # Shared React hooks
│   ├── services/        # Typed API requests
│   └── types/           # TypeScript types
│
└── backend/
    ├── controllers/     # Request controllers
    ├── middleware/      # Authentication, roles and validation
    ├── models/          # MongoDB/Mongoose schemas
    ├── routes/          # API routes
    ├── socket/          # Authenticated Socket.IO events
    ├── scripts/         # Admin setup and development seed scripts
    ├── tests/           # API integration tests
    ├── utils/           # Shared backend utilities
    ├── app.js           # Express application
    └── server.js        # Server and database startup
👥 User Roles
🧑 Customer
- Register, sign in, and manage a profile.
- Browse products and active categories.
- Add products to a cart and update quantities.
- Save and manage delivery addresses.
- Place orders and view order history.
- Track eligible orders and communicate with the assigned delivery partner.
- Cancel an order while it is in an eligible pre-dispatch status.
🛠️ Administrator
- View dashboard statistics and order activity.
- Create, update, and delete products and categories.
- Monitor and update inventory.
- View and manage customers.
- Review orders and update fulfillment status.
- Assign or reassign eligible orders to active delivery partners.
🛵 Delivery Partner
- View assigned orders and delivery dashboard information.
- Open an assigned order and update its delivery status.
- Start and stop consent-based location sharing for an active delivery.
- Chat with the customer for the currently assigned order.
🔐 Authentication & Security
- Registration creates customer accounts; public registration cannot assign an admin or delivery-partner role.
- Login uses a JWT stored in an HTTP-only cookie.
- Protected API requests load the active user and role from MongoDB.
- Server-side middleware enforces authentication, role permissions, and resource ownership.
- Frontend route guards support navigation UX; the API remains responsible for authorization.
- Password changes invalidate the current session.
- Browser write requests are checked against the configured CLIENT_URL origin allowlist.
📦 Main Application Areas
Area	Routes
Storefront	/
Customer authentication	/login, /register
Shopping	/cart, /checkout, /order-success/:orderId
Customer orders	/orders, /orders/:orderId/tracking
Customer account	/account, /account/profile, /account/addresses
Admin	/admin/dashboard, /admin/products, /admin/categories, /admin/inventory, /admin/customers, /admin/orders, /admin/delivery-partners
Delivery partner	/delivery/dashboard, /delivery/orders, /delivery/orders/:orderId


🧾 Order & Inventory Workflow
1. A customer adds products to their cart.
2. At checkout, the backend uses the customer's saved address and database cart.
3. Product prices and totals are calculated from current database records; client-submitted prices are not trusted.
4. The backend creates an order with a snapshot of the delivery address and ordered products.
5. Known inventory quantities are reserved using conditional stock updates.
6. An administrator assigns an eligible order to an active delivery partner.
7. The delivery partner updates the fulfillment status and records recipient acknowledgment before the order is marked delivered.
Order fulfillment status and payment status are separate. Checkout currently creates orders with pending payment status; online payment processing is not included.
📍 Delivery Tracking & Order Chat
- Delivery partners must explicitly start location sharing from an active order.
- The browser requests geolocation permission; sharing can be stopped at any time.
- The customer tracking page is restricted to the order owner and polls while the page is visible.
- The backend stores the latest location for an order and removes it when sharing stops, an order is cancelled, reassigned, or delivered.
- Customers and the currently assigned delivery partner can use the order chat.
- Chat history is stored in MongoDB; Socket.IO handles live message events.
- Admin accounts do not have order-chat access.
🚀 Run QuickBasket Locally
1. Prerequisites
Install:
- Node.js 20 or later
- MongoDB locally, or a MongoDB Atlas database
2. Configure the backend
From the quickbasket/ project directory, copy:
Copy-Item backend/.env.example backend/.env
Set the required values in backend/.env:
MONGODB_URI=your_mongodb_connection_string
CLIENT_URL=http://localhost:3000
JWT_SECRET=your_private_random_secret_at_least_32_characters
Optional settings include DELIVERY_CHARGE and delivery-location thresholds. Keep secrets in .env; do not commit populated environment files.

To generate a secure random JWT secret:
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
3. Configure the frontend
Copy-Item frontend/.env.example frontend/.env.local
Set NEXT_PUBLIC_API_URL in frontend/.env.local if the backend API is hosted somewhere other than http://localhost:5000. Keep the public delivery-location interval and distance settings aligned with the backend values.
4. Install dependencies
Run these commands from the quickbasket/ project directory:
npm install
npm install --prefix frontend
npm install --prefix backend
5. Start the application
npm run dev
Default local addresses:
- Frontend: http://localhost:3000
- Backend health endpoint: http://localhost:5000/api/health
👑 Create the First Admin Account
Public registration always creates a customer account. Create the first administrator from a trusted terminal after configuring the backend environment.

Run from the quickbasket/ project directory:
$env:ADMIN_NAME = "QuickBasket Admin"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "Use-A-Unique-Strong-Password1"

npm run create-admin --prefix backend

Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
The script refuses to overwrite an existing account. Use a unique, strong password and never commit credentials.
🧪 Run Checks
Backend integration tests
Make sure MongoDB is reachable and the backend environment is configured:
npm test --prefix backend
Frontend TypeScript and production build checks
Push-Location frontend
npx tsc --noEmit
npm run build
Pop-Location
⚙️ Useful Configuration
Variable	Purpose
MONGODB_URI	MongoDB connection string
CLIENT_URL	Allowed frontend origin(s), comma-separated
JWT_SECRET	Private signing secret for authentication
DELIVERY_CHARGE	Delivery charge; defaults to 0
LOW_STOCK_THRESHOLD	Low-stock alert threshold; defaults to 10
DELIVERY_LOCATION_UPDATE_INTERVAL_MS	Backend location update interval
DELIVERY_LOCATION_MIN_DISTANCE_METERS	Minimum movement before a location update
DELIVERY_LOCATION_RETENTION_MINUTES	Location data retention period


The documented backend defaults for delivery location sharing are 15 seconds, 50 metres, and 15 minutes. The frontend's corresponding public interval and distance settings should match the backend.
⚠️ Current Scope & Limitations
This project is a working quick-commerce demo, with the following features intentionally outside the current implementation:
- Online payment gateway integration is not included; checkout orders remain pending payment.
- Email verification delivery and Google OAuth are not configured.
- Product image upload is not implemented.
- A map provider, route visualization, and estimated arrival time are not configured.
- Delivery assignment is performed by an administrator; automatic assignment is not implemented.
- Customer tracking uses visible-page polling rather than socket-based live location updates.
- Sample products are available as a storefront fallback when the API is unavailable.
📌 Notes
- Keep .env and .env.local files private.
- Do not commit passwords, database credentials, JWT secrets, or other private configuration.
- For production deployment, configure shared rate-limit storage and a shared Socket.IO adapter before running multiple API instances.
- Ensure the required MongoDB indexes exist before enabling delivery location sharing and chat in production.
📄 License
Add a license before distributing or reusing this project publicly.
