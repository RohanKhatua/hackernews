# Hacker News - But Better

[![CI](https://github.com/RohanKhatua/hackernews/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/RohanKhatua/hackernews/actions/workflows/ci.yml)
[![Deploy](https://github.com/RohanKhatua/hackernews/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/RohanKhatua/hackernews/actions/workflows/deploy.yml)
[![CodeQL](https://github.com/RohanKhatua/hackernews/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/RohanKhatua/hackernews/actions/workflows/codeql.yml)

A modern, visually appealing Hacker News clone built with Next.js, Prisma, and shadcn/ui components.

## About

Hacker News - But Better is a redesigned version of the popular tech news aggregator [Hacker News](https://news.ycombinator.com/), featuring an improved user experience and modern UI. The application pulls real-time data from the official Hacker News API and presents it in a clean, responsive, and accessible format.

## Features

- **Dark Mode**: A sleek dark theme for comfortable reading
- **Modern UI Components**: Built with shadcn/ui for a polished look and feel
- **Responsive Design**: Works seamlessly on mobile, tablet, and desktop
- **Newsletter Functionality**: Email subscription for top stories
- **Real-time Data**: Fetches the latest stories from Hacker News API
- **Search Capabilities**: Find stories, comments, and users
- **Content Categories**: Browse top, new, best, ask, show, and job stories

## Tech Stack

### Frontend

- **Next.js 15**: React framework for server-rendered applications
- **React 19**: UI library for building component-based interfaces
- **TypeScript**: For type-safe code
- **Tailwind CSS**: Utility-first CSS framework
- **shadcn/ui**: High-quality React components built on Radix UI
- **Lucide**: Icons library
- **date-fns**: Modern JavaScript date utility library

### Backend

- **Next.js API Routes**: Serverless functions for backend logic
- **Prisma**: Next-generation ORM for database access
- **PostgreSQL**: Relational database for user data and subscriptions

### Infrastructure

- **Bun**: JavaScript runtime and package manager
- **Cloudflare Workers**: Deployment platform (OpenNext adapter)

### Email

- **Resend**: For sending newsletters and notifications (via a provider abstraction in `lib/email/provider.ts`)
- **Cloudflare Cron**: Schedules ingestion every 30 minutes and the daily Top 5 (`/api/send-newsletter`) and weekly Recommended digest (`/api/send-recommended`, Mondays) via `cloudflare/worker.js`
- **Double opt-in**: New subscribers confirm via email before receiving the newsletter
- **Webhooks**: Delivery/bounce/complaint events handled at `/api/webhooks/resend`

Made with ❤️ and ⚙️ by [@RohanKhatua](https://github.com/rohankhatua)
