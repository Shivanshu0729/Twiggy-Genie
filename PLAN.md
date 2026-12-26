# Twiggy Genie implementation plan

## Source inspection

Downloaded the supplied CloudFront v1 zip. SHA-256 is `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`. Read the included README and both JSON schemas. Keep original R001–R120 and D0001–D3000 keys. There are 20 restaurants per city and 25 dishes per restaurant. Use JSON arrays for allergens. Spice actually ranges from 0 to 5. Use is_open as the snapshot of availability. Exclude all descriptions from responses, including eight injections. The 40 intents have id, profile, text and expect flags. The requested Spice House 7 does not match R007. Some cities have no biryani. Report unmet requests transparently.

## Design and implementation checklist

1. M1 and data — FastAPI, Pydantic, SQLAlchemy and Alembic on PostgreSQL. Idempotent upsert by source ID. User has email, password hash, profile, cart JSON, revision, memory cutoff. Auth session belongs to a user and backs revocable JWTs. Test the evaluation token and account isolation.
2. M2 and M5 — Centralize safety policy, filtered menu and Haversine ETA. One restaurant per cart. Lock user for every cart mutation. Store additional constraints with selections. Scope confirmations to owner, snapshot digest, revision, expiry and consumption. Persist orders with immutable lines, delivery and time, derive lifecycle from clock. Test changes, races, replay, price, availability, allergies, budget, cancellation.
3. M3 — Mount official SDK stateless Streamable HTTP at /mcp. Validate bearer on every request. Expose typed tools backed by same transactions as REST. Run external SDK client tests.
4. M4 — Store conversation state and messages by owner. Call only authenticated MCP via HTTP for commerce. Use restricted LLM tool selection with deterministic parsing available offline. Separate exact approval from all other turns. Emit SSE traces, previews and tracking. Test follow-ups.
5. Product — Next App Router, Tailwind and accessible components. Three-panel ordering space with live cart, responsive drawers, discovery, menu, sessions, profile and orders. Run Playwright, inspect screenshots, typecheck, lint and build.
6. M6 — Replay all official prompts with fresh users over HTTP. Compare observed tools, actions and returned dishes to source and expectations. Record failures, latency and cost basis. Fix and rerun.
7. Enhancements — history-based preferences, live status, Hinglish, voice and time suggestions where tested. Defer optional external integrations if unavailable.
8. Release — Docker Compose, CI, setup, architecture, evaluation, AI disclosure and interview guide. Verify private preview. Public hosting and live hosted model validation depend on authorized service credentials.

## Risks to exercise

Token revocation, user ID spoofing, cart replacement without consent, changing a cart and changing it back, double submission, revoked profile constraints, missing allergen fields, unsafe name aliases, negative numbers, high-value acknowledgments, stale chat approvals, hostile catalog text, misleading confirmations, streamed disconnects and cross-account browser state.
