# Backend adapters

`SecurityRepository` is the provider boundary. A future Supabase or API adapter should implement it without changing workspace components. Keep authentication, authorization, row-level access and audit enforcement on that backend; the browser mock provider is for development workflows only.

The contract lives at `modules/security/repositories/security-repository.ts`. Do not store private keys or service-role credentials in this client application.
