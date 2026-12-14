# Project Roadmap

Each phase ends in `READY_FOR_REVIEW` and starts only after explicit approval of the previous one. Status lives in PHASE_TRACKER.md.

| Phase | Name                                   | Scope summary                                                                                                                                                                  | Key outputs                                 |
| ----- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| 00    | MERN project foundation                | Monorepo, tooling, tokens, fonts, frontends' shells, API foundation, health and readiness, tests, CI, docs                                                                     | This repository state                       |
| 01    | Complete design system                 | Final type scale, spacing, grid, motion; UI primitives (Button, Link, Input, Select, Checkbox, Icon, Badge, Divider, Container, Section); accessibility rules; font preloading | `components/ui/*`, updated DESIGN_SYSTEM.md |
| 02    | Navigation and header                  | Announcement bar, header, mega menu, mobile drawer, search entry, account/bag icons                                                                                            | Layout components                           |
| 03    | Hero section                           | Editorial hero (image/video), LCP-optimised media                                                                                                                              | Hero feature                                |
| 04    | Categories and product cards           | Category tiles, product card (states, price display in Inter, wishlist toggle UI)                                                                                              | Card and category components                |
| 05    | New arrivals and bestsellers           | Product carousels and grids                                                                                                                                                    | Homepage sections                           |
| 06    | Collections, occasions and gifting     | Editorial collection blocks, occasion and gifting entry points                                                                                                                 | Homepage sections                           |
| 07    | Brand story, trust and social gallery  | Story, craftsmanship, certifications/trust (real content only), social gallery                                                                                                 | Homepage sections                           |
| 08    | Newsletter, footer and homepage audit  | Newsletter UI, footer, full homepage accessibility and performance audit                                                                                                       | Complete homepage (static data)             |
| 09    | Product listing and search             | PLP, filters, sort, pagination, search results UI                                                                                                                              | Listing pages                               |
| 10    | Product details page                   | Gallery, variants and sizes, price breakdown, specs, certification display, SEO metadata                                                                                       | PDP                                         |
| 11    | Wishlist and shopping bag              | Wishlist and bag UI and client state                                                                                                                                           | Wishlist and bag                            |
| 12    | Checkout and customer account UI       | Checkout steps, address forms, account pages (UI only)                                                                                                                         | Checkout and account UI                     |
| 13    | Supporting website pages               | About, contact, policies, FAQ, care guides, 404/500                                                                                                                            | Content pages                               |
| 14    | Backend database and API foundation    | Mongoose models, migrations and indexes, repository/service layers, live DB integration tests                                                                                  | Models + infrastructure                     |
| 15    | Authentication and authorization       | Customer and admin auth, sessions, RBAC, CSRF, MFA for admin                                                                                                                   | Auth APIs + middleware                      |
| 16    | Product, category and inventory APIs   | Catalogue, search, inventory, reservations                                                                                                                                     | Catalogue APIs                              |
| 17    | Orders, payments and shipping          | Checkout pricing, orders, Razorpay, webhooks, refunds, shipping integration, invoices                                                                                          | Commerce APIs                               |
| 18    | Admin dashboard                        | Admin shell, catalogue/inventory/order/customer/content management, audit logs                                                                                                 | Admin app features                          |
| 19    | Frontend and backend integration       | Replace static data with APIs, TanStack Query, error and loading states                                                                                                        | Integrated platform                         |
| 20    | Security, SEO and performance audit    | Security checklist, SEO rendering strategy, structured data, Core Web Vitals                                                                                                   | Audit reports + fixes                       |
| 21    | Complete testing and production launch | Full e2e and cross-browser tests, staging sign-off, production deployment, monitoring                                                                                          | Live platform                               |

Frontend phases 02–13 use static or fixture data clearly marked as placeholder, never fabricated business claims, until the APIs arrive in 14–19.

## Admin panel delivery status

| Workstream          | Status             |
| ------------------- | ------------------ |
| ADM-01              | **COMPLETED**      |
| ADM-02              | **COMPLETED**      |
| ADM-03              | **COMPLETED**      |
| Admin Stabilization | **FULLY VERIFIED** |
| ADM-04              | **NOT STARTED**    |

Evidence: `docs/ADMIN_PANEL_COMPLETE_AUDIT.md`, `docs/ADMIN_PANEL_FEATURE_CHECKLIST.md`.
