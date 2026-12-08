# ELASHA V2 production-readiness upgrade

## Implemented
- Searchable, URL-persisted storefront filters (collection, category, price, stocked size, new arrivals, availability), recently viewed pieces, variant price/stock-aware shopping bag.
- Customer order payment and fulfilment timeline; explicit profile update failures.
- Admin readable operational typography, mobile sidebar/table layout, captured-payment sales only, paged reporting, filtered CSV export with formula escaping, safer fulfilment transitions.
- Checkout recovery for received Razorpay responses in the current browser session, script timeout/retry, expiration guard, account prefill, checkout server-side cart/address/published-catalogue validation.
- WebP artwork support; safer storage cleanup; route error recovery, metadata, private-route crawler headers and lazy-loaded admin/custom studio.

## Release gates
- Existing Supabase project: `auvnplljyxbvznrqeyox`. Database migrations for payment fields, stock reservation and confirmation are recorded as applied.
- Existing Vercel project: `elasha-v2-preview`. At audit time `VITE_ENABLE_CHECKOUT=false` and the deployment is protected by Vercel SSO. Do not turn payment on until the merchant and production domain are confirmed.
- Configure `shipping_fee_inr` under Admin → Settings with the actual approved fee (zero only if free shipping is intended).
- Confirm Razorpay merchant credentials and run a test-mode payment through preparation, captured-payment verification, order status, stock decrement, expiry/reconciliation and refund procedures. Verify callbacks, email and recovery on actual deployed domains. Configure a signed payment webhook or reconciliation job for captures where a browser callback is never delivered; browser retry alone is not a replacement for it.
- Enable compromised-password protection if supported by the Supabase plan; review intentionally callable `is_admin()` policy helper with security advisor.
- Do not run the provisioning bundle on an existing database. No wholesale reset or customer data deletion is required.
- Deployment should preserve the existing project and domain configuration. Test with an authenticated client admin and customer before public launch.
