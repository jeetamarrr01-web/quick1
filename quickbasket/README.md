
# 🛒 QuickBasket
### Your Everyday Essentials, Delivered Faster!

<p align="center">
  <strong>A Full-Stack Quick Commerce Web Application</strong><br/>
  Shop Smart • Order Fast • Track Easily
</p>

---

## 🌟 About The Project

**QuickBasket** is a modern full-stack quick-commerce web application designed to make online grocery and product shopping simple, convenient, and efficient.

Customers can browse products, manage their shopping cart, place orders, track deliveries, and communicate with delivery partners. Administrators can manage products, inventory, customers, orders, and delivery partners through a dedicated dashboard.

The platform provides three main user roles: **Customer, Admin, and Delivery Partner**, each with dedicated features and access permissions.

---

## 🚀 Key Features

### 🛍️ Customer Features
- User Registration and Secure Login
- Browse Products and Categories
- Add Products to Shopping Cart
- Update Product Quantities
- Secure Checkout Process
- Manage Profile and Delivery Addresses
- View Order History
- Track Order Status
- Cancel Eligible Orders
- Chat with Assigned Delivery Partner

### 🛠️ Admin Features
- Admin Dashboard with Statistics
- Add, Edit and Delete Products
- Manage Product Categories
- Inventory and Stock Management
- Manage Customer Accounts
- View and Manage All Orders
- Assign Delivery Partners
- Manage Delivery Partner Accounts
- Monitor Low-Stock Products

### 🛵 Delivery Partner Features
- Dedicated Delivery Dashboard
- View Assigned Orders
- Access Order Details
- Update Delivery Status
- Share Live Delivery Location with Consent
- Communicate with Customers through Order Chat

---

## 💻 Technology Stack

| Technology | Purpose |
|---|---|
| Next.js | Frontend Framework |
| React.js | User Interface |
| TypeScript | Type Safety |
| CSS | Styling and Responsive Design |
| Node.js | Backend Runtime |
| Express.js | REST API |
| MongoDB | Database |
| Mongoose | Database Modeling |
| JWT | Authentication |
| Socket.IO | Real-Time Order Chat |
| Git & GitHub | Version Control |

---

## 📁 Project Structure

```text
QuickBasket/
│
└── quickbasket/
    │
    ├── frontend/
    │   ├── app/
    │   ├── components/
    │   ├── constants/
    │   ├── context/
    │   ├── hooks/
    │   ├── services/
    │   └── types/
    │
    ├── backend/
    │   ├── controllers/
    │   ├── middleware/
    │   ├── models/
    │   ├── routes/
    │   ├── scripts/
    │   ├── socket/
    │   ├── tests/
    │   ├── utils/
    │   ├── app.js
    │   └── server.js
    │
    ├── package.json
    └── README.md
```

---

## 🔐 Authentication & Security

QuickBasket uses secure authentication and role-based authorization.

- JWT-based authentication.
- HTTP-only cookies for session security.
- Protected routes for authenticated users.
- Role-based access for Customer, Admin and Delivery Partner.
- Server-side authorization and ownership checks.
- Password update functionality.
- Input validation and trusted-origin checks.

---

## 📦 How Order Processing Works

1. Customer browses products.
2. Customer adds products to the cart.
3. Customer selects a saved delivery address.
4. Customer places an order through checkout.
5. Backend validates product prices and available inventory.
6. Admin reviews the order and assigns an eligible delivery partner.
7. Delivery partner processes the assigned order.
8. Customer tracks order progress.
9. Delivery partner completes delivery and records recipient acknowledgment.

---

## 📍 Order Tracking & Communication

QuickBasket provides order tracking and communication features.

- Customers can view their order status.
- Delivery partners can share their location after giving browser permission.
- Customers can view the latest available delivery location.
- Customers and currently assigned delivery partners can communicate through order chat.
- Location sharing can be stopped at any time.

---

## ⚙️ Installation & Setup

Follow these steps to run QuickBasket on your computer.

### 1. Install Requirements

Install the following:

- Node.js 20 or later
- MongoDB or MongoDB Atlas
- Visual Studio Code (recommended)

### 2. Clone the Repository

```bash
git clone https://github.com/jeetamarrr01-web/quick1.git
```

### 3. Open the Project Folder

```bash
cd quick1/quickbasket
```

### 4. Configure Backend Environment

Copy the example environment file:

```powershell
Copy-Item backend/.env.example backend/.env
```

Add your MongoDB connection string and private JWT secret in `backend/.env`.

Example:

```env
MONGODB_URI=your_mongodb_connection_string
CLIENT_URL=http://localhost:3000
JWT_SECRET=your_private_secret_key
```

### 5. Configure Frontend Environment

```powershell
Copy-Item frontend/.env.example frontend/.env.local
```

Configure `NEXT_PUBLIC_API_URL` if your backend API is running at a different address.

### 6. Install Dependencies

Run these commands from the `quickbasket` folder:

```bash
npm install
npm install --prefix frontend
npm install --prefix backend
```

### 7. Start QuickBasket

```bash
npm run dev
```

---

## 🌐 Local Application URLs

| Service | URL |
|---|---|
| Frontend Website | http://localhost:3000 |
| Backend API Health | http://localhost:5000/api/health |

---

## 👑 Create Admin Account

The first administrator must be created through the trusted backend setup script.

Run from the `quickbasket` directory:

```powershell
$env:ADMIN_NAME = "QuickBasket Admin"
$env:ADMIN_EMAIL = "admin@example.com"
$env:ADMIN_PASSWORD = "Use-A-Unique-Strong-Password1"

npm run create-admin --prefix backend

Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
```

Use your own strong password. Never upload credentials or populated `.env` files to GitHub.

---

## 🧪 Testing

### Backend Tests

Make sure MongoDB is running and configured.

```bash
npm test --prefix backend
```

### Frontend TypeScript Check

```bash
cd frontend
npx tsc --noEmit
```

### Frontend Production Build

```bash
npm run build
```

---

## ⚠️ Current Project Limitations

The following features are not currently implemented:

- Online payment gateway integration.
- Google OAuth login.
- Email verification delivery.
- Product image upload.
- Map provider and route visualization.
- Estimated delivery arrival time.
- Automatic delivery partner assignment.
- Socket-based live location updates.

Checkout currently creates orders with pending payment status. Administrators manually assign eligible orders to active delivery partners.

---

## 🎯 Project Objective

The main objective of QuickBasket is to demonstrate a complete quick-commerce workflow through a modern web application.

It brings together online shopping, secure authentication, inventory management, order processing, delivery coordination, and customer communication in one platform.

---

## 👨‍💻 Project Information

**Project Name:** QuickBasket  
**Project Type:** Full-Stack Web Application  
**Architecture:** Frontend + Backend + Database  
**Frontend:** Next.js, React, TypeScript  
**Backend:** Node.js, Express.js  
**Database:** MongoDB  

---

<p align="center">
  <strong>🛒 QuickBasket — Shop Smart. Live Easy.</strong><br/>
  <em>Thank you for visiting this project!</em>
</p>
