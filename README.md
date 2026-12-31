# <img src="./src/assets/healora-icon.png" alt="Healora" width="32" align="absmiddle" /> Healora Backend — Smart Healthcare API

RESTful backend API powering Healora — an AI-enabled healthcare platform for smart appointment booking, real-time slot reservation, doctor discovery, payments, prescriptions, and role-based healthcare management.

- 🔗 **Live API:** https://healora-api.vercel.app
- 🔗 **Live App:** https://healora-smart-healthcare.vercel.app
- 🔗 **Frontend Repository:** https://github.com/Rakib383/Healora-Frontend

## ✨ Key Features

- **AI Healthcare Assistant (RAG):** Natural-language doctor discovery using Gemini embeddings (`pgvector` similarity search) and OpenRouter LLM responses.
- **Smart Appointment Booking & Slot Locking:** Real-time temporary slot holds via Redis, automatic unpaid-appointment cleanup via cron jobs, and conflict-safe booking.
- **Payments & PDF Invoices:** Stripe Checkout integration with webhook/session verification, automatic PDF invoice generation, Cloudinary storage, and email receipts.
- **Prescriptions & Medical Records:** Digital prescription generation with branded PDF export, patient health profiles, medical reports, and doctor reviews.
- **Role-Based Operations:** Dedicated workflows for Patients, Doctors, Admins, and Super Admins, including staff onboarding emails and dashboard analytics.

## 🔐 Authentication & Security

- Email/password authentication with 2-minute OTP email verification via Better Auth.
- Cross-domain Google OAuth with one-time Redis code exchange.
- JWT access & refresh tokens stored in `HttpOnly` cookies with automatic token refresh.
- Role-based access control (`PATIENT`, `DOCTOR`, `ADMIN`, `SUPER_ADMIN`).
- Forced password-reset flow for newly onboarded doctors and admins.

## 🧰 Tech Stack

| Category | Technologies |
| :--- | :--- |
| Runtime & Framework | Node.js, Express 5, TypeScript |
| Database & ORM | PostgreSQL (`pgvector`), Prisma 7 |
| Caching & Locking | Redis |
| Authentication | Better Auth, JWT, Google OAuth |
| AI / RAG | Google Gemini Embeddings (`@google/genai`), OpenRouter |
| Payments & Media | Stripe, Cloudinary, PDFKit, Nodemailer |
| Validation | Zod |
| Package Manager | pnpm |

## 📡 API Modules (`/api/v1`)

| Route | Purpose |
| :--- | :--- |
| `/auth` | Registration, OTP verification, login, Google OAuth, password reset, token refresh |
| `/users`, `/patients`, `/doctors`, `/admins` | User & role profile management |
| `/specialties` | Medical specialties CRUD |
| `/schedules`, `/doctor-schedules` | Time slots & doctor availability |
| `/appointments` | Booking, temporary slot holds, status updates |
| `/payment` | Stripe Checkout verification, payment history & webhook (`/webhook`) |
| `/prescriptions`, `/reviews` | Digital prescriptions (PDF) & doctor reviews |
| `/rag` | AI assistant chat & doctor embedding indexing |
| `/stats` | Role-specific dashboard analytics |

## ⚙️ Getting Started

### Prerequisites

- Node.js 20+
- pnpm 10+
- PostgreSQL (with `pgvector` extension enabled)
- Redis instance

### Installation

```bash
git clone https://github.com/Rakib383/Healora-Backend.git
cd Healora-Backend
pnpm install
```

### Environment Variables

Create a `.env` file in the root directory:

```env
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:3000

# Database & Redis
DATABASE_URL=postgresql://user:password@localhost:5432/healora
REDIS_URL=redis://localhost:6379

# Auth & JWT
BETTER_AUTH_SECRET=your_better_auth_secret
BETTER_AUTH_URL=http://localhost:5000
ACCESS_TOKEN_SECRET=your_access_token_secret
REFRESH_TOKEN_SECRET=your_refresh_token_secret
ACCESS_TOKEN_EXPIRES_IN=1d
REFRESH_TOKEN_EXPIRES_IN=7d
BETTER_AUTH_SESSION_TOKEN_EXPIRES_IN=1d
BETTER_AUTH_SESSION_TOKEN_UPDATE_AGE=1d

# Google OAuth
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_CALLBACK_URL=http://localhost:5000/api/v1/auth/google/success

# Email (SMTP)
EMAIL_SENDER_SMTP_HOST=smtp.gmail.com
EMAIL_SENDER_SMTP_PORT=465
EMAIL_SENDER_SMTP_USER=your_smtp_user
EMAIL_SENDER_SMTP_PASS=your_smtp_password
EMAIL_SENDER_SMTP_FROM=your_sender_email

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# Stripe
STRIPE_SECRET_KEY=your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret

# AI / RAG
GEMINI_API_KEY=your_gemini_api_key
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
OPENROUTER_API_KEY=your_openrouter_api_key
OPENROUTER_LLM_MODEL=your_openrouter_model
```

### Database Setup & Run Locally

```bash
pnpm migrate
pnpm dev
```

The API will be available at [http://localhost:5000](http://localhost:5000).

## 📜 Available Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Start development server with hot reload |
| `pnpm build` | Generate Prisma client, compile TypeScript, and fix ESM imports |
| `pnpm start` | Start compiled production server |
| `pnpm migrate` | Run Prisma database migrations |
| `pnpm generate` | Generate Prisma client |
| `pnpm studio` | Open Prisma Studio |

---

<p align="center">
  <strong>Healora — Making Healthcare Management Smarter.</strong>
</p>
